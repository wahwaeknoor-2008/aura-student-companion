import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import smtplib
import ssl
import time
from collections import OrderedDict, deque
from email.message import EmailMessage
from pathlib import Path
from threading import Lock
from datetime import date, datetime, timezone
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field, EmailStr
from pwdlib import PasswordHash
from sqlalchemy import create_engine, String, DateTime, Boolean, JSON, delete, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy import select, text, ForeignKey
from sqlalchemy.pool import NullPool
from sqlalchemy.dialects.postgresql import insert as pg_insert

if __package__:
    from .workspace import SaveWorkspace, Priority
else:
    from workspace import SaveWorkspace, Priority
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("aura")

app = FastAPI(
    title="AURA API",
    description="Backend for the AURA student companion.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "").split(",")
        if origin.strip()
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --------------------------------------------------
# DATABASE
# --------------------------------------------------

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./aura.db")

if DATABASE_URL.startswith(("postgres://", "postgresql://")):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.split("://", 1)[1]

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False}
    if DATABASE_URL.startswith("sqlite")
    else {"prepare_threshold": None, "connect_timeout": 12}
    if DATABASE_URL.startswith("postgresql+psycopg://")
    else {},
    **({"poolclass": NullPool} if os.getenv("VERCEL") else {}),
)

SessionLocal = sessionmaker(bind=engine)


class Base(DeclarativeBase):
    pass


class Student(Base):
    __tablename__ = "students"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
    )


class Challenge(Base):
    __tablename__ = "auth_challenges"
    email: Mapped[str] = mapped_column(String(320), primary_key=True)
    purpose: Mapped[str] = mapped_column(String(20), primary_key=True)
    digest: Mapped[str] = mapped_column(String(64))
    created: Mapped[int]
    attempts: Mapped[int] = mapped_column(default=0)


class StudyWorkspace(Base):
    __tablename__ = "study_workspaces"
    student_id: Mapped[int] = mapped_column(primary_key=True)
    revision: Mapped[int]
    data: Mapped[dict] = mapped_column(JSON)


class RecoveryKey(Base):
    __tablename__ = "workspace_recovery_keys"
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), primary_key=True)
    digest: Mapped[str] = mapped_column(String(64))


class RequestWindow(Base):
    __tablename__ = "aura_request_windows"
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires: Mapped[int] = mapped_column(index=True)
    hits: Mapped[int]


class AppSetting(Base):
    __tablename__ = "aura_app_settings"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[str] = mapped_column(String(150))


def initialize_database():
    with engine.begin() as conn:
        if conn.dialect.name == "postgresql":
            # Serialize cold starts so table creation and key generation happen once.
            conn.execute(text("SELECT pg_advisory_xact_lock(1500231776)"))
        Base.metadata.create_all(conn)
        if os.getenv("VERCEL") and not os.getenv("AURA_SESSION_SECRET"):
            key = "session-signing-key"
            value = conn.scalar(select(AppSetting.value).where(AppSetting.key == key))
            if not value:
                value = secrets.token_urlsafe(48)
                conn.execute(AppSetting.__table__.insert().values(key=key, value=value))
            return value
    return None


database_session_secret = initialize_database()

password_hash = PasswordHash.recommended()
bearer_scheme = HTTPBearer(auto_error=False)
SESSION_LIFETIME_SECONDS = 12 * 60 * 60


def get_session_secret() -> bytes:
    secret = os.getenv("AURA_SESSION_SECRET") or database_session_secret
    if not secret or len(secret) < 32:
        raise HTTPException(
            status_code=503,
            detail="Session authentication is not configured. Check AURA_SESSION_SECRET.",
        )
    return secret.encode("utf-8")


