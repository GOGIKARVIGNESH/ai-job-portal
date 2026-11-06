import argparse
import json
import os
import signal
import threading
from collections.abc import Callable
from pathlib import Path
from types import FrameType
import time

import psycopg

from .config import Config, read_config
from .pipeline import run_one, maintenance
from .storage import probe_storage
from .embedding_pipeline import run_embedding
from .semantic import check_model

HEARTBEAT = Path("/tmp/job-portal-worker-heartbeat")


def probe_database(config: Config) -> None:
    with psycopg.connect(config.database_url, connect_timeout=3,
                         options="-c statement_timeout=3000") as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT extversion FROM pg_extension WHERE extname='vector'")
            if cursor.fetchone() is None:
                raise RuntimeError("VECTOR_EXTENSION_UNAVAILABLE")
            cursor.execute("SELECT has_function_privilege(current_user, 'public.resume_task_claim()', 'EXECUTE')")
            if cursor.fetchone() != (True,):
                raise RuntimeError("PIPELINE_UNAVAILABLE")
            cursor.execute("SELECT has_function_privilege(current_user, 'public.semantic_task_claim()', 'EXECUTE')")
            if cursor.fetchone() != (True,):
                raise RuntimeError("SEMANTIC_PIPELINE_UNAVAILABLE")


def check_once(config: Config, probe: Callable[[Config], None] = probe_database) -> bool:
    try:
        probe(config)
        return True
    except Exception:
        # Never print connection exceptions, URLs, document content or credentials.
        return False


def log_pipeline_error(error: Exception, stage: str) -> None:
    # Only code identity, never exception text, paths, locals, SQL or payloads.
    frame = error.__traceback__
    location = "unknown"
    line = 0
    while frame:
        module = frame.tb_frame.f_globals.get("__name__", "")
        if isinstance(module, str) and module.startswith("job_portal_worker."):
            location = module + "." + frame.tb_frame.f_code.co_name
            line = frame.tb_lineno
        frame = frame.tb_next
    print(json.dumps({"event": "pipeline_unavailable", "stage": stage,
                      "exceptionType": type(error).__name__, "location": location,
                      "line": line}), flush=True)


def storage_ready() -> bool:
    try:
        probe_storage()
        return True
    except Exception as error:
        log_pipeline_error(error, "storage")
        return False


def pipeline_iteration(config: Config) -> bool:
    if not storage_ready():
        return False
    stage = "run_one"
    try:
        run_one(config)
        stage = "maintenance"
        maintenance(config)
        return True
    except Exception as error:
        log_pipeline_error(error, stage)
        return False


def record_readiness(ready: bool) -> None:
    if ready:
        HEARTBEAT.touch()
    else:
        HEARTBEAT.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check-db", action="store_true")
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--embedding-once", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        config = read_config(os.environ)
    except ValueError as error:
        print(json.dumps({"event": "invalid_config", "field": str(error)}), flush=True)
        return 1
    if args.once:
        run_one(config)
        return 0
    if args.embedding_once:
        run_embedding(config)
        return 0
    if args.check or args.check_db:
        alive = True
        if args.check:
            try:
                alive = time.time() - HEARTBEAT.stat().st_mtime < config.poll_seconds * 3 + 150
            except OSError:
                alive = False
        ok = alive and check_once(config) and (not args.check or storage_ready())
        print(json.dumps({"service": "worker", "status": "ok" if ok else "unavailable"}))
        return 0 if ok else 1
    try:
        check_model()
    except Exception as error:
        log_pipeline_error(error, "embedding_model")
        return 1
    record_readiness(False)
    stop = threading.Event()

    def shutdown(_signum: int, _frame: FrameType | None) -> None:
        stop.set()

    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    print(json.dumps({"event": "worker_started", "mode": "resume_and_embedding_pipelines"}), flush=True)
    try:
        while not stop.is_set():
            ok = check_once(config)
            ready = ok and pipeline_iteration(config)
            if ready:
                try:
                    check_model()
                    run_embedding(config)
                except Exception as error:
                    log_pipeline_error(error, "embedding")
                    ready = False
            record_readiness(ready)
            print(json.dumps({"event": "dependency_probe", "database": "ok" if ok else "unavailable", "pipeline": "ready" if ready else "unavailable"}), flush=True)
            stop.wait(config.poll_seconds)
    finally:
        HEARTBEAT.unlink(missing_ok=True)
        print(json.dumps({"event": "worker_stopped"}), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
