"""Create or upgrade local settings, preserving the existing database password."""
from pathlib import Path
import secrets
root = Path(__file__).resolve().parents[1]
target = root / '.env'
if not target.exists():
    content = (root / '.env.example').read_text()
    for marker in ['LOCAL_PASSWORD', 'API_PASSWORD', 'WORKER_PASSWORD', 'RATE_SECRET']:
        content = content.replace('REPLACE_WITH_RANDOM_' + marker, secrets.token_hex(32))
    target.write_text(content)
else:
    content = target.read_text()
    values = dict(line.split('=', 1) for line in content.splitlines() if '=' in line and not line.startswith('#'))
    api_password = values.get('API_DB_PASSWORD', secrets.token_hex(32))
    from urllib.parse import urlsplit, urlunsplit
    original = values.get('MIGRATION_DATABASE_URL', values.get('DATABASE_URL', ''))
    if not original:
        raise SystemExit('Existing .env needs DATABASE_URL; left unchanged.')
    url = urlsplit(original)
    runtime = urlunsplit((url.scheme, f'jp_api:{api_password}@{url.hostname}:{url.port or 5432}', url.path, url.query, ''))
    additions = {'MIGRATION_DATABASE_URL': original, 'API_DB_PASSWORD': api_password,
                 'WORKER_DB_PASSWORD': secrets.token_hex(32), 'AUTH_RATE_SECRET': secrets.token_hex(32),
                 'APP_ORIGIN': 'http://localhost:3000', 'COOKIE_SECURE': 'false', 'TRUST_PROXY': ''}
    content = '\n'.join('DATABASE_URL=' + runtime if line.startswith('DATABASE_URL=') else line for line in content.splitlines()) + '\n'
    for key, value in additions.items():
        if key not in values:
            content += f'{key}={value}\n'
    target.write_text(content)
target.chmod(0o600)
print('Local .env ready; existing owner credentials preserved. Secrets were not printed.')
