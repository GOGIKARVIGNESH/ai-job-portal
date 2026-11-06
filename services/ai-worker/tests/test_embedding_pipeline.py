"""Orchestration unit tests; native SQL lifecycle coverage is a separate integration suite."""
from contextlib import contextmanager
import json
import subprocess
from typing import Any, Iterator
from unittest.mock import patch

import pytest

from job_portal_worker import embedding_pipeline as pipeline
from job_portal_worker.config import Config
from job_portal_worker.semantic import PROCESSING_VERSION


class Result:
    def __init__(self, value: Any) -> None:
        self.value = value

    def fetchone(self) -> Any:
        return self.value


class Database:
    def __init__(self, cache: str | None = None, sections: list[str] | None = None) -> None:
        self.calls: list[tuple[str, Any]] = []
        self.cache = cache
        self.sections = ['API development'] if sections is None else sections

    def execute(self, sql: str, params: Any = None) -> Result:
        self.calls.append((sql, params))
        if 'semantic_revision' in sql:
            return Result({'revision': PROCESSING_VERSION})
        if 'task_claim' in sql:
            return Result({'id': 'opaque-task', 'attempt_count': 1, 'kind': 'candidate_embedding', 'target_id': 'opaque-user', 'processing_version': PROCESSING_VERSION})
        if 'task_input' in sql:
            return Result({'sections': self.sections})
        if 'embedding::text' in sql:
            return Result({'vector': self.cache} if self.cache else None)
        return Result({'ok': True})

    @contextmanager
    def connect(self, config: Config) -> Iterator['Database']:
        yield self


@pytest.mark.parametrize('cached', [True, False])
def test_cached_input_reuses_vector_and_new_input_runs_bounded_child(cached: bool, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    vector = json.dumps([1] + [0] * 383)
    db = Database(cache=vector if cached else None)
    monkeypatch.setenv('DATABASE_URL', 'private-password')
    with patch.object(pipeline, 'connect', db.connect), patch.object(pipeline.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, json.dumps({'vector': json.loads(vector)}))) as child:
        assert pipeline.run_embedding(Config('unused', 10))
        if cached:
            child.assert_not_called()
        else:
            assert child.call_args.kwargs['timeout'] == 90
            assert 'DATABASE_URL' not in child.call_args.kwargs['env']
    output = capsys.readouterr().out
    assert 'API development' not in output and 'private-password' not in output
    assert db.calls[-1][1][-1] is None


def test_timeout_is_classified_without_exception_text() -> None:
    db = Database()
    with patch.object(pipeline, 'connect', db.connect), patch.object(pipeline.subprocess, 'run', side_effect=subprocess.TimeoutExpired('private command', 90)):
        pipeline.run_embedding(Config('unused', 10))
    assert db.calls[-1][1][-1] == 'INFERENCE_TIMEOUT'


def test_empty_input_never_calls_model() -> None:
    db = Database(sections=[])
    with patch.object(pipeline, 'connect', db.connect), patch.object(pipeline.subprocess, 'run') as child:
        pipeline.run_embedding(Config('unused', 10))
        child.assert_not_called()
    assert db.calls[-1][1][-1] == 'EMPTY_INPUT'


def test_model_revision_mismatch_cannot_claim_or_write() -> None:
    db = Database()
    original = db.execute

    def mismatched(sql: str, params: Any = None) -> Result:
        if 'semantic_revision' in sql:
            return Result({'revision': 'future-model'})
        return original(sql, params)

    with patch.object(pipeline, 'connect', db.connect), patch.object(db, 'execute', mismatched):
        with pytest.raises(RuntimeError, match='MODEL_REVISION_MISMATCH'):
            pipeline.run_embedding(Config('unused', 10))
    assert not db.calls
