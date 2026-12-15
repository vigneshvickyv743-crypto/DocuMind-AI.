import logging
import re
import shutil
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import case, cast, delete, func, literal_column, or_, select, Text
from sqlalchemy.orm import Session, undefer

from ..config import settings
from ..database import SessionLocal, get_db
from ..deps import get_current_user
from ..models import Comparison, Document, QAMessage, User
from ..schemas import (CompareIn, ComparisonOut, DocumentDetail, DocumentOut, DocumentPage, MessageOut,
                       QuestionIn, SearchHit, SearchIn, SearchOut)
from ..services import ai, export
from ..services.extract import ALLOWED_EXTENSIONS, ExtractionError, extract_text, signature_ok

log = logging.getLogger("documind.documents")
router = APIRouter(prefix="/api", tags=["documents"])
CHUNK = 1024 * 1024


# ---------------------------------------------------------------- helpers
def _owned(db: Session, user: User, doc_id: int, with_text: bool = False) -> Document:
    stmt = select(Document).where(Document.id == doc_id, Document.owner_id == user.id)
    if with_text:
        stmt = stmt.options(undefer(Document.text))
    doc = db.scalar(stmt)
    if not doc:
        raise HTTPException(404, "Document not found.")
    return doc


def _ready(doc: Document) -> None:
    if doc.status != "ready":
        raise HTTPException(409, "This document is still being processed or failed to process.")


def _ai_call(fn, *args):
    try:
        return fn(*args)
    except ai.AIError as e:
        raise HTTPException(502, str(e))


def process_document(doc_id: int) -> None:
    """Background job: extract text, then analyze with Claude."""
    db = SessionLocal()
    try:
        doc = db.scalar(select(Document).where(Document.id == doc_id).options(undefer(Document.text)))
        if not doc:
            return
        try:
            if not doc.char_count:
                text, pages = extract_text(Path(doc.storage_path), "." + doc.file_type)
                doc.text, doc.page_count, doc.char_count = text, pages, len(text)
            result = ai.analyze_document(doc.text, doc.filename)
            doc.summary = result["summary"]
            doc.bullet_points = result.get("bullet_points", [])
            doc.category = result["category"]
            doc.tags = result["tags"]
            doc.key_info = result["key_info"]
            doc.truncated = result["truncated"]
            doc.status, doc.error = "ready", None
        except (ExtractionError, ai.AIError) as e:
            doc.status, doc.error = "failed", str(e)
        except Exception:
            log.exception("Unexpected failure processing document %s", doc_id)
            doc.status, doc.error = "failed", "Unexpected error while processing this document."
        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------------- upload & CRUD
@router.post("/documents", response_model=DocumentOut, status_code=201)
def upload(background: BackgroundTasks, file: UploadFile = File(...),
           db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    name = Path(file.filename or "").name.strip()[:255]
    ext = Path(name).suffix.lower()
    if not name or ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(415, "Only PDF, DOCX and TXT files are supported.")

    folder = Path(settings.upload_dir) / str(user.id)
    folder.mkdir(parents=True, exist_ok=True)
    dest = folder / f"{uuid4().hex}{ext}"
    limit = settings.max_upload_mb * 1024 * 1024
    size, first = 0, True
    try:
        with dest.open("wb") as out:
            while chunk := file.file.read(CHUNK):
                if first:
                    if not signature_ok(ext, chunk[:1024]):
                        raise HTTPException(415, f"This file does not look like a valid {ext[1:].upper()} document.")
                    first = False
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, f"File is too large. The limit is {settings.max_upload_mb} MB.")
                out.write(chunk)
        if size == 0:
            raise HTTPException(400, "The uploaded file is empty.")
    except Exception:
        dest.unlink(missing_ok=True)
        raise

    doc = Document(owner_id=user.id, filename=name, file_type=ext[1:], size_bytes=size,
                   storage_path=str(dest), status="processing")
    db.add(doc)
    db.commit()
    background.add_task(process_document, doc.id)
    return doc


@router.get("/documents", response_model=DocumentPage)
def list_documents(q: str | None = Query(None, max_length=100), category: str | None = None,
                   status: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=50),
                   sort: str = Query("newest", pattern="^(newest|oldest|name)$"),
                   db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    where = [Document.owner_id == user.id]
    if q:
        where.append(Document.filename.ilike(f"%{q.replace('%', '').replace('_', '')}%"))
    if category:
        where.append(Document.category == category)
    if status:
        where.append(Document.status == status)
    total = db.scalar(select(func.count()).select_from(Document).where(*where)) or 0
    order = {"newest": Document.created_at.desc(), "oldest": Document.created_at.asc(),
             "name": func.lower(Document.filename)}[sort]
    items = db.scalars(select(Document).where(*where).order_by(order)
                       .offset((page - 1) * page_size).limit(page_size)).all()
    return DocumentPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/documents/{doc_id}", response_model=DocumentDetail)
