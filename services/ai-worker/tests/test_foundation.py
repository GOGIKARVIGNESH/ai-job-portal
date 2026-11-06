import pytest
from job_portal_worker.config import read_config
from job_portal_worker.__main__ import check_once


def test_requires_database() -> None:
    with pytest.raises(ValueError, match="DATABASE_URL"):
        read_config({})


@pytest.mark.parametrize("interval", ["0", "301", "nonsense"])
def test_rejects_poll_interval(interval: str) -> None:
    with pytest.raises(ValueError, match="WORKER_POLL_SECONDS"):
        read_config({"DATABASE_URL": "postgresql://localhost/test", "WORKER_POLL_SECONDS": interval})


def test_dependency_probe_failure_is_safe() -> None:
    config = read_config({"DATABASE_URL": "postgresql://localhost/test"})

    def broken(_: object) -> None:
        raise RuntimeError("secret connection details")

    assert check_once(config, broken) is False


def test_successful_probe() -> None:
    config = read_config({"DATABASE_URL": "postgresql://localhost/test"})
    assert check_once(config, lambda _: None)
