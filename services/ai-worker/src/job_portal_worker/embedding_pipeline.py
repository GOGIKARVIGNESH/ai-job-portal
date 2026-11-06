"""Bounded semantic tasks, isolated from the verified resume parser lifecycle."""
import json
import os
import subprocess
import sys

from .config import Config
from .pipeline import connect
from .semantic import PROCESSING_VERSION, normalize_sections, input_hash


def run_embedding(config: Config) -> bool:
    with connect(config) as db:
        revision = db.execute("SELECT public.semantic_revision() AS revision").fetchone()
        if not revision or revision["revision"] != PROCESSING_VERSION:
            raise RuntimeError("MODEL_REVISION_MISMATCH")
        db.execute("SELECT public.semantic_enqueue()")
        task = db.execute("SELECT * FROM public.semantic_task_claim()").fetchone()
    if not task:
        return False
    if task["processing_version"] != PROCESSING_VERSION:
        raise RuntimeError("MODEL_REVISION_MISMATCH")
    with connect(config) as db:
        row = db.execute("SELECT public.semantic_task_input(%s,%s) AS sections", (task["id"], task["attempt_count"])).fetchone()
        sections = normalize_sections(row["sections"] or []) if row else []
        # Reuse unchanged normalized input even when only preferences or publication changed.
        table, key = ("candidate_embeddings", "candidate_id") if task["kind"] == "candidate_embedding" else ("job_embeddings", "job_id")
        cached = db.execute(f"SELECT embedding::text AS vector FROM {table} WHERE {key}=%s AND input_hash=%s AND model_revision=%s", (task["target_id"], input_hash(sections), PROCESSING_VERSION)).fetchone()
    vector = cached["vector"] if cached else None
    code = None
    if not sections:
        code = "EMPTY_INPUT"
    elif vector is None:
        try:
            result = subprocess.run([sys.executable, "-m", "job_portal_worker.semantic"], input=json.dumps(sections), text=True, capture_output=True, timeout=90,
                                    env={k: v for k, v in os.environ.items() if k not in {"DATABASE_URL", "MIGRATION_DATABASE_URL"}})
            if result.returncode:
                code = "INFERENCE_FAILED"
            else:
                vector = json.dumps(json.loads(result.stdout)["vector"])
        except subprocess.TimeoutExpired:
            code = "INFERENCE_TIMEOUT"
        except Exception:
            code = "MODEL_UNAVAILABLE"
    with connect(config) as db:
        result_row = db.execute("SELECT public.semantic_task_finish(%s,%s,%s,%s::vector,%s) AS ok", (task["id"], task["attempt_count"], input_hash(sections), vector, code)).fetchone()
    print(json.dumps({"event": "embedding_task", "taskId": str(task["id"]), "attempt": task["attempt_count"], "committed": bool(result_row and result_row["ok"]), "code": code}), flush=True)
    return True
