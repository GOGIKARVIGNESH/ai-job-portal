import json
import os
import subprocess
import sys
import time
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .config import Config
from .parser import private_path
from .storage import storage_root


def retention(name: str, default: int, maximum: int) -> int:
    value = int(os.environ.get(name, str(default)))
    if not 1 <= value <= maximum:
        raise ValueError("INVALID_RETENTION")
    return value


def connect(config: Config) -> psycopg.Connection[dict[str, Any]]:
    return psycopg.connect(config.database_url, connect_timeout=3, row_factory=dict_row,
                            options="-c statement_timeout=5000 -c lock_timeout=2000")


def run_one(config: Config) -> bool:
    root = storage_root()
    with connect(config) as db:
        task = db.execute("SELECT * FROM public.resume_task_claim()").fetchone()
    if not task:
        return False
    with connect(config) as db:
        resume = db.execute("SELECT * FROM resumes WHERE id=%s", (task["target_id"],)).fetchone()
        skills = db.execute("SELECT id::text,canonical_name AS name FROM skills UNION ALL SELECT skill_id::text,normalized_alias FROM skill_aliases").fetchall()
    if not resume:
        return False
    result: dict[str, Any]
    if task["kind"] == "resume_cleanup":
        try:
            if resume["object_key"].startswith("m6-fixtures/"):
                pass  # Historical metadata-only fixture has no object to delete.
            else:
                private_path(root, resume["object_key"]).unlink(missing_ok=True)
            result = {"outcome": "success", "safe": False, "code": None}
        except Exception:
            result = {"outcome": "retry", "safe": False, "code": "CLEANUP_UNAVAILABLE"}
    else:
        payload = {"root": str(root), "key": resume["object_key"], "sha256": resume["sha256"],
                   "media": resume["media_type"], "skills": skills}
        process = subprocess.Popen([sys.executable, "-m", "job_portal_worker.parser"],
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                   text=True, env={k: v for k, v in os.environ.items() if k not in {"DATABASE_URL", "MIGRATION_DATABASE_URL"}})
        started = time.monotonic()
        try:
            first = True
            while True:
                try:
                    output, _ = process.communicate(json.dumps(payload) if first else None, timeout=10)
                    result = json.loads(output)
                    break
                except subprocess.TimeoutExpired:
                    first = False
                    if time.monotonic() - started >= 30:
                        process.kill()
                        process.communicate()
                        result = {"outcome": "failed", "safe": False, "code": "PARSER_TIMEOUT"}
                        break
                    with connect(config) as db:
                        beat = db.execute("SELECT public.resume_task_heartbeat(%s,%s) AS ok", (task["id"], task["attempt_count"])).fetchone()
                    if not beat or not beat["ok"]:
                        return False
        except Exception:
            result = {"outcome": "failed", "safe": False, "code": "PARSER_FAILED"}
        finally:
            if process.poll() is None:
                process.kill()
                process.communicate()
    with connect(config) as db:
        done = db.execute("SELECT public.resume_task_finish(%s,%s,%s,%s,%s,%s,%s,%s) AS ok",
                          (task["id"], task["attempt_count"], result["outcome"], result["safe"],
                           Jsonb(result.get("proposal", {})), Jsonb(result.get("evidence", {})), result.get("code"), retention("RESUME_DRAFT_DAYS",30,365))).fetchone()
    # Only opaque task IDs, attempt and classification, never payloads or exception strings.
    print(json.dumps({"event": "resume_task", "taskId": str(task["id"]), "attempt": task["attempt_count"],
                      "committed": bool(done and done["ok"]), "code": result.get("code")}), flush=True)
    return True


def maintenance(config: Config) -> None:
    """24-hour grace avoids racing uploads; DB outage never authorizes deletion."""
    root = storage_root()
    with connect(config) as db:
        db.execute("SELECT public.resume_expire_drafts(%s)", (retention("RESUME_FAILED_HOURS",24,168),))
        if root.exists():
            for path in root.iterdir():
                if path.is_symlink() or not path.is_file() or time.time() - path.stat().st_mtime < retention("RESUME_ORPHAN_HOURS",24,168) * 3600:
                    continue
                try:
                    private_path(root, path.name)
                except Exception:
                    continue
                exists = db.execute("SELECT 1 FROM resumes WHERE object_key=%s", (path.name,)).fetchone()
                if not exists:
                    path.unlink(missing_ok=True)