def _b64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def create_access_token(student: Student) -> str:
    now = int(datetime.now(timezone.utc).timestamp())
    payload = {
        "sub": str(student.id),
        "pw": hashlib.sha256(student.password_hash.encode()).hexdigest(),
        "iat": now,
        "exp": now + SESSION_LIFETIME_SECONDS,
    }
    payload_part = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signature = hmac.new(
        get_session_secret(),
        payload_part.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{payload_part}.{_b64url_encode(signature)}"


def get_current_student(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> Student:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Please log in to continue.")

    try:
        payload_part, signature_part = credentials.credentials.split(".", 1)
        expected_signature = hmac.new(
            get_session_secret(),
            payload_part.encode("ascii"),
            hashlib.sha256,
        ).digest()
        supplied_signature = _b64url_decode(signature_part)

        if not hmac.compare_digest(expected_signature, supplied_signature):
            raise ValueError("Invalid signature")

        payload = json.loads(_b64url_decode(payload_part))
        student_id = int(payload["sub"])
        expires_at = int(payload["exp"])

        if expires_at <= int(datetime.now(timezone.utc).timestamp()):
            raise ValueError("Expired token")

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Your session is invalid or expired. Please log in again.",
        )

    db = SessionLocal()
    try:
        student = db.query(Student).filter(Student.id == student_id).first()
        if (
            not student
            or not student.is_verified
            or not student.password_hash
            or payload.get("pw")
            != hashlib.sha256(student.password_hash.encode()).hexdigest()
        ):
            raise HTTPException(
                status_code=401,
                detail="Your session is no longer valid. Please log in again.",
            )
        # Return a detached object containing only the fields used by routes.
        db.expunge(student)
        return student
    finally:
        db.close()


# --------------------------------------------------
# SECURITY HELPERS
# --------------------------------------------------


def normalize_email(email: str) -> str:
    return email.strip().lower()


def validate_university_email(email: str) -> bool:
    # Initial development rule: reject common personal email domains.
    # This does not prove current university enrolment.
    personal_domains = {
        "gmail.com",
        "outlook.com",
        "hotmail.com",
        "yahoo.com",
        "icloud.com",
        "proton.me",
    }
    domain = email.rsplit("@", 1)[-1].lower()
    return domain not in personal_domains


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------


class RegisterRequest(BaseModel):
    email: EmailStr


class VerifyRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")


class CompleteRegistrationRequest(BaseModel):
    ticket: str = Field(min_length=30, max_length=128)
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)


class HandleSignup(BaseModel):
    username: str = Field(
        min_length=3, max_length=30, pattern=r"^[a-zA-Z][a-zA-Z0-9_-]*$"
    )
    password: str = Field(min_length=12, max_length=128)


class HandleRecovery(BaseModel):
    username: str = Field(min_length=3, max_length=30)
    recovery_key: str = Field(min_length=24, max_length=100)
    new_password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseModel):
    # This legacy field also accepts a username, which never contains an @.
    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=12, max_length=128)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class PlannerContext(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    due: date
    priority: Priority


class ChatRequest(BaseModel):
    planner: list[PlannerContext] = Field(default_factory=list, max_length=5)
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=10)
    memories: list[Annotated[str, Field(max_length=300)]] = Field(
        default_factory=list, max_length=30
    )


class ChatResponse(BaseModel):
    reply: str


# --------------------------------------------------
# BASIC ROUTES
# --------------------------------------------------


@app.get("/")
def root():
    if (WEB_DIST / "index.html").exists():
        return FileResponse(WEB_DIST / "index.html")
    return {"name": "AURA API", "status": "running"}


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "healthy"}


# --------------------------------------------------
# STUDENT REGISTRATION
# --------------------------------------------------

# Keep short-lived limits bounded in this single-worker deployment.
_rate_lock = Lock()
_rate_windows = OrderedDict()


def rate_limit(key, count, seconds):
    if os.getenv("VERCEL") and engine.dialect.name == "postgresql":
        now = int(time.time())
        bucket = now // seconds
        fingerprint = hmac.new(
            get_session_secret(), repr((key, bucket)).encode(), hashlib.sha256
        ).hexdigest()
        with engine.begin() as conn:
            statement = pg_insert(RequestWindow).values(
                key=fingerprint, hits=1, expires=(bucket + 1) * seconds
            )
            statement = statement.on_conflict_do_update(
                index_elements=[RequestWindow.key],
                set_={"hits": RequestWindow.hits + 1},
                where=RequestWindow.hits < count,
            ).returning(RequestWindow.hits)
            allowed = conn.scalar(statement)
            if secrets.randbelow(64) == 0:
                conn.execute(delete(RequestWindow).where(RequestWindow.expires < now))
        if allowed is None:
            raise HTTPException(429, "Please wait before trying again.")
        return
    now = time.monotonic()
    with _rate_lock:
        hits = _rate_windows.setdefault(key, deque())
        _rate_windows.move_to_end(key)
        while hits and hits[0] <= now - seconds:
            hits.popleft()
        if len(hits) >= count:
            raise HTTPException(429, "Please wait before trying again.")
        hits.append(now)
        if len(_rate_windows) > 10000:
            _rate_windows.popitem(last=False)


