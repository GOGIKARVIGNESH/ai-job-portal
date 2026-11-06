from dataclasses import dataclass
from collections.abc import Mapping
from urllib.parse import urlparse

@dataclass(frozen=True)
class Config:
    database_url: str
    poll_seconds: int


def read_config(env: Mapping[str, str]) -> Config:
    url = env.get("DATABASE_URL", "")
    if urlparse(url).scheme not in {"postgres", "postgresql"}:
        raise ValueError("Invalid DATABASE_URL")
    try:
        interval = int(env.get("WORKER_POLL_SECONDS", "10"))
    except ValueError:
        raise ValueError("Invalid WORKER_POLL_SECONDS") from None
    if not 1 <= interval <= 300:
        raise ValueError("Invalid WORKER_POLL_SECONDS")
    return Config(url, interval)
