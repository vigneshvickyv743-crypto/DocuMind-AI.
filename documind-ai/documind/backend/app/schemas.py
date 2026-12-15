import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


def _check_password(v: str) -> str:
    if len(v.encode()) > 72:
        raise ValueError("Password must be at most 72 bytes long")
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters")
    if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
        raise ValueError("Password must contain at least one letter and one number")
    return v


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth / users ----------
class RegisterIn(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=100)
    password: str

    _pw = field_validator("password")(_check_password)

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        return v.strip()


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=200)


class UserOut(ORM):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class AdminUserOut(UserOut):
    document_count: int = 0
    storage_bytes: int = 0


class AdminUserCreate(RegisterIn):
    role: Literal["user", "admin"] = "user"


class AdminUserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    role: Literal["user", "admin"] | None = None
    is_active: bool | None = None
    password: str | None = None

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str | None) -> str | None:
        return _check_password(v) if v is not None else v


# ---------- documents ----------
class DocumentOut(ORM):
    id: int
    filename: str
    file_type: str
    size_bytes: int
    status: str
    error: str | None = None
    page_count: int | None = None
    char_count: int = 0
    summary: str | None = None
    category: str | None = None
    tags: list[str] = []
    created_at: datetime
    updated_at: datetime


class DocumentDetail(DocumentOut):
    bullet_points: list[str] = []
    key_info: dict = {}
    truncated: bool = False


class DocumentPage(BaseModel):
    items: list[DocumentOut]
    total: int
    page: int
    page_size: int


class QuestionIn(BaseModel):
    question: str = Field(min_length=2, max_length=2000)


class MessageOut(ORM):
    id: int
    role: str
    content: str
    created_at: datetime


class CompareIn(BaseModel):
    doc_a_id: int
    doc_b_id: int


class ComparisonOut(ORM):
    id: int
    doc_a_id: int
    doc_b_id: int
    doc_a_name: str
    doc_b_name: str
    result: dict
    created_at: datetime


class SearchIn(BaseModel):
    query: str = Field(min_length=2, max_length=300)


class SearchHit(BaseModel):
    id: int
    filename: str
    category: str | None
    snippet: str
    score: float
    created_at: datetime


class SearchOut(BaseModel):
    interpretation: dict
    results: list[SearchHit]
