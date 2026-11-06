"""Smoke-test built artifacts and process shutdown in one network namespace.
Set EXPECT_READY_STATUS=503 only for the deliberate database-outage test.
"""
import json
import os
import re
import signal
import subprocess
import time
import urllib.request
from pathlib import Path

root = Path(__file__).resolve().parents[1]
env = dict(os.environ, NODE_ENV="production", HOST="127.0.0.1", PORT="3101")
api = subprocess.Popen(["node", "--env-file=.env", "apps/api/dist/server.js"], cwd=root,
                       env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
worker = None
try:
    origin = "http://127.0.0.1:3101"
    for _ in range(50):
        if api.poll() is not None:
            raise RuntimeError("API exited before startup")
        try:
            with urllib.request.urlopen(origin + "/api/v1/health/live", timeout=1):
                break
        except OSError:
            time.sleep(0.1)
    else:
        raise RuntimeError("API did not start")
    subprocess.run(["node", "scripts/smoke.mjs"], cwd=root,
                   env=dict(os.environ, SMOKE_ORIGIN=origin), check=True)
    with urllib.request.urlopen(origin) as response:
        html = response.read().decode()
    assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"', html)
    assert len(assets) >= 2
    for path in assets:
        with urllib.request.urlopen(origin + path) as response:
            assert response.status == 200 and len(response.read()) > 0
    print("Compiled JavaScript and CSS served: PASS")
    # Signal the worker itself, not uv and its child simultaneously: uv's signal
    # exit code is not evidence that the Python process failed to shut down.
    worker_env = dict(os.environ)
    for line in (root / '.env').read_text().splitlines():
        if line.strip() and not line.lstrip().startswith('#') and '=' in line:
            key, value = line.split('=', 1)
            worker_env.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    worker_python = root / 'services/ai-worker/.venv/bin/python'
    worker = subprocess.Popen([str(worker_python), '-m', 'job_portal_worker'],
                              cwd=root, env=worker_env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, text=True, start_new_session=True)
    time.sleep(1)
    assert worker.poll() is None
    os.killpg(worker.pid, signal.SIGTERM)
    output, _ = worker.communicate(timeout=10)
    assert worker.returncode == 0, output
    assert '"event": "worker_stopped"' in output, output
    assert '"event": "dependency_probe"' in output, output
    print("Worker starts, probes dependency and shuts down cleanly: PASS")
finally:
    if worker is not None and worker.poll() is None:
        os.killpg(worker.pid, signal.SIGTERM)
        worker.communicate(timeout=10)
    api.terminate()
    output, _ = api.communicate(timeout=12)
    if api.returncode != 0:
        raise RuntimeError("API process failed: " + output)
    print("Compiled API shuts down cleanly: PASS")
