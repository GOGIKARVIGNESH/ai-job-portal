"""Pinned CPU sentence-transformer inference. No network, remote code or document logging."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import unicodedata
from typing import Any

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
PROCESSING_VERSION = "minilm-1110a243-sections-v1"
DIMENSIONS = 384
FILES = ("onnx/model.onnx", "tokenizer.json")
FILE_HASHES = {
    "onnx/model.onnx": "6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452",
    "tokenizer.json": "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
}


def model_root() -> Path:
    # Installed outside the source tree; Docker sets an explicit immutable image path.
    return Path(os.environ.get("EMBEDDING_MODEL_ROOT", str(Path.home() / ".cache" / "job-portal" / PROCESSING_VERSION))).expanduser().resolve()


def normalize_sections(sections: list[str | None]) -> list[str]:
    result = []
    for section in sections:
        text = unicodedata.normalize("NFKC", section or "")
        # Defense in depth for accidental contact information in free text.
        text = re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|https?://\S+|\+?\d[\d ()-]{7,}\d", " ", text)
        text = " ".join(text.split())[:20000]
        if text and text not in result:
            result.append(text)
    return result


def input_hash(sections: list[str]) -> str:
    return hashlib.sha256(json.dumps([PROCESSING_VERSION, sections], ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def check_model() -> None:
    root = model_root()
    manifest = json.loads((root / "manifest.json").read_text())
    if manifest["revision"] != REVISION or manifest["model"] != MODEL:
        raise ValueError("MODEL_REVISION_MISMATCH")
    for name in FILES:
        if manifest["sha256"][name] != FILE_HASHES[name] or hashlib.sha256((root / name).read_bytes()).hexdigest() != FILE_HASHES[name]:
            raise ValueError("MODEL_FILE_MISMATCH")


def download_model() -> None:
    from huggingface_hub import hf_hub_download
    import shutil
    root = model_root()
    root.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for name in FILES:
        source = hf_hub_download(MODEL, name, revision=REVISION)
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        hashes[name] = hashlib.sha256(target.read_bytes()).hexdigest()
    (root / "manifest.json").write_text(json.dumps({"model": MODEL, "revision": REVISION, "sha256": hashes}, indent=2))
    check_model()
    print(json.dumps({"event": "model_prepared", "revision": REVISION, "dimensions": DIMENSIONS}))


class Encoder:
    def __init__(self) -> None:
        import onnxruntime as ort  # type: ignore[import-untyped]
        from tokenizers import Tokenizer  # type: ignore[import-untyped]
        check_model()
        self.tokenizer = Tokenizer.from_file(str(model_root() / "tokenizer.json"))
        self.tokenizer.no_truncation()
        self.tokenizer.no_padding()
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(model_root() / "onnx/model.onnx"), sess_options=options, providers=["CPUExecutionProvider"])

    def encode(self, sections: list[str]) -> list[float]:
        import numpy as np
        vectors = []
        for text in sections:
            tokens = self.tokenizer.encode(text, add_special_tokens=False).ids
            chunks: list[list[int]] = []
            for start in range(0, min(len(tokens), 254 * 4), 254):
                chunk = tokens[start:start + 254]
                if chunk not in chunks:
                    chunks.append(chunk)
            section_vectors = []
            for chunk in chunks:
                ids = np.array([[101, *chunk, 102]], dtype=np.int64)
                feed: dict[str, Any] = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
                feed = {item.name: feed[item.name] for item in self.session.get_inputs()}
                hidden = self.session.run(None, feed)[0]
                vector = hidden.mean(axis=1)[0]
                vector = vector / np.linalg.norm(vector)
                section_vectors.append(vector)
            if section_vectors:
                vector = np.mean(section_vectors, axis=0)
                vectors.append(vector / np.linalg.norm(vector))
        if not vectors:
            raise ValueError("EMPTY_INPUT")
        vector = np.mean(vectors, axis=0)
        norm = np.linalg.norm(vector)
        if norm == 0 or not np.isfinite(vector).all() or vector.shape != (DIMENSIONS,):
            raise ValueError("INVALID_EMBEDDING")
        return [float(v) for v in vector / norm]


def main() -> None:
    import sys
    if "--download" in sys.argv:
        download_model()
    elif "--check" in sys.argv:
        check_model()
        print(json.dumps({"event": "model_ready", "revision": REVISION}))
    else:
        sections = normalize_sections(json.load(sys.stdin))
        print(json.dumps({"vector": Encoder().encode(sections), "hash": input_hash(sections)}))


if __name__ == "__main__":
    main()