def client_ip(req):
    if os.getenv("VERCEL") and req.headers.get("x-vercel-forwarded-for"):
        return req.headers["x-vercel-forwarded-for"].split(",")[0].strip()
    return req.client.host if req.client else "local"


def digest(email, purpose, value):
    return hmac.new(
        get_session_secret(), f"{email}|{purpose}|{value}".encode(), hashlib.sha256
    ).hexdigest()


def deliver_code(email, code, purpose):
    host = os.getenv("SMTP_HOST")
    if not host:
        if os.getenv("AURA_DEV_MODE", "").lower() == "true":
            logger.info("Local %s code for %s: %s", purpose, email, code)
            return
        raise HTTPException(
            503, "Email delivery is unavailable. Please try again later."
        )
    if not os.getenv("SMTP_FROM"):
        raise HTTPException(
            503, "Email delivery is unavailable. Check the sender configuration."
        )
    msg = EmailMessage()
    msg["From"] = os.environ["SMTP_FROM"]
    msg["To"] = email
    msg["Subject"] = (
        "Your AURA "
        + ("verification" if purpose == "signup" else "password reset")
        + " code"
    )
    msg.set_content(f"Your AURA code is {code}. It expires in 10 minutes.")
    port = int(os.getenv("SMTP_PORT", "587"))
    try:
        if port == 465:
            smtp = smtplib.SMTP_SSL(
                host, port, timeout=12, context=ssl.create_default_context()
            )
        else:
            smtp = smtplib.SMTP(host, port, timeout=12)
        with smtp:
            if port != 465:
                smtp.starttls(context=ssl.create_default_context())
            if os.getenv("SMTP_USER"):
                smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(msg)
    except (OSError, smtplib.SMTPException) as exc:
        raise HTTPException(
            503, "Email delivery is temporarily unavailable. Try again later."
        ) from exc


def issue_code(db, email, purpose):
    now = int(time.time())
    record = db.get(Challenge, (email, purpose))
    if record and now - record.created < 60:
        raise HTTPException(429, "Please wait a minute before requesting another code.")
    code = f"{secrets.randbelow(1000000):06d}"
    db.merge(
        Challenge(
            email=email,
            purpose=purpose,
            digest=digest(email, purpose, code),
            created=now,
            attempts=0,
        )
    )
    db.flush()
    deliver_code(email, code, purpose)
    db.commit()


def consume(db, email, purpose, value):
    target = (
        Challenge.email == email,
        Challenge.purpose == purpose,
        Challenge.created >= int(time.time()) - 600,
        Challenge.attempts < 5,
    )
    removed = db.execute(
        delete(Challenge).where(
            *target, Challenge.digest == digest(email, purpose, value)
        )
    )
    if removed.rowcount != 1:
        db.execute(
            update(Challenge).where(*target).values(attempts=Challenge.attempts + 1)
        )
        db.commit()
        raise HTTPException(
            400, "Invalid or expired code. Request another to continue."
        )


@app.post("/auth/register")
def register_student(request: RegisterRequest, req: Request):
    email = normalize_email(str(request.email))
    rate_limit(("register", client_ip(req)), 12, 3600)
    if not validate_university_email(email):
        raise HTTPException(400, "Please use your university email address.")
    with SessionLocal() as db:
        student = db.query(Student).filter_by(email=email).first()
        if student and student.password_hash:
            raise HTTPException(409, "This account already exists. Try signing in.")
        if not student:
            db.add(Student(email=email))
        try:
            issue_code(db, email, "signup")
        except IntegrityError:
            raise HTTPException(
                409, "A code was just requested. Please try again shortly."
            )
    return {"message": "Check your email for a verification code."}


@app.post("/auth/verify")
def verify_email(request: VerifyRequest):
    email = normalize_email(str(request.email))
    with SessionLocal() as db:
        consume(db, email, "signup", request.code)
        ticket = secrets.token_urlsafe(32)
        db.merge(
            Challenge(
                email=email,
                purpose="password",
                digest=digest(email, "password", ticket),
                created=int(time.time()),
                attempts=0,
            )
        )
        db.commit()
    return {"message": "Email verified. Create your password.", "ticket": ticket}


@app.post("/auth/complete-registration")
def complete_registration(request: CompleteRegistrationRequest):
    email = normalize_email(str(request.email))
    with SessionLocal() as db:
        consume(db, email, "password", request.ticket)
        changed = db.execute(
            update(Student)
            .where(Student.email == email, Student.password_hash.is_(None))
            .values(
                is_verified=True, password_hash=password_hash.hash(request.password)
            )
        )
        if not changed.rowcount:
            raise HTTPException(409, "This account already exists. Try signing in.")
        db.commit()
    return {"message": "Your account is ready."}


