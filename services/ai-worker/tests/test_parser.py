import io
import zipfile

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from job_portal_worker.parser import Rejected, extract, private_path, propose
from pathlib import Path

DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def docx(text: str, extra: dict[str, str] | None = None) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<Types><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>'+text+'</w:t></w:r></w:p></w:body></w:document>')
        for name, value in (extra or {}).items():
            z.writestr(name, value)
    return out.getvalue()


def pdf(text: str = "", encrypted: bool = False) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=600, height=800)
    if text:
        stream = DecodedStreamObject()
        stream.set_data(('BT /F1 12 Tf 50 750 Td ('+text+') Tj ET').encode())
        page[NameObject('/Contents')] = writer._add_object(stream)
        font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): writer._add_object(font)})})
    if encrypted:
        writer.encrypt('private')
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def test_real_docx_text() -> None:
    assert extract(docx('Synthetic Candidate React Java'), DOCX) == 'Synthetic Candidate React Java'


def test_real_pdf_text() -> None:
    assert 'Synthetic Candidate' in extract(pdf('Synthetic Candidate React Java'), 'application/pdf')


def test_blank_safe_document_allows_manual_review() -> None:
    assert extract(pdf(), 'application/pdf') == ''
    assert extract(docx(''), DOCX) == ''


@pytest.mark.parametrize('data,media', [(b'',DOCX),(b'PK\x03\x04bad',DOCX),(b'%PDF-1.4\n%%EOF','application/pdf'),(b'not pdf','application/pdf'),(b'hello','text/plain')])
def test_corrupt_or_unsupported(data: bytes, media: str) -> None:
    with pytest.raises(Exception):
        extract(data,media)


def test_encryption_rejected() -> None:
    with pytest.raises(Rejected,match='ENCRYPTED'):
        extract(pdf(encrypted=True),'application/pdf')


@pytest.mark.parametrize('extra', [{'../escape':'x'},{'word/vbaProject.bin':'x'},{'word/_rels/document.xml.rels':'<Relationships><Relationship TargetMode="External" Target="https://example.test"/></Relationships>'},{'word/evil.xml':'<!DOCTYPE a [<!ENTITY x "expansion">]><a>&x;</a>'},{'large.txt':'a'*100000}])
def test_hostile_docx(extra: dict[str,str]) -> None:
    with pytest.raises(Exception):
        extract(docx('Synthetic Candidate',extra),DOCX)


def test_evidence_and_word_boundaries() -> None:
    text='Summary\nJavaScript and React\nEducation\nExample university'
    proposed,evidence=propose(text,[{'id':'1','name':'Java'},{'id':'2','name':'React'}])
    assert proposed['skillIds']==['2']
    assert evidence['skill:2']['quote']=='React'
    assert evidence['sections']['education']==['Example university']
    assert evidence['text']==text


@pytest.mark.parametrize('key',['../file','/tmp/file','bad','a/b'])
def test_no_path_traversal(key: str) -> None:
    with pytest.raises(Rejected):
        private_path(Path('/tmp'),key)


def test_no_active_pdf() -> None:
    writer=PdfWriter()
    writer.add_blank_page(width=600,height=800)
    writer.add_js('app.alert("blocked")')
    out=io.BytesIO()
    writer.write(out)
    with pytest.raises(Rejected,match='ACTIVE_CONTENT'):
        extract(out.getvalue(),'application/pdf')


@pytest.mark.parametrize('filename,media,outcome', [('synthetic.pdf','application/pdf','success'),('synthetic.docx',DOCX,'success'),('blank.docx',DOCX,'manual'),('corrupt.docx',DOCX,'failed'),('encrypted.pdf','application/pdf','failed')])
def test_actual_parser_subprocess(tmp_path: Path, filename: str, media: str, outcome: str) -> None:
    import subprocess
    import sys
    import json
    import hashlib
    import uuid
    data=(Path(__file__).resolve().parents[3]/'fixtures'/'resumes'/filename).read_bytes()
    key=str(uuid.uuid4())
    (tmp_path/key).write_bytes(data)
    request={'root':str(tmp_path),'key':key,'sha256':hashlib.sha256(data).hexdigest(),'media':media,'skills':[]}
    result=subprocess.run([sys.executable,'-m','job_portal_worker.parser'],input=json.dumps(request),capture_output=True,text=True,timeout=35)
    assert result.returncode==0
    assert json.loads(result.stdout)['outcome']==outcome
    assert result.stderr==''


def test_pdf_page_limit() -> None:
    writer=PdfWriter()
    for _ in range(31):
        writer.add_blank_page(width=600,height=800)
    out=io.BytesIO()
    writer.write(out)
    with pytest.raises(Rejected,match='DOCUMENT_LIMIT'):
        extract(out.getvalue(),'application/pdf')
