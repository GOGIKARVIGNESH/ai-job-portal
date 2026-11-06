"""Synthetic fixtures contain no personal resume information."""
import io
import os
from pathlib import Path
import pytest
from pypdf import PdfWriter
from pypdf.generic import ArrayObject, DictionaryObject, NameObject, TextStringObject
from job_portal_worker.parser import extract, Rejected


def document(kind: str = '/GoTo', uri: str = 'https://example.test', opening: bool = False, chain: bool = False) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=600, height=800)
    action = DictionaryObject({NameObject('/S'): NameObject(kind)})
    if kind == '/GoTo':
        action[NameObject('/D')] = ArrayObject([page.indirect_reference, NameObject('/Fit')])
    elif kind == '/URI':
        action[NameObject('/URI')] = TextStringObject(uri)
    if chain:
        action[NameObject('/Next')] = DictionaryObject({NameObject('/S'): NameObject('/JavaScript'), NameObject('/JS'): TextStringObject('blocked')})
    if opening:
        writer.root_object[NameObject('/OpenAction')] = action
    else:
        page[NameObject('/Annots')] = ArrayObject([DictionaryObject({NameObject('/Subtype'): NameObject('/Link'), NameObject('/A'): action})])
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.mark.parametrize('uri', ['https://example.test/cv', 'http://example.test', 'mailto:synthetic@example.test', 'tel:+15551234567'])
def test_explicit_safe_links(uri: str) -> None:
    assert extract(document('/URI', uri), 'application/pdf') == ''


@pytest.mark.parametrize('opening', [False, True])
def test_local_navigation(opening: bool) -> None:
    assert extract(document(opening=opening), 'application/pdf') == ''


@pytest.mark.parametrize('kind', ['/JavaScript', '/Launch', '/GoToR', '/GoToE', '/SubmitForm', '/Unknown'])
def test_unsafe_and_unknown_actions(kind: str) -> None:
    with pytest.raises(Rejected, match='ACTIVE_CONTENT'):
        extract(document(kind), 'application/pdf')


@pytest.mark.parametrize('uri', ['javascript:alert(1)', 'file:///private/file', 'data:text/plain,hello', '//example.test', 'https://user:password@example.test', 'https://example.test\n', 'tel:', 'mailto:'])
def test_unsafe_links(uri: str) -> None:
    with pytest.raises(Rejected, match='ACTIVE_CONTENT'):
        extract(document('/URI', uri), 'application/pdf')


def test_auto_open_uri_and_chained_script_blocked() -> None:
    for data in [document('/URI', opening=True), document(chain=True), document(opening=True, chain=True)]:
        with pytest.raises(Rejected, match='ACTIVE_CONTENT'):
            extract(data, 'application/pdf')


def test_embedded_attachment_blocked() -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=600, height=800)
    writer.add_attachment('synthetic.txt', b'not a resume')
    output = io.BytesIO()
    writer.write(output)
    with pytest.raises(Rejected, match='ACTIVE_CONTENT'):
        extract(output.getvalue(), 'application/pdf')


def test_invalid_local_destination_blocked() -> None:
    from pypdf import PdfReader
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(document(opening=True))))
    writer.root_object['/OpenAction'][NameObject('/D')] = ArrayObject([TextStringObject('not-a-page'), NameObject('/Fit')])
    output = io.BytesIO()
    writer.write(output)
    with pytest.raises(Rejected, match='ACTIVE_CONTENT'):
        extract(output.getvalue(), 'application/pdf')


@pytest.mark.skipif(not os.environ.get('M11_PRIVATE_PDF'), reason='Private user PDF not included in release')
def test_original_private_pdf(tmp_path: Path) -> None:
    # Assert usable extraction without leaking personal text or adding it to fixtures.
    text = extract(Path(os.environ['M11_PRIVATE_PDF']).read_bytes(), 'application/pdf')
    assert len(text) >= 100
    import hashlib
    import json
    import subprocess
    import sys
    import uuid
    data = Path(os.environ['M11_PRIVATE_PDF']).read_bytes()
    key = str(uuid.uuid4())
    (tmp_path / key).write_bytes(data)
    request = {'root': str(tmp_path), 'key': key, 'sha256': hashlib.sha256(data).hexdigest(), 'media': 'application/pdf', 'skills': []}
    process = subprocess.run([sys.executable, '-m', 'job_portal_worker.parser'], input=json.dumps(request), capture_output=True, text=True, timeout=35)
    assert process.returncode == 0
    result = json.loads(process.stdout)
    assert result['safe'] is True and result['outcome'] == 'success'
    assert result['code'] == 'REVIEW_REQUIRED'
    assert result['evidence']['validationPolicy'] == 'pdf-actions-v2'
    assert len(result['evidence']['text']) >= 100
    assert process.stderr == ''



def test_explicit_open_destination_without_action() -> None:
    writer = PdfWriter()
    page = writer.add_blank_page(width=600, height=800)
    writer.root_object[NameObject('/OpenAction')] = ArrayObject([page.indirect_reference, NameObject('/Fit')])
    output = io.BytesIO()
    writer.write(output)
    assert extract(output.getvalue(), 'application/pdf') == ''


def test_file_attachment_annotation_blocked() -> None:
    writer = PdfWriter()
    page = writer.add_blank_page(width=600, height=800)
    page[NameObject('/Annots')] = ArrayObject([DictionaryObject({NameObject('/Subtype'): NameObject('/FileAttachment')})])
    output = io.BytesIO()
    writer.write(output)
    with pytest.raises(Rejected, match='ACTIVE_CONTENT'):
        extract(output.getvalue(), 'application/pdf')


def test_named_local_destination() -> None:
    writer = PdfWriter()
    writer.add_blank_page(width=600, height=800)
    writer.add_named_destination('local-page', 0)
    writer.root_object[NameObject('/OpenAction')] = DictionaryObject({NameObject('/S'): NameObject('/GoTo'), NameObject('/D'): TextStringObject('local-page')})
    output = io.BytesIO()
    writer.write(output)
    assert extract(output.getvalue(), 'application/pdf') == ''
