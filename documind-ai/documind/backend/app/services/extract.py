"""Text extraction for PDF, DOCX and TXT files, plus upload signature checks."""
import re
from pathlib import Path

from docx import Document as DocxDocument
from pypdf import PdfReader
from pypdf.errors import PyPdfError

from ..config import settings

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}


class ExtractionError(Exception):
    pass


def signature_ok(ext: str, head: bytes) -> bool:
    if ext == ".pdf":
        return head.lstrip()[:5] == b"%PDF-"
    if ext == ".docx":
        return head[:4] == b"PK\x03\x04"
    if ext == ".txt":
        return b"\x00" not in head  # reject binary content masquerading as text
    return False


def _clean(text: str) -> str:
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _pdf(path: Path) -> tuple[str, int]:
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ExtractionError("This PDF is password-protected. Remove the password and upload it again.")
        pages = [(p.extract_text() or "") for p in reader.pages]
    except ExtractionError:
        raise
    except (PyPdfError, ValueError, KeyError, OSError) as e:
        raise ExtractionError("This PDF could not be read. The file may be corrupted.") from e
    return "\n\n".join(pages), len(pages)


def _docx(path: Path) -> tuple[str, None]:
    try:
        doc = DocxDocument(str(path))
    except Exception as e:  # python-docx raises several unrelated types on bad input
        raise ExtractionError("This Word document could not be read. The file may be corrupted.") from e
    parts = [p.text for p in doc.paragraphs]
    for table in doc.tables:
        for row in table.rows:
            parts.append(" | ".join(c.text.strip() for c in row.cells))
    return "\n".join(parts), None


def _txt(path: Path) -> tuple[str, None]:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16", "cp1252"):
        try:
            return raw.decode(enc), None
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace"), None


def extract_text(path: Path, ext: str) -> tuple[str, int | None]:
    if ext == ".pdf":
        text, pages = _pdf(path)
    elif ext == ".docx":
        text, pages = _docx(path)
    elif ext == ".txt":
        text, pages = _txt(path)
    else:
        raise ExtractionError("Unsupported file type.")
    text = _clean(text)
    if len(text) < 20:
        raise ExtractionError(
            "No readable text was found. Scanned or image-only documents are not supported yet."
        )
    return text[: settings.max_doc_chars], pages