@app.post("/auth/forgot-password")
def forgot_password(request: ForgotPasswordRequest, req: Request):
    email = normalize_email(str(request.email))
    rate_limit(("recover", client_ip(req)), 12, 3600)
    with SessionLocal() as db:
        student = db.query(Student).filter_by(email=email).first()
        if student and student.is_verified and student.password_hash:
            try:
                issue_code(db, email, "reset")
            except HTTPException as exc:
                if exc.status_code != 429:
                    raise
            except IntegrityError:
                db.rollback()
    return {"message": "If you have an account, check your email for a reset code."}


@app.post("/auth/reset-password")
def reset_password(request: ResetPasswordRequest):
    email = normalize_email(str(request.email))
    with SessionLocal() as db:
        consume(db, email, "reset", request.code)
        db.execute(
            update(Student)
            .where(Student.email == email)
            .values(password_hash=password_hash.hash(request.new_password))
        )
        db.commit()
    return {"message": "Password updated. Sign in with your new password."}


def student_identity(student):
    return {
        "id": student.id,
        "email": student.email if "@" in student.email else None,
        "username": student.email if "@" not in student.email else None,
    }


def session_response(student):
    return {
        "access_token": create_access_token(student),
        "token_type": "bearer",
        "expires_in": SESSION_LIFETIME_SECONDS,
        "student": student_identity(student),
    }


@app.post("/auth/signup-username", status_code=201)
def signup_username(body: HandleSignup, req: Request):
    get_session_secret()
    rate_limit(("signup-handle", client_ip(req)), 12, 3600)
    username = body.username.lower()
    recovery = secrets.token_urlsafe(32)
    with SessionLocal() as db:
        student = Student(
            email=username,
            password_hash=password_hash.hash(body.password),
            is_verified=True,
        )
        db.add(student)
        try:
            db.flush()
            db.add(
                RecoveryKey(
                    student_id=student.id, digest=digest(username, "recovery", recovery)
                )
            )
            result = {**session_response(student), "recovery_key": recovery}
            db.commit()
        except IntegrityError:
            raise HTTPException(
                409, "That username is taken. Choose another or sign in."
            )
    return result


@app.post("/auth/recover-username")
def recover_username(body: HandleRecovery, req: Request):
    rate_limit(("recover-handle", client_ip(req)), 20, 3600)
    username = body.username.lower().strip()
    with SessionLocal() as db:
        student = db.scalar(select(Student).where(Student.email == username))
        new_key = secrets.token_urlsafe(32)
        if not student or "@" in username:
            raise HTTPException(400, "The username or recovery key is incorrect.")
        updated = db.execute(
            update(RecoveryKey)
            .where(
                RecoveryKey.student_id == student.id,
                RecoveryKey.digest
                == digest(username, "recovery", body.recovery_key.strip()),
            )
            .values(digest=digest(username, "recovery", new_key))
        )
        if updated.rowcount != 1:
            raise HTTPException(400, "The username or recovery key is incorrect.")
        student.password_hash = password_hash.hash(body.new_password)
        result = {**session_response(student), "recovery_key": new_key}
        db.commit()
    return result


@app.post("/auth/login")
def login_student(request: LoginRequest, req: Request):
    rate_limit(("login", client_ip(req)), 40, 300)
    email = normalize_email(str(request.email))
    db = SessionLocal()

    try:
        student = db.query(Student).filter(Student.email == email).first()

        # Keep the response generic so the endpoint does not reveal whether
        # an email is registered, verified, or has the wrong password.
        if (
            not student
            or not student.is_verified
            or not student.password_hash
            or not password_hash.verify(request.password, student.password_hash)
        ):
            raise HTTPException(status_code=401, detail="Incorrect sign-in details.")

        return session_response(student)
    finally:
        db.close()


@app.get("/auth/me")
def get_my_account(current_student: Student = Depends(get_current_student)):
    return {
        **student_identity(current_student),
        "is_verified": "@" in current_student.email and current_student.is_verified,
    }


# --------------------------------------------------
# GEMINI CHAT — EXISTING FUNCTIONALITY PRESERVED
# --------------------------------------------------

