import json
from pathlib import Path
from unittest.mock import patch

import pytest
from job_portal_worker import __main__ as worker
from job_portal_worker import pipeline, storage
from job_portal_worker.config import Config


def project(root: Path) -> Path:
    root.mkdir()
    (root / 'package.json').write_text('{"name":"job-portal"}')
    (root / 'compose.yaml').touch()
    return root


@pytest.mark.parametrize('subdirectory', ['', 'services/ai-worker', 'apps/api', 'apps/api/dist'])
def test_local_root_from_any_workspace(tmp_path: Path, subdirectory: str) -> None:
    root = project(tmp_path / 'project')
    cwd = root / subdirectory
    cwd.mkdir(parents=True, exist_ok=True)
    assert storage.storage_root({}, cwd) == root / '.private/resumes'
    assert storage.storage_root({'RESUME_STORAGE_ROOT': 'custom'}, cwd) == root / 'custom'


def test_container_absolute_override_has_no_source_depth_dependency(tmp_path: Path) -> None:
    with patch.object(storage, '__file__', '/app/src/job_portal_worker/storage.py'):
        mounted = Path('/private/resumes')
        if not mounted.is_absolute():  # Windows host running the same regression suite.
            mounted = tmp_path / 'private/resumes'
        assert storage.storage_root({'RESUME_STORAGE_ROOT': str(mounted)}, tmp_path) == mounted


def test_external_deployment_requires_absolute_path(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match='ABSOLUTE_STORAGE_ROOT_REQUIRED'):
        storage.storage_root({}, tmp_path)
    assert storage.storage_root({'RESUME_STORAGE_ROOT': str(tmp_path)}, tmp_path) == tmp_path


def test_empty_root_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match='INVALID_STORAGE_ROOT'):
        storage.storage_root({'RESUME_STORAGE_ROOT': ''}, tmp_path)


def test_storage_probe_leaves_private_files_untouched(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv('RESUME_STORAGE_ROOT', str(tmp_path))
    resume = tmp_path / 'existing-resume'
    resume.write_bytes(b'private')
    storage.probe_storage()
    assert list(tmp_path.iterdir()) == [resume]
    assert resume.read_bytes() == b'private'


def test_storage_failure_invalidates_readiness(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    invalid = tmp_path / 'file'
    invalid.write_text('not a directory')
    monkeypatch.setenv('RESUME_STORAGE_ROOT', str(invalid))
    heartbeat = tmp_path / 'heartbeat'
    monkeypatch.setattr(worker, 'HEARTBEAT', heartbeat)
    heartbeat.touch()
    with patch.object(worker, 'run_one') as run:
        worker.record_readiness(worker.pipeline_iteration(Config('unused', 10)))
        run.assert_not_called()
    assert not heartbeat.exists()


def test_pipeline_failure_logged_safely_and_recovery(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv('RESUME_STORAGE_ROOT', str(tmp_path))
    monkeypatch.setattr(worker, 'HEARTBEAT', tmp_path / 'heartbeat')
    with patch.object(worker, 'run_one', side_effect=IndexError('secret resume and credentials')):
        worker.record_readiness(worker.pipeline_iteration(Config('unused', 10)))
    output = capsys.readouterr().out
    assert 'secret' not in output
    event = json.loads(output)
    assert event['exceptionType'] == 'IndexError'
    assert event['stage'] == 'run_one'
    assert event['location'].startswith('job_portal_worker.')
    assert not worker.HEARTBEAT.exists()
    with patch.object(worker, 'run_one', return_value=False), patch.object(worker, 'maintenance'):
        worker.record_readiness(worker.pipeline_iteration(Config('unused', 10)))
    assert worker.HEARTBEAT.exists()


@pytest.mark.parametrize('operation', [pipeline.run_one, pipeline.maintenance])
def test_pipeline_operations_resolve_root_before_db_in_shallow_layout(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, operation: object) -> None:
    monkeypatch.setenv('RESUME_STORAGE_ROOT', str(tmp_path))
    monkeypatch.setattr(pipeline, '__file__', '/app/src/job_portal_worker/pipeline.py')
    # Reaching the connection demonstrates storage initialization succeeded. No DB claim is faked.
    with patch.object(pipeline, 'connect', side_effect=ConnectionError('probe reached')):
        with pytest.raises(ConnectionError, match='probe reached'):
            operation(Config('unused', 10))


@pytest.mark.parametrize('storage_ok,heartbeat_ok,expected', [(True, True, 0), (False, True, 1), (True, False, 1)])
def test_health_requires_storage_and_successful_pipeline_heartbeat(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, storage_ok: bool, heartbeat_ok: bool, expected: int) -> None:
    monkeypatch.setenv('DATABASE_URL', 'postgresql://localhost/test')
    monkeypatch.setattr(worker, 'HEARTBEAT', tmp_path / 'heartbeat')
    monkeypatch.setattr('sys.argv', ['worker', '--check'])
    if heartbeat_ok:
        worker.HEARTBEAT.touch()
    with patch.object(worker, 'check_once', return_value=True), patch.object(worker, 'storage_ready', return_value=storage_ok):
        assert worker.main() == expected
