import importlib.util
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
ROOT = Path(__file__).resolve().parents[1]


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), ROOT / (name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ReleaseOperations(unittest.TestCase):
    def test_restore_rejects_live_projects(self):
        module = load('restore-check')
        for value in ('job-portal', 'jp-restore-', '../job-portal', 'jp-restore-abc def'):
            with self.assertRaises(ValueError):
                module.validate_project(value)
        self.assertEqual(module.validate_project('jp-restore-20261105'), 'jp-restore-20261105')

    def test_backup_detects_tampering(self):
        module = load('restore-check')
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            files = {}
            for name in ('database.dump', 'resumes.tar'):
                (root / name).write_bytes(b'test')
                files[name] = hashlib.sha256(b'test').hexdigest()
            (root / 'manifest.json').write_text(json.dumps({'schema': 1, 'consistentMaintenanceWindow': True, 'files': files}))
            module.verify_backup(root)
            (root / 'resumes.tar').write_bytes(b'changed')
            with self.assertRaises(ValueError):
                module.verify_backup(root)

    def test_production_rejects_placeholders(self):
        errors = load('check-production').validate({})
        for key in ('RESEND_API_KEY', 'PUBLIC_HOST', 'COMPOSE_PROJECT_NAME'):
            self.assertIn(key, errors)

    def test_valid_config_shape_not_live_verification(self):
        env = {key: 'a' * 64 for key in ('POSTGRES_PASSWORD', 'API_DB_PASSWORD', 'WORKER_DB_PASSWORD', 'AUTH_RATE_SECRET')}
        env.update(POSTGRES_DB='portal', POSTGRES_USER='owner', PUBLIC_HOST='jobs.test.org', ACME_EMAIL='ops@test.org', RESEND_API_KEY='test-key', MAIL_FROM='Chapter <mail@test.org>', OPERATOR_NAME='Operator', SUPPORT_EMAIL='ops@test.org', COMPOSE_PROJECT_NAME='job-portal')
        self.assertEqual(load('check-production').validate(env), [])
