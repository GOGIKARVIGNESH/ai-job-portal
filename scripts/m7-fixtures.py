"""Synthetic test documents only; never contains real candidate information."""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile, ZIP_DEFLATED
import sys


def docx(text: str) -> bytes:
    from xml.sax.saxutils import escape
    out = BytesIO()
    with ZipFile(out, "w", ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        paragraphs = ''.join('<w:p><w:r><w:t>'+escape(line)+'</w:t></w:r></w:p>' for line in text.splitlines())
        z.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'</w:body></w:document>')
    return out.getvalue()


if __name__ == '__main__':
    root = Path(sys.argv[1] if len(sys.argv)>1 else 'fixtures/resumes')
    root.mkdir(parents=True, exist_ok=True)
    (root/'synthetic.docx').write_bytes(docx('Synthetic Candidate\nSummary\nDeveloper building accessible web applications.\nSkills\nReact Java SQL\nEducation\nExample University, Computer Science\nProjects\nExample task manager'))
    (root/'blank.docx').write_bytes(docx(''))
    (root/'corrupt.docx').write_bytes(b'PK\x03\x04corrupt archive')
    (root/'disguised.pdf').write_bytes(b'This is not a PDF')
    print('Synthetic resume fixtures created.')
