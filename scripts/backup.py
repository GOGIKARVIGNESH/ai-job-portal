"""Consistent database + private files backup; never removes source files or volumes."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import subprocess


def run(command, **kwargs):
    return subprocess.run(command, check=True, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--compose', default='compose.yaml')
    parser.add_argument('--env-file', default='.env')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    target = args.output.resolve()
    target.mkdir(parents=True, exist_ok=False)
    target.chmod(0o700)
    compose = ['docker', 'compose', '--env-file', args.env_file, '-f', args.compose, '-p', 'job-portal']
    running = run(compose + ['ps', '--services', '--status', 'running'], capture_output=True, text=True).stdout.splitlines()
    restore_services = [s for s in ('api', 'worker') if s in running]
    if 'db' not in running:
        raise RuntimeError('Database must be running. No backup created.')
    if restore_services:
        run(compose + ['stop', '-t', '60', *restore_services])
    try:
        # Binary file handles avoid PowerShell output encoding corruption.
        with (target / 'database.dump').open('wb') as output:
            run(compose + ['exec', '-T', 'db', 'sh', '-c', 'exec pg_dump -Fc --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"'], stdout=output)
        with (target / 'resumes.tar').open('wb') as output:
            run(compose + ['run', '--rm', '--no-deps', '-T', '--entrypoint', 'tar', 'api', '-C', '/private/resumes', '-cf', '-', '.'], stdout=output)
        files = {}
        for name in ('database.dump', 'resumes.tar'):
            with (target / name).open('rb') as stream:
                files[name] = hashlib.file_digest(stream, 'sha256').hexdigest()
        (target / 'manifest.json').write_text(json.dumps({'schema': 1, 'createdAt': datetime.now(timezone.utc).isoformat(), 'project': 'job-portal', 'files': files, 'consistentMaintenanceWindow': True}, indent=2))
        print('Backup created. Encrypt and copy off-host; verify an isolated restore before relying on it.')
    finally:
        if restore_services:
            run(compose + ['start', *restore_services])


if __name__ == '__main__':
    main()