def get_document(doc_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _owned(db, user, doc_id)


@router.get("/documents/{doc_id}/text")
def get_text(doc_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, doc_id, with_text=True)
    return {"text": doc.text[:200_000], "truncated": len(doc.text) > 200_000}


@router.get("/documents/{doc_id}/file")
def download_original(doc_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, doc_id)
    path = Path(doc.storage_path)
    if not path.exists():
        raise HTTPException(404, "The original file is no longer available.")
    return FileResponse(path, filename=doc.filename)


@router.delete("/documents/{doc_id}", status_code=204)
def delete_document(doc_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, doc_id)
    path = Path(doc.storage_path)
    db.delete(doc)
    db.commit()
    path.unlink(missing_ok=True)
    return Response(status_code=204)


@router.post("/documents/{doc_id}/reprocess", response_model=DocumentOut)
def reprocess(doc_id: int, background: BackgroundTasks, db: Session = Depends(get_db),
              user: User = Depends(get_current_user)):
    doc = _owned(db, user, doc_id)
    if doc.status == "processing":
        raise HTTPException(409, "This document is already being processed.")
    doc.status, doc.error = "processing", None
    db.commit()
    background.add_task(process_document, doc.id)
    return doc


# ---------------------------------------------------------------- export
@router.get("/documents/{doc_id}/export")
def export_document(doc_id: int, format: str = Query("md", pattern="^(md|json|docx)$"),
                    db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, doc_id)
    _ready(doc)
    stem = re.sub(r"[^\w\-. ]", "_", Path(doc.filename).stem)[:80] or "document"
    if format == "md":
        body, mime = export.to_markdown(doc).encode(), "text/markdown; charset=utf-8"
    elif format == "json":
        body, mime = export.to_json(doc).encode(), "application/json"
    else:
        body = export.to_docx(doc)
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    return Response(body, media_type=mime,
                    headers={"Content-Disposition": f'attachment; filename="{stem}-summary.{format}"'})


# ---------------------------------------------------------------- Q&A
@router.get("/documents/{doc_id}/messages", response_model=list[MessageOut])
def history(doc_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned(db, user, doc_id)
    return db.scalars(select(QAMessage).where(QAMessage.document_id == doc_id, QAMessage.user_id == user.id)
                      .order_by(QAMessage.id)).all()


@router.delete("/documents/{doc_id}/messages", status_code=204)
def clear_history(doc_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned(db, user, doc_id)
    db.execute(delete(QAMessage).where(QAMessage.document_id == doc_id, QAMessage.user_id == user.id))
    db.commit()
    return Response(status_code=204)


@router.post("/documents/{doc_id}/ask", response_model=MessageOut)
def ask(doc_id: int, body: QuestionIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, doc_id, with_text=True)
    _ready(doc)
    past = db.scalars(select(QAMessage).where(QAMessage.document_id == doc_id, QAMessage.user_id == user.id)
                      .order_by(QAMessage.id.desc()).limit(10)).all()[::-1]
    hist = [{"role": m.role, "content": m.content} for m in past]
    answer = _ai_call(ai.answer_question, doc.text, doc.filename, hist, body.question.strip())
    db.add(QAMessage(document_id=doc_id, user_id=user.id, role="user", content=body.question.strip()))
    reply = QAMessage(document_id=doc_id, user_id=user.id, role="assistant", content=answer)
    db.add(reply)
    db.commit()
    return reply


# ---------------------------------------------------------------- compare
def _text_diff(a: str, b: str) -> dict:
    import difflib

    la = [l.strip() for l in a.split("\n") if l.strip()]
    lb = [l.strip() for l in b.split("\n") if l.strip()]
    sm = difflib.SequenceMatcher(None, la, lb, autojunk=False if len(la) + len(lb) < 4000 else True)
    ops, counts = [], {"added": 0, "removed": 0, "changed": 0}
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            continue
        counts[{"insert": "added", "delete": "removed", "replace": "changed"}[tag]] += 1
        if len(ops) < 150:
            clip = lambda lines: [l[:400] for l in lines[:6]]  # noqa: E731
            ops.append({"op": tag, "a": clip(la[i1:i2]), "b": clip(lb[j1:j2])})
    return {"ratio": round(sm.ratio() * 100), "counts": counts, "ops": ops, "omitted": max(0, sum(counts.values()) - len(ops))}


@router.post("/comparisons", response_model=ComparisonOut, status_code=201)
def compare(body: CompareIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if body.doc_a_id == body.doc_b_id:
        raise HTTPException(400, "Choose two different documents to compare.")
    a = _owned(db, user, body.doc_a_id, with_text=True)
    b = _owned(db, user, body.doc_b_id, with_text=True)
    _ready(a), _ready(b)
    semantic = _ai_call(ai.compare_documents, a.filename, a.text, b.filename, b.text)
    row = Comparison(owner_id=user.id, doc_a_id=a.id, doc_b_id=b.id, doc_a_name=a.filename,
                     doc_b_name=b.filename, result={"semantic": semantic, "text_diff": _text_diff(a.text, b.text)})
    db.add(row)
    db.commit()
    return row


@router.get("/comparisons", response_model=list[ComparisonOut])
def list_comparisons(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(Comparison).where(Comparison.owner_id == user.id)
                      .order_by(Comparison.id.desc()).limit(20)).all()


@router.delete("/comparisons/{cid}", status_code=204)
def delete_comparison(cid: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = db.scalar(select(Comparison).where(Comparison.id == cid, Comparison.owner_id == user.id))
    if not row:
        raise HTTPException(404, "Comparison not found.")
    db.delete(row)
    db.commit()
    return Response(status_code=204)


# ---------------------------------------------------------------- natural-language search
REG = literal_column("'english'")


def _words(s: str) -> str:
    return re.sub(r"[^\w\s-]", " ", s, flags=re.UNICODE).strip()


@router.post("/search", response_model=SearchOut)
def search(body: SearchIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    parsed = _ai_call(ai.parse_search_query, body.query)
    keywords = [w for w in (_words(k) for k in parsed.get("keywords", [])) if w][:8] or [_words(body.query)]
    category = parsed.get("category") if parsed.get("category") in ai.CATEGORIES else None

    tsv = func.to_tsvector(REG, Document.text)
    tsq = func.websearch_to_tsquery(REG, " or ".join(f'"{k}"' if " " in k else k for k in keywords))
    like = [Document.filename.ilike(f"%{k}%") for k in keywords] + \
           [Document.summary.ilike(f"%{k}%") for k in keywords] + \
           [cast(Document.tags, Text).ilike(f"%{k}%") for k in keywords]
    score = func.coalesce(func.ts_rank(tsv, tsq), 0) + \
        case((Document.category == category, 0.5), else_=0) + \
        case((or_(*[Document.filename.ilike(f"%{k}%") for k in keywords]), 0.3), else_=0)
    headline = func.ts_headline(REG, Document.text, tsq,
                                'StartSel="[[", StopSel="]]", MaxWords=40, MinWords=15, MaxFragments=1')
    rows = db.execute(
        select(Document.id, Document.filename, Document.category, Document.summary, Document.created_at,
               score.label("score"), headline.label("snippet"))
        .where(Document.owner_id == user.id, Document.status == "ready", or_(tsv.op("@@")(tsq), *like))
        .order_by(score.desc(), Document.created_at.desc()).limit(20)
    ).all()
    hits = []
    for r in rows:
        snippet = r.snippet if "[[" in (r.snippet or "") else (r.summary or "")[:240]
        hits.append(SearchHit(id=r.id, filename=r.filename, category=r.category, snippet=snippet,
                              score=round(float(r.score), 3), created_at=r.created_at))
    return SearchOut(interpretation={"keywords": keywords, "category": category,
                                     "summary": parsed.get("interpretation", "")}, results=hits)


# ---------------------------------------------------------------- dashboard
@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    mine = Document.owner_id == user.id
    by_status = dict(db.execute(select(Document.status, func.count()).where(mine).group_by(Document.status)).all())
    by_cat = db.execute(select(Document.category, func.count()).where(mine, Document.category.is_not(None))
                        .group_by(Document.category).order_by(func.count().desc())).all()
    start = datetime.now(timezone.utc) - timedelta(days=13)
    per_day = dict(db.execute(select(func.date(Document.created_at), func.count())
                              .where(mine, Document.created_at >= start.replace(hour=0, minute=0))
                              .group_by(func.date(Document.created_at))).all())
    today = date.today()
    series = [{"date": (today - timedelta(days=i)).isoformat(),
               "count": per_day.get(today - timedelta(days=i), 0)} for i in range(13, -1, -1)]
    return {
        "total": sum(by_status.values()),
        "ready": by_status.get("ready", 0),
        "processing": by_status.get("processing", 0),
        "failed": by_status.get("failed", 0),
        "storage_bytes": db.scalar(select(func.coalesce(func.sum(Document.size_bytes), 0)).where(mine)) or 0,
        "questions": db.scalar(select(func.count()).select_from(QAMessage)
                               .where(QAMessage.user_id == user.id, QAMessage.role == "user")) or 0,
        "comparisons": db.scalar(select(func.count()).select_from(Comparison).where(Comparison.owner_id == user.id)) or 0,
        "by_category": [{"category": c, "count": n} for c, n in by_cat],
        "uploads_per_day": series,
        "recent": [DocumentOut.model_validate(d).model_dump(mode="json") for d in
                   db.scalars(select(Document).where(mine).order_by(Document.created_at.desc()).limit(6)).all()],
    }
