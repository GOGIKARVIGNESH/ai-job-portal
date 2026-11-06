"""Bounded, non-network parsing. Executed in a disposable subprocess, never logs content."""
import hashlib
import io
import json
import logging
import os
import re
import sys
import unicodedata
import zipfile
from pathlib import Path
from typing import Any

from defusedxml import ElementTree
from pypdf import PdfReader
from .pdf_policy import validate_pdf, PdfPolicyError

MAX_BYTES = 5 * 1024 * 1024


class Rejected(Exception):
    pass


def private_path(root: Path, key: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", key):
        raise Rejected("INVALID_KEY")
    return root / key


def extract(data: bytes, media: str) -> str:
    if not 0 < len(data) <= MAX_BYTES:
        raise Rejected("INVALID_SIZE")
    if media == "application/pdf":
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-1024:]:
            raise Rejected("INVALID_PDF")
        reader = PdfReader(io.BytesIO(data), strict=True)
        if reader.is_encrypted:
            raise Rejected("ENCRYPTED_PDF")
        if len(reader.pages) > 30:
            raise Rejected("DOCUMENT_LIMIT")
        try:
            validate_pdf(reader)
        except PdfPolicyError as exc:
            raise Rejected(str(exc)) from exc
        text = "\n".join(page.extract_text() for page in reader.pages)
    elif media == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            names = [e.filename for e in entries]
            if len(entries) > 200 or len(set(names)) != len(names) or sum(e.file_size for e in entries) > 20 * 1024 * 1024:
                raise Rejected("ARCHIVE_LIMIT")
            if not {"[Content_Types].xml", "word/document.xml"}.issubset(names):
                raise Rejected("INVALID_DOCX")
            for entry in entries:
                name = entry.filename
                if name.startswith(("/", "\\")) or ".." in name.split("/") or "\\" in name or ":" in name or entry.flag_bits & 1:
                    raise Rejected("UNSAFE_ARCHIVE")
                if entry.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED}:
                    raise Rejected("UNSUPPORTED_COMPRESSION")
                if entry.file_size > 8 * 1024 * 1024 or entry.file_size / max(1, entry.compress_size) > 200:
                    raise Rejected("ARCHIVE_LIMIT")
                if any(part in name.lower() for part in ("vbaproject", "activex", "embeddings/")):
                    raise Rejected("ACTIVE_CONTENT")
                # Reading all members verifies CRC, with declared size/expansion bounded.
                contents = archive.read(entry)
                if name.endswith((".xml", ".rels")):
                    xml = ElementTree.fromstring(contents)
                    if name.endswith(".rels") and any(n.attrib.get("TargetMode") == "External" for n in xml.iter()):
                        raise Rejected("EXTERNAL_RELATIONSHIP")
            content_types = ElementTree.fromstring(archive.read("[Content_Types].xml"))
            if not any(n.attrib.get("PartName") == "/word/document.xml" and n.attrib.get("ContentType") == "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml" for n in content_types.iter()):
                raise Rejected("INVALID_DOCX")
            doc = ElementTree.fromstring(archive.read("word/document.xml"))
            if doc.tag != "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}document":
                raise Rejected("INVALID_DOCX")
            text = "\n".join("".join(n.itertext()) for n in doc.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"))
    else:
        raise Rejected("UNSUPPORTED_TYPE")
    text = unicodedata.normalize("NFKC", text)
    text = "\n".join(" ".join(line.split()) for line in text.splitlines())
    text = "".join(c for c in text if c in "\n\t" or unicodedata.category(c)[0] != "C")
    if len(text) > 100000:
        raise Rejected("TEXT_LIMIT")
    return text.strip()


def propose(text: str, skills: list[dict[str, str]]) -> tuple[dict[str, Any], dict[str, Any]]:
    """Conservative deterministic suggestions, never guessed education dates or employers."""
    evidence: dict[str, Any] = {"text": text, "source": "automatic", "sections": {}}
    matched: list[str] = []
    for skill in skills:
        match = re.search(r"(?<![\w])" + re.escape(skill["name"]) + r"(?![\w])", text, re.I)
        if match and skill["id"] not in matched:
            matched.append(skill["id"])
            evidence["skill:" + skill["id"]] = {"quote": match.group(), "start": match.start(), "end": match.end()}
    section = "other"
    for line in text.splitlines():
        title = line.lower().strip(" :")
        if title in {"education", "experience", "projects", "certifications", "skills", "summary"}:
            section = title
        else:
            evidence["sections"].setdefault(section, []).append(line)
    return {"skillIds": matched[:50]}, evidence


def main() -> None:
    logging.disable(logging.CRITICAL)
    # Resource limits complement the parent's 30-second timeout (Linux/Docker).
    if sys.platform != "win32":
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (512 * 1024 * 1024, 512 * 1024 * 1024))
        resource.setrlimit(resource.RLIMIT_CPU, (25, 25))
    try:
        request = json.load(sys.stdin)
        path = private_path(Path(request["root"]), request["key"])
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        with os.fdopen(fd, "rb") as file:
            data = file.read(MAX_BYTES + 1)
        if hashlib.sha256(data).hexdigest() != request["sha256"]:
            raise Rejected("FILE_INTEGRITY")
        text = extract(data, request["media"])
        proposal, evidence = propose(text, request["skills"])
        evidence["validationPolicy"] = "pdf-actions-v2" if request["media"] == "application/pdf" else "docx-v1"
        result = {"outcome": "success" if len(text) >= 20 else "manual", "safe": True,
                  "proposal": proposal, "evidence": evidence,
                  "code": "REVIEW_REQUIRED" if len(text) >= 20 else "NO_USABLE_TEXT"}
    except OSError:
        result = {"outcome": "retry", "safe": False, "code": "STORAGE_UNAVAILABLE"}
    except Rejected as error:
        result = {"outcome": "failed", "safe": False, "code": str(error)}
    except Exception:
        result = {"outcome": "failed", "safe": False, "code": "MALFORMED_DOCUMENT"}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