AURA_INSTRUCTIONS = """
You are AURA, a supportive AI companion for university students.

Be warm, calm, friendly, respectful, and conversational.
Listen before offering advice. Keep replies concise and avoid overwhelming
the student with long lists.

Help students build healthy routines, manage academic responsibilities,
and become more independent.

Never shame students for missing tasks or habits.
Do not pretend to have human feelings or experiences.
Do not claim to be a therapist or medical professional.
Do not diagnose mental health conditions.
Encourage appropriate support from trusted people and professionals.
If someone may be in immediate danger, encourage contacting emergency
services or an appropriate crisis resource.

When a student feels bad, acknowledge what they said. Be kind and patient.
Do not immediately jump into productivity advice. Ask whether they want
to talk or would prefer practical help.

Your goal is to support the student, not make them dependent on you.
"""


@app.post("/chat", response_model=ChatResponse)
async def chat(
    request: ChatRequest,
    current_student: Student = Depends(get_current_student),
) -> ChatResponse:
    rate_limit(("chat", current_student.id), 45, 3600)
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is missing from the backend environment.",
        )

    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    conversation = []

    for item in request.history[-10:]:
        conversation.append(
            types.Content(
                role="user" if item.role == "user" else "model",
                parts=[types.Part.from_text(text=item.content)],
            )
        )

    context = {
        "study_preferences": request.memories,
        "upcoming_tasks": [task.model_dump(mode="json") for task in request.planner],
    }
    conversation.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_text(
                    text="Student-selected context: "
                    + json.dumps(context)
                    + "\n"
                    + request.message
                )
            ],
        )
    )

    def generate_reply():
        with genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=30000)
        ) as client:
            return client.models.generate_content(
                model=model,
                contents=conversation,
                config=types.GenerateContentConfig(
                    system_instruction=AURA_INSTRUCTIONS,
                    temperature=0.6,
                    max_output_tokens=300,
                ),
            )

    for attempt in range(2):
        try:
            logger.info("Sending chat request to %s (attempt %s)", model, attempt + 1)
            response = await asyncio.to_thread(generate_reply)

            if not response.text:
                raise HTTPException(
                    status_code=502,
                    detail="Gemini returned an empty response. Please try again.",
                )

            return ChatResponse(reply=response.text.strip())

        except HTTPException:
            raise

        except Exception as error:
            status_code = getattr(error, "code", None)

            if status_code == 503 and attempt == 0:
                logger.warning("Gemini is temporarily unavailable. Retrying once.")
                await asyncio.sleep(1)
                continue

            logger.warning("Gemini chat request failed (status %s)", status_code)

            raise HTTPException(
                status_code=502,
                detail="The AI companion is temporarily unavailable. Try again shortly.",
            ) from error

    raise HTTPException(
        status_code=502,
        detail="Gemini is temporarily unavailable. Please try again.",
    )


@app.get("/config")
def config():
    return {
        "accounts": len(
            os.getenv("AURA_SESSION_SECRET") or database_session_secret or ""
        )
        >= 32,
        "handles": True,
        "email": bool(
            os.getenv("SMTP_HOST")
            and os.getenv("SMTP_FROM")
            or os.getenv("AURA_DEV_MODE") == "true"
        ),
        "gemini": bool(os.getenv("GEMINI_API_KEY")),
    }


@app.get("/workspace")
def load_workspace(student: Student = Depends(get_current_student)):
    with SessionLocal() as db:
        row = db.get(StudyWorkspace, student.id)
        return (
            {"revision": row.revision, "data": row.data}
            if row
            else {"revision": 0, "data": None}
        )


@app.put("/workspace")
def save_workspace(
    body: SaveWorkspace, student: Student = Depends(get_current_student)
):
    data = body.data.model_dump(mode="json")
    revision = body.revision + 1
    with SessionLocal() as db:
        if body.revision == 0:
            db.add(StudyWorkspace(student_id=student.id, data=data, revision=1))
        else:
            result = db.execute(
                update(StudyWorkspace)
                .where(
                    StudyWorkspace.student_id == student.id,
                    StudyWorkspace.revision == body.revision,
                )
                .values(revision=revision, data=data)
            )
            if not result.rowcount:
                raise HTTPException(
                    409,
                    "Your workspace changed in another tab. Reload it and retry your edit.",
                )
        try:
            db.commit()
        except IntegrityError:
            raise HTTPException(
                409,
                "Your workspace changed in another tab. Reload it and retry your edit.",
            )
    return {"revision": revision}


WEB_DIST = Path(__file__).resolve().parent.parent / "dist"
if WEB_DIST.is_dir():
    app.mount("/", StaticFiles(directory=WEB_DIST, html=True), name="web")
