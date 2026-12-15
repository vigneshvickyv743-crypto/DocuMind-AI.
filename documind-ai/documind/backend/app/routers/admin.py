import shutil
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import require_admin
from ..models import Document, QAMessage, User
from ..schemas import AdminUserCreate, AdminUserOut, AdminUserUpdate, UserOut
from ..security import hash_password

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _active_admins(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(User).where(User.role == "admin", User.is_active)) or 0


@router.get("/stats")
def stats(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    now = datetime.now(timezone.utc)
    users = db.execute(select(func.count(), func.count().filter(User.is_active),
                              func.count().filter(User.role == "admin")).select_from(User)).one()
    by_status = dict(db.execute(select(Document.status, func.count()).group_by(Document.status)).all())
    start = (now - timedelta(days=13)).replace(hour=0, minute=0)
    per_day = dict(db.execute(select(func.date(Document.created_at), func.count())
                              .where(Document.created_at >= start).group_by(func.date(Document.created_at))).all())
    today = date.today()
    return {
        "users": users[0], "active_users": users[1], "admins": users[2],
        "documents": sum(by_status.values()), "by_status": by_status,
        "storage_bytes": db.scalar(select(func.coalesce(func.sum(Document.size_bytes), 0))) or 0,
        "questions": db.scalar(select(func.count()).select_from(QAMessage).where(QAMessage.role == "user")) or 0,
        "active_last_7_days": db.scalar(select(func.count()).select_from(User)
                                        .where(User.last_login_at >= now - timedelta(days=7))) or 0,
        "uploads_per_day": [{"date": (today - timedelta(days=i)).isoformat(),
                             "count": per_day.get(today - timedelta(days=i), 0)} for i in range(13, -1, -1)],
    }


@router.get("/users", response_model=list[AdminUserOut])
def list_users(q: str | None = Query(None, max_length=100), db: Session = Depends(get_db),
               _: User = Depends(require_admin)):
    stmt = (select(User, func.count(Document.id), func.coalesce(func.sum(Document.size_bytes), 0))
            .outerjoin(Document, Document.owner_id == User.id).group_by(User.id).order_by(User.created_at.desc()))
    if q:
        like = f"%{q.replace('%', '')}%"
        stmt = stmt.where(or_(User.email.ilike(like), User.full_name.ilike(like)))
    out = []
    for user, count, size in db.execute(stmt).all():
        item = AdminUserOut.model_validate(user)
        item.document_count, item.storage_bytes = count, int(size)
        out.append(item)
    return out


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(body: AdminUserCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists.")
    user = User(email=email, full_name=body.full_name, role=body.role, hashed_password=hash_password(body.password))
    db.add(user)
    db.commit()
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: AdminUserUpdate, db: Session = Depends(get_db),
                admin: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    if user.id == admin.id and (body.role == "user" or body.is_active is False):
        raise HTTPException(400, "You cannot demote or deactivate your own account.")
    if body.full_name is not None:
        user.full_name = body.full_name.strip()
    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.password:
        user.hashed_password = hash_password(body.password)
    db.flush()
    if _active_admins(db) == 0:
        db.rollback()
        raise HTTPException(400, "At least one active administrator is required.")
    db.commit()
    return user


@router.delete("/users/{user_id}", status_code=204)
def delete_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    if user.id == admin.id:
        raise HTTPException(400, "You cannot delete your own account.")
    db.delete(user)
    db.commit()
    shutil.rmtree(Path(settings.upload_dir) / str(user_id), ignore_errors=True)
    return Response(status_code=204)
