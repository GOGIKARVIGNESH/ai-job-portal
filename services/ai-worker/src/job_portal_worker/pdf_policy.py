"""Conservative PDF feature policy; inspect only, never execute, fetch or rewrite.

Allow local destinations and explicit web/contact links. Document-open actions
may only navigate locally. Unknown actions fail closed. Existing parser process
resource limits bound object resolution as well as extraction.
"""
import math
from urllib.parse import urlsplit
from typing import Any, NoReturn
from pypdf import PdfReader
from pypdf.generic import NullObject


class PdfPolicyError(Exception):
    pass


def validate_pdf(reader: PdfReader) -> None:
    seen: set[int] = set()
    pages = {(p.indirect_reference.idnum, p.indirect_reference.generation) for p in reader.pages if p.indirect_reference}
    blocked_keys = {'/JS', '/JavaScript', '/Launch', '/AA', '/EmbeddedFiles', '/EF', '/RichMedia', '/XFA'}
    blocked_types = {'/FileAttachment', '/RichMedia', '/Movie', '/Sound', '/Screen', '/3D'}
    forbidden_actions = {'/JavaScript', '/Launch', '/GoToR', '/GoToE', '/SubmitForm', '/ImportData', '/Rendition', '/Movie', '/Sound', '/Hide', '/SetOCGState', '/Trans', '/Named', '/Thread', '/ResetForm'}

    def resolve(value: Any) -> Any:
        return value.get_object() if hasattr(value, 'get_object') else value

    def reject() -> NoReturn:
        raise PdfPolicyError('ACTIVE_CONTENT')

    def destination(value: Any, depth: int = 0) -> None:
        if depth > 8:
            reject()
        value = resolve(value)
        if isinstance(value, str):
            target = reader.named_destinations.get(value)
            if target is None:
                reject()
            destination(target.dest_array, depth + 1)
            return
        if not isinstance(value, list) or len(value) < 2:
            reject()
        page = value[0]
        if (getattr(page, 'idnum', None), getattr(page, 'generation', None)) not in pages:
            reject()
        arity = {'/XYZ': 5, '/Fit': 2, '/FitH': 3, '/FitV': 3, '/FitR': 6, '/FitB': 2, '/FitBH': 3, '/FitBV': 3}
        if arity.get(str(value[1])) != len(value):
            reject()
        for coord in value[2:]:
            coord = resolve(coord)
            if not isinstance(coord, NullObject) and (isinstance(coord, bool) or not isinstance(coord, (int, float)) or not math.isfinite(coord)):
                reject()

    def action(value: Any, opening: bool = False, depth: int = 0) -> None:
        if depth > 20:
            reject()
        value = resolve(value)
        if not isinstance(value, dict):
            reject()
        kind = str(value.get('/S', ''))
        if kind == '/GoTo':
            destination(value.get('/D'))
        elif kind == '/URI' and not opening:
            uri = resolve(value.get('/URI'))
            if not isinstance(uri, str) or len(uri) > 2048 or any(ord(c) < 33 or ord(c) == 127 for c in uri) or '\\' in uri:
                reject()
            parsed = urlsplit(uri)
            if parsed.scheme.lower() not in {'https', 'http', 'mailto', 'tel'}:
                reject()
            if parsed.scheme.lower() in {'https', 'http'} and (not parsed.hostname or parsed.username or parsed.password):
                reject()
            if parsed.scheme.lower() in {'mailto', 'tel'} and (not parsed.path or parsed.netloc):
                reject()
        else:
            reject()
        if '/Next' in value:
            following = resolve(value['/Next'])
            for item in following if isinstance(following, list) else [following]:
                action(item, opening, depth + 1)

    def inspect(value: Any, depth: int = 0) -> None:
        if depth > 100 or len(seen) > 100000:
            raise PdfPolicyError('DOCUMENT_LIMIT')
        value = resolve(value)
        if id(value) in seen:
            return
        seen.add(id(value))
        if isinstance(value, dict):
            if set(value) & blocked_keys or str(value.get('/Subtype')) in blocked_types or str(value.get('/S')) in forbidden_actions:
                reject()
            if value.get('/Type') == '/Action':
                action(value)
            if '/A' in value:
                action(value['/A'])
            if '/OpenAction' in value:
                opening = resolve(value['/OpenAction'])
                if isinstance(opening, dict):
                    action(opening, True)
                else:
                    destination(opening)
            if '/Dest' in value:
                destination(value['/Dest'])
            for item in value.values():
                inspect(item, depth + 1)
        elif isinstance(value, list):
            for item in value:
                inspect(item, depth + 1)
    inspect(reader.trailer)
