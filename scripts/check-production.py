"""Offline production configuration validation, never prints secret values."""
import argparse
from pathlib import Path
import re


def validate(env):
    errors = []
    for key in ('POSTGRES_DB', 'POSTGRES_USER', 'POSTGRES_PASSWORD', 'API_DB_PASSWORD',
                'WORKER_DB_PASSWORD', 'AUTH_RATE_SECRET', 'PUBLIC_HOST', 'ACME_EMAIL',
                'RESEND_API_KEY', 'MAIL_FROM', 'OPERATOR_NAME', 'SUPPORT_EMAIL'):
        value = env.get(key, '')
        if not value or 'REPLACE' in value or 'example.' in value or '\n' in value or '\r' in value:
            errors.append(key)
    for key in ('POSTGRES_PASSWORD', 'API_DB_PASSWORD', 'WORKER_DB_PASSWORD', 'AUTH_RATE_SECRET'):
        if not re.fullmatch(r'[a-f0-9]{48,128}', env.get(key, '')):
            errors.append(key)
    if not re.fullmatch(r'(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?\.[a-zA-Z]{2,}', env.get('PUBLIC_HOST', '')):
        errors.append('PUBLIC_HOST')
    if env.get('COMPOSE_PROJECT_NAME') != 'job-portal':
        errors.append('COMPOSE_PROJECT_NAME')
    return sorted(set(errors))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', type=Path, default=Path('.env.production'))
    args = parser.parse_args()
    env = {}
    for line in args.env_file.read_text().splitlines():
        if line.strip() and not line.lstrip().startswith('#') and '=' in line:
            key, value = line.split('=', 1)
            env[key.strip()] = value.strip().strip('"').strip("'")
    errors = validate(env)
    print('Invalid production fields: ' + ', '.join(errors) if errors else 'Field validation passed. Provider delivery, DNS, HTTPS and restore still need live verification.')
    raise SystemExit(1 if errors else 0)
