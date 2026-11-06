"""Restore only into a NEW isolated project. Never overwrite job-portal."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess


def validate_project(value):
    if not re.fullmatch(r'jp-restore-[a-z0-9]{8,32}', value):
        raise ValueError('Use a fresh jp-restore- project followed by 8–32 lowercase letters/digits.')
    return value


def verify_backup(folder):
    manifest = json.loads((folder / 'manifest.json').read_text())
    if manifest.get('schema') != 1 or not manifest.get('consistentMaintenanceWindow'):
        raise ValueError('Unsupported/inconsistent backup')
    for name in ('database.dump', 'resumes.tar'):
        with (folder / name).open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != manifest['files'][name]:
                raise ValueError('Backup checksum mismatch: ' + name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backup', type=Path, required=True)
    parser.add_argument('--project', type=validate_project, required=True)
    parser.add_argument('--env-file', required=True)
    args = parser.parse_args()
    verify_backup(args.backup)
    for command in (['docker', 'volume', 'ls', '--filter', 'label=com.docker.compose.project='+args.project, '-q'], ['docker', 'ps', '-aq', '--filter', 'label=com.docker.compose.project='+args.project]):
        if subprocess.check_output(command, text=True).strip():
            raise RuntimeError('Restore project already exists; choose a fresh name.')
    compose = ['docker', 'compose', '--env-file', args.env_file, '-f', 'infra/production/compose.restore.yaml', '-p', args.project]
    subprocess.run(compose + ['up', '-d', '--wait', 'db'], check=True)
    with (args.backup / 'database.dump').open('rb') as source:
        subprocess.run(compose + ['exec', '-T', 'db', 'sh', '-c', 'exec pg_restore --exit-on-error --no-owner --no-acl -U "$POSTGRES_USER" -d "$POSTGRES_DB"'], stdin=source, check=True)
    with (args.backup / 'resumes.tar').open('rb') as source:
        subprocess.run(compose + ['run', '--rm', '--no-deps', '-T', 'restore-files'], stdin=source, check=True)
    subprocess.run(compose + ['run', '--rm', 'migrate'], check=True)
    subprocess.run(compose + ['run', '--rm', 'verify'], check=True)
    print('Isolated restore integrity check passed. Volumes retained for inspection; full browser acceptance is still required.')


if __name__ == '__main__':
    main()
