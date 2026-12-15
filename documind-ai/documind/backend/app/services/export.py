import json
from io import BytesIO

from docx import Document as DocxDocument

from ..models import Document

SECTIONS = [
    ("people", "People"), ("organizations", "Organizations"), ("locations", "Locations"),
    ("dates", "Dates"), ("amounts", "Amounts"), ("key_facts", "Key facts"), ("action_items", "Action items"),
]


def _fmt(item) -> str:
    if isinstance(item, dict):
        if "name" in item:
            return f"{item['name']}" + (f" — {item['role']}" if item.get("role") else "")
        return f"{item.get('label', '')}: {item.get('value', '')}"
    return str(item)


def _sections(doc: Document):
    for key, title in SECTIONS:
        items = (doc.key_info or {}).get(key) or []
        if items:
            yield title, [_fmt(i) for i in items]


def to_markdown(doc: Document) -> str:
    out = [f"# {doc.filename}", "", f"**Category:** {doc.category or 'Uncategorized'}  ",
           f"**Tags:** {', '.join(doc.tags or []) or '—'}", "", "## Summary", "", doc.summary or "", ""]
    if doc.bullet_points:
        out += ["## Key takeaways", ""] + [f"- {p}" for p in doc.bullet_points] + [""]
    out += ["## Extracted information", ""]
    for title, items in _sections(doc):
        out += [f"### {title}", ""] + [f"- {i}" for i in items] + [""]
    return "\n".join(out)


def to_json(doc: Document) -> str:
    return json.dumps({
        "filename": doc.filename, "category": doc.category, "tags": doc.tags, "summary": doc.summary,
        "key_takeaways": doc.bullet_points, "extracted_information": doc.key_info,
        "pages": doc.page_count, "processed_at": doc.updated_at.isoformat(),
    }, indent=2, ensure_ascii=False)


def to_docx(doc: Document) -> bytes:
    d = DocxDocument()
    d.add_heading(doc.filename, level=0)
    d.add_paragraph(f"Category: {doc.category or 'Uncategorized'}")
    if doc.tags:
        d.add_paragraph("Tags: " + ", ".join(doc.tags))
    d.add_heading("Summary", level=1)
    d.add_paragraph(doc.summary or "")
    if doc.bullet_points:
        d.add_heading("Key takeaways", level=1)
        for p in doc.bullet_points:
            d.add_paragraph(p, style="List Bullet")
    d.add_heading("Extracted information", level=1)
    for title, items in _sections(doc):
        d.add_heading(title, level=2)
        for i in items:
            d.add_paragraph(i, style="List Bullet")
    buf = BytesIO()
    d.save(buf)
    return buf.getvalue()
