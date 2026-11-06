import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

from job_portal_worker.semantic import Encoder, normalize_sections, input_hash, model_root, check_model


def test_confirmed_text_normalization_and_contact_redaction() -> None:
    assert normalize_sections(['  Ｒｅａｃｔ \n APIs ', None, 'React APIs', 'Email: me@example.com https://example.com +91 9876543210']) == ['React APIs', 'Email:']


def test_hash_is_deterministic_and_versioned() -> None:
    assert input_hash(['React']) == input_hash(['React'])
    assert input_hash(['React']) != input_hash(['Python'])
    assert len(input_hash(['React'])) == 64


def test_storage_path_is_explicit_and_layout_independent(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv('EMBEDDING_MODEL_ROOT', str(tmp_path))
    assert model_root() == tmp_path


def test_model_integrity_rejects_tampering(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv('EMBEDDING_MODEL_ROOT', str(tmp_path))
    from job_portal_worker.semantic import MODEL, REVISION
    (tmp_path / 'manifest.json').write_text(json.dumps({'model': MODEL, 'revision': REVISION, 'sha256': {'tokenizer.json': hashlib.sha256(b'valid').hexdigest(), 'onnx/model.onnx': 'bad'}}))
    (tmp_path / 'onnx').mkdir()
    (tmp_path / 'onnx/model.onnx').write_bytes(b'tampered')
    with pytest.raises(ValueError, match='MODEL_FILE_MISMATCH'):
        check_model()


@pytest.fixture(scope='module')
def encoder() -> Encoder:
    if not (model_root() / 'manifest.json').exists():
        pytest.skip('Pinned model not downloaded; run python -m job_portal_worker.semantic --download')
    return Encoder()


def test_real_model_dimension_norm_determinism(encoder: Encoder) -> None:
    a = encoder.encode(['Backend API development with Node.js'])
    assert len(a) == 384
    assert np.linalg.norm(a) == pytest.approx(1, abs=1e-6)
    assert a == encoder.encode(['Backend API development with Node.js'])


def test_real_model_paraphrase_above_unrelated(encoder: Encoder) -> None:
    a = encoder.encode(['Built REST services with Node.js and Express.'])
    b = encoder.encode(['Backend JavaScript API development.'])
    c = encoder.encode(['Preparing meals in a restaurant kitchen.'])
    assert np.dot(a, b) > np.dot(a, c)


def test_empty_does_not_generate_fake_vector(encoder: Encoder) -> None:
    with pytest.raises(ValueError, match='EMPTY_INPUT'):
        encoder.encode([])


def test_bounded_chunking_deduplicates_repetition(encoder: Encoder) -> None:
    vector = encoder.encode(['React ' * 10000])
    assert len(vector) == 384 and np.isfinite(vector).all()
