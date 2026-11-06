"""Private storage configuration, independent of installed module location."""
import json
import os
import tempfile
from collections.abc import Mapping
from pathlib import Path


def storage_root(env: Mapping[str, str] | None = None, cwd: Path | None = None) -> Path:
    env = os.environ if env is None else env
    value = env.get("RESUME_STORAGE_ROOT", ".private/resumes")
    if not value.strip():
        raise ValueError("INVALID_STORAGE_ROOT")
    configured = Path(value)
    if configured.is_absolute():
        return configured.resolve()
    start = (cwd or Path.cwd()).resolve()
    for directory in (start, *start.parents):
        manifest = directory / "package.json"
        if manifest.is_file() and (directory / "compose.yaml").is_file():
            if json.loads(manifest.read_text(encoding="utf-8")).get("name") == "job-portal":
                return (directory / configured).resolve()
    raise ValueError("ABSOLUTE_STORAGE_ROOT_REQUIRED")


def probe_storage() -> None:
    """Check read/write/delete ability without accessing any resume or queue row."""
    root = storage_root()
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(prefix=".health-", dir=root) as probe:
        probe.write(b"storage-probe")
        probe.flush()
        os.fsync(probe.fileno())
        probe.seek(0)
        if probe.read() != b"storage-probe":
            raise OSError("STORAGE_PROBE_FAILED")
