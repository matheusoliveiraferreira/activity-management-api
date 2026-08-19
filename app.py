"""Kronos — servidor Flask para gestão operacional."""
from __future__ import annotations

import hashlib
import gzip
import json
import mimetypes
import os
import secrets
import shutil
import sqlite3
import zipfile
import threading
import time
from io import BytesIO
from contextlib import closing
from datetime import datetime, timezone
from functools import wraps
from pathlib import Path
from uuid import uuid4

from flask import Flask, jsonify, request, send_file, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename
from openpyxl import load_workbook

BASE_DIR = Path(__file__).resolve().parent
DIST_DIR = BASE_DIR / "dist"
BRAND_DIR = BASE_DIR / "static"
DATABASE = BASE_DIR / "kronos.db"
UPLOAD_DIR = BASE_DIR / "activity_uploads"
ACTIVITY_IMPORT_DIR = BASE_DIR / "activity_imports"
AUXILIARY_SPREADSHEET_DIR = BASE_DIR / "planilhas_auxiliares"
SECRET_FILE = BASE_DIR / ".kronos_secret"

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")


def secret_key() -> str:
    configured = os.environ.get("KRONOS_SECRET_KEY")
    if configured:
        return configured
    if SECRET_FILE.exists():
        return SECRET_FILE.read_text(encoding="utf-8").strip()
    value = secrets.token_hex(32)
    SECRET_FILE.write_text(value, encoding="utf-8")
    return value


app = Flask(__name__, static_folder=str(DIST_DIR), static_url_path="")
app.secret_key = secret_key()
app.config.update(
    MAX_CONTENT_LENGTH=100 * 1024 * 1024,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SEND_FILE_MAX_AGE_DEFAULT=86400,
)


@app.after_request
def optimize_response(response):
    """Compacta respostas grandes na rede e evita cache de dados autenticados."""
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    elif request.path in ("/", "/public", "/public/", "/admin", "/admin/"):
        response.headers["Cache-Control"] = "no-cache"
    accepts_gzip = "gzip" in request.headers.get("Accept-Encoding", "").lower()
    if (accepts_gzip and response.status_code < 300 and not response.direct_passthrough
            and len(response.get_data()) >= 1024
            and (response.mimetype == "application/json" or request.path.startswith("/assets/"))):
        response.set_data(gzip.compress(response.get_data(), compresslevel=5))
        response.headers["Content-Encoding"] = "gzip"
        response.headers["Vary"] = "Accept-Encoding"
        response.headers["Content-Length"] = len(response.get_data())
    return response


def connect() -> sqlite3.Connection:
    db = sqlite3.connect(DATABASE, timeout=20)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()



def activity_folder_base(name: str) -> str:
    invalid = '<>:"/\\|?*'
    cleaned = "".join("_" if character in invalid or ord(character) < 32 else character for character in name)
    cleaned = cleaned.strip().rstrip(".")[:90] or "atividade"
    reserved = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
    return f"atividade_{cleaned}" if cleaned.upper() in reserved else cleaned


def ensure_activity_inbox(db, activity_id: str, name: str, current: str | None = None) -> str:
    if current:
        folder_name = current
    else:
        base = activity_folder_base(name)
        used = {r[0] for r in db.execute("SELECT inbox_folder FROM activities WHERE inbox_folder IS NOT NULL")}
        folder_name = base
        index = 2
        while folder_name in used:
            folder_name = f"{base}_{index}"
            index += 1
        db.execute("UPDATE activities SET inbox_folder=? WHERE id=?", (folder_name, activity_id))
    folder = ACTIVITY_IMPORT_DIR / folder_name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "_processados").mkdir(exist_ok=True)
    (folder / "_erros").mkdir(exist_ok=True)
    (AUXILIARY_SPREADSHEET_DIR / folder_name).mkdir(parents=True, exist_ok=True)
    return folder_name


def serialize_cell(value):
    if value is None:
        return ""
    if isinstance(value, (str, int, float, bool)):
        return value
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def read_xlsx_cases(path: Path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook.active
        iterator = sheet.iter_rows(values_only=True)
        first = next(iterator, None)
        if not first or not any(value is not None and str(value).strip() for value in first):
            raise ValueError("A primeira linha deve conter os cabeçalhos.")
        columns, counts = [], {}
        for index, value in enumerate(first, 1):
            base = str(value).strip() if value is not None and str(value).strip() else f"Coluna {index}"
            counts[base] = counts.get(base, 0) + 1
            columns.append(base if counts[base] == 1 else f"{base}_{counts[base]}")
        rows = []
        for values in iterator:
            normalized = list(values[:len(columns)]) + [None] * max(0, len(columns) - len(values))
            if not any(value is not None and str(value).strip() for value in normalized):
                continue
            rows.append({columns[i]: serialize_cell(normalized[i]) for i in range(len(columns))})
        if not rows:
            raise ValueError("A planilha não possui linhas de dados.")
        return columns, rows
    finally:
        workbook.close()


def move_import_file(source: Path, destination: Path) -> Path:
    destination.mkdir(parents=True, exist_ok=True)
    target = destination / source.name
    index = 2
    while target.exists():
        target = destination / f"{source.stem}_{index}{source.suffix}"
        index += 1
    return Path(shutil.move(str(source), str(target)))

def init_database() -> None:
    with closing(connect()) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                name TEXT NOT NULL,
                email TEXT NOT NULL DEFAULT '',
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('admin','user')),
                admin_title TEXT,
                public_code TEXT,
                active INTEGER NOT NULL DEFAULT 1,
                last_seen TEXT,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS activities (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'active',
                color TEXT NOT NULL DEFAULT '#5b3df5',
                stages TEXT NOT NULL,
                columns_json TEXT NOT NULL DEFAULT '[]',
                deadline TEXT,
                goal INTEGER NOT NULL DEFAULT 0,
                audience TEXT NOT NULL DEFAULT 'self',
                created_by TEXT REFERENCES users(id),
                inbox_folder TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cases (
                id TEXT PRIMARY KEY,
                activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
                data_json TEXT NOT NULL,
                stage INTEGER NOT NULL DEFAULT 0,
                owner_id TEXT REFERENCES users(id),
                claimed_at TEXT,
                completed_at TEXT,
                delivery_deadline TEXT,
                issue_note TEXT NOT NULL DEFAULT '',
                field_note_number TEXT,
                field_started_at TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_cases_activity ON cases(activity_id);
            CREATE INDEX IF NOT EXISTS idx_cases_owner ON cases(owner_id);
            CREATE TABLE IF NOT EXISTS activity_files (
                id TEXT PRIMARY KEY,
                activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
                original_name TEXT NOT NULL,
                stored_name TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL
            );            CREATE TABLE IF NOT EXISTS activity_folder_imports (
                id TEXT PRIMARY KEY,
                activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
                file_name TEXT NOT NULL,
                file_hash TEXT NOT NULL,
                status TEXT NOT NULL,
                imported_rows INTEGER NOT NULL DEFAULT 0,
                error TEXT,
                created_at TEXT NOT NULL,
                finished_at TEXT,
                UNIQUE(activity_id, file_hash)
            );
            CREATE TABLE IF NOT EXISTS case_corrections (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
                actor_id TEXT NOT NULL,
                column_name TEXT NOT NULL,
                old_value TEXT,
                new_value TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_case_corrections_case ON case_corrections(case_id);
        """)
        user_columns = {r[1] for r in db.execute("PRAGMA table_info(users)")}
        if "admin_title" not in user_columns:
            db.execute("ALTER TABLE users ADD COLUMN admin_title TEXT")
        if "public_code" not in user_columns:
            db.execute("ALTER TABLE users ADD COLUMN public_code TEXT")
        activity_columns = {r[1] for r in db.execute("PRAGMA table_info(activities)")}
        if "created_by" not in activity_columns:
            db.execute("ALTER TABLE activities ADD COLUMN created_by TEXT REFERENCES users(id)")
        if "deadline" not in activity_columns:
            db.execute("ALTER TABLE activities ADD COLUMN deadline TEXT")
        if "goal" not in activity_columns:
            db.execute("ALTER TABLE activities ADD COLUMN goal INTEGER NOT NULL DEFAULT 0")
        if "audience" not in activity_columns:
            db.execute("ALTER TABLE activities ADD COLUMN audience TEXT NOT NULL DEFAULT 'self'")
        if "inbox_folder" not in activity_columns:
            db.execute("ALTER TABLE activities ADD COLUMN inbox_folder TEXT")
        case_columns = {r[1] for r in db.execute("PRAGMA table_info(cases)")}
        if "delivery_deadline" not in case_columns:
            db.execute("ALTER TABLE cases ADD COLUMN delivery_deadline TEXT")
        if "issue_note" not in case_columns:
            db.execute("ALTER TABLE cases ADD COLUMN issue_note TEXT NOT NULL DEFAULT ''")
        if "field_note_number" not in case_columns:
            db.execute("ALTER TABLE cases ADD COLUMN field_note_number TEXT")
        if "field_started_at" not in case_columns:
            db.execute("ALTER TABLE cases ADD COLUMN field_started_at TEXT")
        if "pendency_at" not in case_columns:
            db.execute("ALTER TABLE cases ADD COLUMN pendency_at TEXT")
        for user in db.execute("SELECT id,role FROM users WHERE public_code IS NULL OR public_code=''").fetchall():
            prefix = "ADM" if user["role"] == "admin" else "OP"
            db.execute("UPDATE users SET public_code=? WHERE id=?", (f"{prefix}-{secrets.token_hex(3).upper()}", user["id"]))
        db.execute("UPDATE users SET admin_title='analista' WHERE id='admin-initial' AND admin_title IS NULL")
        db.execute("UPDATE activities SET created_by='admin-initial' WHERE created_by IS NULL")
        exists = db.execute("SELECT id FROM users LIMIT 1").fetchone()
        if not exists:
            initial_password = os.environ.get("KRONOS_ADMIN_PASSWORD")
            if not initial_password:
                raise RuntimeError(
                    "Banco vazio: defina KRONOS_ADMIN_PASSWORD ou execute "
                    "'python seed_demo.py' para carregar os dados demonstrativos."
                )
            db.execute(
                "INSERT INTO users (id,username,name,email,password_hash,role,admin_title,public_code,active,last_seen,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                ("admin-initial", "admin", "Administrador", "",
                 generate_password_hash(initial_password), "admin", "analista", f"ADM-{secrets.token_hex(3).upper()}", 1, None, utcnow()),
            )
        for activity in db.execute("SELECT id,name,inbox_folder FROM activities").fetchall():
            ensure_activity_inbox(db, activity["id"], activity["name"], activity["inbox_folder"])
        db.commit()


def current_user(db: sqlite3.Connection | None = None):
    user_id = session.get("user_id")
    if not user_id:
        return None
    owns = db is None
    db = db or connect()
    try:
        return db.execute("SELECT * FROM users WHERE id=? AND active=1", (user_id,)).fetchone()
    finally:
        if owns:
            db.close()


def public_operator(code, db=None):
    if not code:
        return None
    owns = db is None
    db = db or connect()
    try:
        return db.execute("""SELECT * FROM users WHERE public_code=? AND active=1
            AND role='user'""", (code,)).fetchone()
    finally:
        if owns:
            db.close()


def public_user_json(row):
    return {
        "id": row["public_code"], "name": row["public_code"], "publicCode": row["public_code"],
        "role": "user", "active": bool(row["active"]), "online": False,
    }

def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        if not current_user():
            return jsonify(error="Sessão expirada. Entre novamente."), 401
        return view(*args, **kwargs)
    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify(error="Sessão expirada. Entre novamente."), 401
        if user["role"] != "admin":
            return jsonify(error="Acesso exclusivo para administradores."), 403
        return view(*args, **kwargs)
    return wrapped


def user_json(row, detailed=False):
    data = {
        "id": row["id"], "username": row["username"], "name": row["name"],
        "role": row["role"], "adminTitle": row["admin_title"], "publicCode": row["public_code"], "active": bool(row["active"]),
        "online": bool(row["last_seen"] and (datetime.now(timezone.utc) - datetime.fromisoformat(row["last_seen"])).total_seconds() < 150),
    }
    if detailed:
        data.update(email=row["email"], createdAt=row["created_at"])
    return data


def activity_json(row):
    return {
        "id": row["id"], "name": row["name"], "description": row["description"],
        "status": row["status"], "color": row["color"],
        "stages": json.loads(row["stages"]), "columns": json.loads(row["columns_json"]),
        "deadline": row["deadline"], "goal": row["goal"], "audience": row["audience"],
        "createdBy": row["created_by"], "createdAt": row["created_at"],
        "inboxFolder": f"activity_imports/{row['inbox_folder']}" if row["inbox_folder"] else None,
        "auxiliaryFolder": f"planilhas_auxiliares/{row['inbox_folder']}" if row["inbox_folder"] else None,
    }


def case_json(row):
    return {
        "id": row["id"], "activityId": row["activity_id"],
        "data": json.loads(row["data_json"]), "stage": row["stage"],
        "ownerId": row["owner_id"], "claimedAt": row["claimed_at"],
        "completedAt": row["completed_at"], "pendencyAt": row["pendency_at"],
        "deliveryDeadline": row["delivery_deadline"],
        "issueNote": row["issue_note"], "fieldNoteNumber": row["field_note_number"],
        "fieldStartedAt": row["field_started_at"],
        "createdAt": row["created_at"],
    }


_folder_file_state = {}
_folder_watcher_started = False


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def process_activity_xlsx(activity_id: str, folder: Path, source: Path):
    file_hash = file_sha256(source)
    with closing(connect()) as db:
        previous = db.execute("""SELECT status,imported_rows FROM activity_folder_imports
            WHERE activity_id=? AND file_hash=?""", (activity_id, file_hash)).fetchone()
    if previous:
        destination = folder / ("_processados" if previous["status"] == "imported" else "_erros")
        move_import_file(source, destination)
        return {"file": source.name, "status": previous["status"], "rows": previous["imported_rows"]}
    stamp = utcnow()
    try:
        columns, rows = read_xlsx_cases(source)
        with closing(connect()) as db:
            activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
            if not activity:
                raise ValueError("Atividade não encontrada.")
            current_columns = json.loads(activity["columns_json"])
            merged_columns = current_columns + [column for column in columns if column not in current_columns]
            db.execute("""INSERT INTO activity_folder_imports
                (id,activity_id,file_name,file_hash,status,imported_rows,error,created_at,finished_at)
                VALUES (?,?,?,?,?,?,?,?,?)""", (f"fi-{uuid4().hex[:14]}", activity_id, source.name,
                file_hash, "processing", 0, None, stamp, None))
            db.execute("UPDATE activities SET columns_json=?,updated_at=? WHERE id=?",
                       (json.dumps(merged_columns, ensure_ascii=False), utcnow(), activity_id))
            db.executemany("""INSERT INTO cases
                (id,activity_id,data_json,stage,owner_id,claimed_at,completed_at,delivery_deadline,created_at)
                VALUES (?,?,?,?,?,?,?,?,?)""", [
                (f"c-{uuid4().hex[:14]}", activity_id, json.dumps(row, ensure_ascii=False),
                 0, None, None, None, None, stamp) for row in rows
            ])
            db.execute("""UPDATE activity_folder_imports SET status='imported',imported_rows=?,finished_at=?
                WHERE activity_id=? AND file_hash=?""", (len(rows), utcnow(), activity_id, file_hash))
            db.commit()
        move_import_file(source, folder / "_processados")
        return {"file": source.name, "status": "imported", "rows": len(rows)}
    except Exception as exc:
        error = str(exc)[:1000]
        with closing(connect()) as db:
            db.execute("""INSERT OR IGNORE INTO activity_folder_imports
                (id,activity_id,file_name,file_hash,status,imported_rows,error,created_at,finished_at)
                VALUES (?,?,?,?,?,?,?,?,?)""", (f"fi-{uuid4().hex[:14]}", activity_id, source.name,
                file_hash, "error", 0, error, stamp, utcnow()))
            db.execute("""UPDATE activity_folder_imports SET status='error',error=?,finished_at=?
                WHERE activity_id=? AND file_hash=? AND status!='imported'""",
                (error, utcnow(), activity_id, file_hash))
            db.commit()
        if source.exists():
            move_import_file(source, folder / "_erros")
        return {"file": source.name, "status": "error", "error": error}

def scan_activity_inboxes(force: bool = False):
    results = []
    with closing(connect()) as db:
        activities = db.execute("SELECT id,name,inbox_folder FROM activities WHERE inbox_folder IS NOT NULL").fetchall()
    active_paths = set()
    for activity in activities:
        folder = ACTIVITY_IMPORT_DIR / activity["inbox_folder"]
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "_processados").mkdir(exist_ok=True)
        (folder / "_erros").mkdir(exist_ok=True)
        for source in folder.iterdir():
            if not source.is_file() or source.suffix.lower() != ".xlsx" or source.name.startswith("~$"):
                continue
            key = str(source.resolve())
            active_paths.add(key)
            try:
                stat = source.stat()
                signature = (stat.st_size, stat.st_mtime_ns)
                if not force and _folder_file_state.get(key) != signature:
                    _folder_file_state[key] = signature
                    continue
                results.append(process_activity_xlsx(activity["id"], folder, source))
                _folder_file_state.pop(key, None)
            except Exception as exc:
                results.append({"file": source.name, "status": "error", "error": str(exc)[:1000]})
    for key in list(_folder_file_state):
        if key not in active_paths:
            _folder_file_state.pop(key, None)
    return results


def folder_watcher_loop():
    while True:
        try:
            scan_activity_inboxes()
        except Exception:
            pass
        time.sleep(4)


def start_folder_watcher():
    global _folder_watcher_started
    if _folder_watcher_started:
        return
    _folder_watcher_started = True
    threading.Thread(target=folder_watcher_loop, name="kronos-folder-import", daemon=True).start()

@app.get("/api/health")
def health():
    return jsonify(status="ok", service="kronos")


@app.post("/api/login")
def login():
    body = request.get_json(silent=True) or {}
    with closing(connect()) as db:
        user = db.execute("SELECT * FROM users WHERE username=? AND active=1", (body.get("username", ""),)).fetchone()
        if not user or not check_password_hash(user["password_hash"], body.get("password", "")):
            return jsonify(error="Usuário ou senha inválidos."), 401
        session.clear()
        session["user_id"] = user["id"]
        db.execute("UPDATE users SET last_seen=? WHERE id=?", (utcnow(), user["id"]))
        db.commit()
        return jsonify(user=user_json(user, True))


@app.post("/api/logout")
def logout():
    user_id = session.get("user_id")
    if user_id:
        with closing(connect()) as db:
            db.execute("UPDATE users SET last_seen=NULL WHERE id=?", (user_id,))
            db.commit()
    session.clear()
    return jsonify(ok=True)


@app.put("/api/me/password")
@login_required
def change_own_password():
    body = request.get_json(silent=True) or {}
    current_password = str(body.get("currentPassword") or "")
    new_password = str(body.get("newPassword") or "")
    if len(new_password) < 8:
        return jsonify(error="A nova senha deve ter pelo menos 8 caracteres."), 400
    with closing(connect()) as db:
        me = current_user(db)
        if not check_password_hash(me["password_hash"], current_password):
            return jsonify(error="A senha atual está incorreta."), 400
        if check_password_hash(me["password_hash"], new_password):
            return jsonify(error="A nova senha deve ser diferente da senha atual."), 400
        db.execute("UPDATE users SET password_hash=? WHERE id=?",
                   (generate_password_hash(new_password), me["id"]))
        db.commit()
    return jsonify(ok=True)


def can_view_activity(me, activity, creators):
    """Atividades técnicas são coletivas; atividades próprias seguem a hierarquia administrativa."""
    if activity["audience"] == "technicians":
        return True
    if activity["created_by"] == me["id"]:
        return True
    creator = creators.get(activity["created_by"])
    if not creator:
        return False
    if creator["role"] == "user" and me["role"] == "admin":
        return True
    return (creator["role"] == "admin" and creator["admin_title"] == "analista"
            and me["role"] == "admin" and me["admin_title"] == "coordenador")

@app.get("/api/bootstrap")
@login_required
def bootstrap():
    with closing(connect()) as db:
        me = current_user(db)
        db.execute("UPDATE users SET last_seen=? WHERE id=?", (utcnow(), me["id"]))
        db.commit()
        users = db.execute("SELECT * FROM users ORDER BY active DESC,name" if me["role"] == "admin" else "SELECT * FROM users WHERE active=1 ORDER BY name").fetchall()
        creators = {u["id"]: u for u in users}
        all_activities = db.execute("SELECT * FROM activities ORDER BY created_at DESC").fetchall()
        activities = [a for a in all_activities if can_view_activity(me, a, creators)]
        visible_ids = {a["id"] for a in activities}
        all_cases = db.execute("SELECT * FROM cases ORDER BY created_at DESC").fetchall()
        cases = [c for c in all_cases if c["activity_id"] in visible_ids]
        return jsonify(
            currentUser=user_json(me, True),
            users=[user_json(u, me["role"] == "admin") for u in users],
            activities=[activity_json(a) for a in activities],
            cases=[case_json(c) for c in cases],
        )

@app.get("/api/public/operators")
def public_operators():
    with closing(connect()) as db:
        users = db.execute("""SELECT * FROM users WHERE active=1 AND role='user'
            ORDER BY public_code""").fetchall()
        return jsonify(operators=[public_user_json(u) for u in users])


@app.get("/api/public/bootstrap")
def public_bootstrap():
    with closing(connect()) as db:
        users = db.execute("SELECT * FROM users WHERE active=1 AND role='user' ORDER BY public_code").fetchall()
        code_by_id = {u["id"]: u["public_code"] for u in users}
        activities = db.execute("""SELECT * FROM activities WHERE audience='technicians'
            ORDER BY created_at DESC""").fetchall()
        visible_ids = {a["id"] for a in activities}
        public_activities = []
        for activity in activities:
            item = activity_json(activity)
            item["createdBy"] = None
            item["inboxFolder"] = None
            item["auxiliaryFolder"] = None
            public_activities.append(item)
        public_cases = []
        for case in db.execute("SELECT * FROM cases ORDER BY created_at DESC").fetchall():
            if case["activity_id"] not in visible_ids:
                continue
            item = case_json(case)
            item["ownerId"] = code_by_id.get(case["owner_id"])
            public_cases.append(item)
        return jsonify(
            publicMode=True,
            readOnly=True,
            currentUser={"id": "VISITANTE", "name": "VISITANTE", "publicCode": "VISITANTE",
                         "role": "viewer", "active": True, "online": False},
            users=[public_user_json(u) for u in users],
            activities=public_activities,
            cases=public_cases,
        )

@app.post("/api/users")
@admin_required
def create_user():
    body = request.get_json(silent=True) or {}
    if not all(body.get(k, "").strip() for k in ("username", "name", "password")):
        return jsonify(error="Nome, usuário e senha são obrigatórios."), 400
    role = body.get("role", "user")
    admin_title = body.get("adminTitle") if role == "admin" else None
    if role == "admin" and admin_title not in ("analista", "coordenador"):
        return jsonify(error="Informe o cargo do administrador."), 400
    user_id = f"u-{uuid4().hex[:12]}"
    try:
        with closing(connect()) as db:
            db.execute("""INSERT INTO users
                (id,username,name,email,password_hash,role,admin_title,public_code,active,last_seen,created_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)""", (
                user_id, body["username"].strip(), body["name"].strip(), body.get("email", "").strip(),
                generate_password_hash(body["password"]), role, admin_title,
                f"OP-{secrets.token_hex(3).upper()}", 1, None, utcnow()))
            db.commit()
    except sqlite3.IntegrityError:
        return jsonify(error="Este nome de usuário já está em uso."), 409
    return jsonify(id=user_id), 201


@app.put("/api/users/<user_id>")
@admin_required
def update_user(user_id):
    body = request.get_json(silent=True) or {}
    with closing(connect()) as db:
        user = db.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not user:
            return jsonify(error="Usuário não encontrado."), 404
        role = body.get("role", user["role"])
        admin_title = body.get("adminTitle", user["admin_title"]) if role == "admin" else None
        if role == "admin" and admin_title not in ("analista", "coordenador"):
            return jsonify(error="Informe o cargo do administrador."), 400
        password_hash = generate_password_hash(body["password"]) if body.get("password") else user["password_hash"]
        try:
            db.execute("""UPDATE users SET username=?,name=?,email=?,role=?,admin_title=?,password_hash=?
                WHERE id=?""", (body.get("username", user["username"]).strip(),
                body.get("name", user["name"]).strip(), body.get("email", user["email"]).strip(),
                role, admin_title, password_hash, user_id))
            db.commit()
        except sqlite3.IntegrityError:
            return jsonify(error="Este nome de usuário já está em uso."), 409
    return jsonify(ok=True)

@app.patch("/api/users/<user_id>/status")
@admin_required
def change_user_status(user_id):
    body = request.get_json(silent=True) or {}
    me = current_user()
    active = bool(body.get("active"))
    if user_id == me["id"] and not active:
        return jsonify(error="Você não pode desativar o próprio usuário."), 400
    with closing(connect()) as db:
        user = db.execute("SELECT id FROM users WHERE id=?", (user_id,)).fetchone()
        if not user:
            return jsonify(error="Usuário não encontrado."), 404
        db.execute("UPDATE users SET active=?,last_seen=NULL WHERE id=?", (1 if active else 0, user_id))
        db.commit()
    return jsonify(ok=True)


@app.delete("/api/users/<user_id>")
@admin_required
def delete_user(user_id):
    me = current_user()
    if user_id == me["id"]:
        return jsonify(error="Você não pode excluir o próprio usuário."), 400
    with closing(connect()) as db:
        user = db.execute("SELECT id FROM users WHERE id=?", (user_id,)).fetchone()
        if not user:
            return jsonify(error="Usuário não encontrado."), 404
        cases_count = db.execute("SELECT COUNT(*) FROM cases WHERE owner_id=?", (user_id,)).fetchone()[0]
        activities_count = db.execute("SELECT COUNT(*) FROM activities WHERE created_by=?", (user_id,)).fetchone()[0]
        if cases_count or activities_count:
            return jsonify(error="Este usuário possui histórico. Desative-o para preservar a rastreabilidade."), 409
        db.execute("DELETE FROM users WHERE id=?", (user_id,))
        db.commit()
    return jsonify(ok=True)

@app.get("/api/activities/<activity_id>/folder-imports")
@admin_required
def activity_folder_imports(activity_id):
    with closing(connect()) as db:
        activity = db.execute("SELECT id,inbox_folder FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity:
            return jsonify(error="Atividade não encontrada."), 404
        rows = db.execute("""SELECT file_name,status,imported_rows,error,created_at,finished_at
            FROM activity_folder_imports WHERE activity_id=? ORDER BY created_at DESC LIMIT 20""",
            (activity_id,)).fetchall()
        return jsonify(
            folder=f"activity_imports/{activity['inbox_folder']}",
            imports=[{"file": row["file_name"], "status": row["status"],
                "importedRows": row["imported_rows"], "error": row["error"],
                "createdAt": row["created_at"], "finishedAt": row["finished_at"]} for row in rows],
        )

@app.post("/api/activities")
@admin_required
def create_activity():
    body = request.get_json(silent=True) or {}
    me = current_user()
    stages = body.get("stages") or []
    if not body.get("name", "").strip() or len(stages) < 2:
        return jsonify(error="Informe o nome e ao menos duas etapas."), 400
    activity_id = f"a-{uuid4().hex[:12]}"
    stamp = utcnow()
    with closing(connect()) as db:
        db.execute("""INSERT INTO activities
            (id,name,description,status,color,stages,columns_json,deadline,goal,audience,created_by,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""", (
            activity_id, body["name"].strip(), body.get("description", "").strip(), "active",
            body.get("color", "#5b3df5"), json.dumps(stages, ensure_ascii=False), "[]",
            body.get("deadline") or None, max(0, int(body.get("goal") or 0)),
            body.get("audience") if body.get("audience") in ("technicians", "self") else "self",
            me["id"], stamp, stamp))
        inbox = ensure_activity_inbox(db, activity_id, body["name"])
        db.commit()
    return jsonify(id=activity_id, inboxFolder=f"activity_imports/{inbox}"), 201


@app.put("/api/activities/<activity_id>")
@admin_required
def update_activity(activity_id):
    body = request.get_json(silent=True) or {}
    me = current_user()
    stages = body.get("stages") or []
    if not body.get("name", "").strip() or len(stages) < 2:
        return jsonify(error="Informe o nome e ao menos duas etapas."), 400
    with closing(connect()) as db:
        activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity:
            return jsonify(error="Atividade não encontrada."), 404
        if activity["created_by"] != me["id"] and me["role"] != "admin":
            return jsonify(error="Somente o criador ou um administrador pode editar esta atividade."), 403
        db.execute("""UPDATE activities SET name=?,description=?,color=?,stages=?,deadline=?,goal=?,audience=?,updated_at=?
            WHERE id=?""", (body["name"].strip(), body.get("description", "").strip(),
            body.get("color", activity["color"]), json.dumps(stages, ensure_ascii=False),
            body.get("deadline") or None, max(0, int(body.get("goal") or 0)),
            body.get("audience") if body.get("audience") in ("technicians", "self") else activity["audience"],
            utcnow(), activity_id))
        db.commit()
    return jsonify(ok=True)

@app.delete("/api/activities/<activity_id>")
@admin_required
def delete_activity(activity_id):
    with closing(connect()) as db:
        activity = db.execute("SELECT id,name FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity:
            return jsonify(error="Atividade não encontrada."), 404
        cases_count = db.execute("SELECT COUNT(*) FROM cases WHERE activity_id=?", (activity_id,)).fetchone()[0]
        db.execute("DELETE FROM activities WHERE id=?", (activity_id,))
        db.commit()
    folder = UPLOAD_DIR / activity_id
    if folder.is_dir() and folder.parent.resolve() == UPLOAD_DIR.resolve():
        shutil.rmtree(folder)
    return jsonify(ok=True, deletedCases=cases_count)

@app.post("/api/activities/<activity_id>/import")
@admin_required
def import_cases(activity_id):
    body = request.get_json(silent=True) or {}
    me = current_user()
    columns, rows = body.get("columns", []), body.get("rows", [])
    if not columns or not rows:
        return jsonify(error="A planilha não possui dados válidos."), 400
    with closing(connect()) as db:
        activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity:
            return jsonify(error="Atividade não encontrada."), 404
        if activity["created_by"] != me["id"] and me["role"] != "admin":
            return jsonify(error="Somente o criador ou um administrador pode importar casos."), 403
        db.execute("UPDATE activities SET columns_json=?,updated_at=? WHERE id=?",
                   (json.dumps(columns, ensure_ascii=False), utcnow(), activity_id))
        stamp = utcnow()
        db.executemany("""INSERT INTO cases
            (id,activity_id,data_json,stage,owner_id,claimed_at,completed_at,delivery_deadline,created_at)
            VALUES (?,?,?,?,?,?,?,?,?)""", [
            (f"c-{uuid4().hex[:14]}", activity_id, json.dumps(row, ensure_ascii=False),
             0, None, None, None, body.get("defaultDeadline") or None, stamp) for row in rows
        ])
        db.commit()
    return jsonify(imported=len(rows)), 201

@app.put("/api/cases/<case_id>/deadline")
@admin_required
def update_case_deadline(case_id):
    body = request.get_json(silent=True) or {}
    me = current_user()
    with closing(connect()) as db:
        case = db.execute("""SELECT c.owner_id,a.created_by FROM cases c
            JOIN activities a ON a.id=c.activity_id WHERE c.id=?""", (case_id,)).fetchone()
        if not case:
            return jsonify(error="Caso não encontrado."), 404
        if me["role"] != "admin" and case["created_by"] != me["id"] and case["owner_id"] != me["id"]:
            return jsonify(error="Você não pode alterar o prazo deste caso."), 403
        db.execute("UPDATE cases SET delivery_deadline=? WHERE id=?", (body.get("deadline") or None, case_id))
        db.commit()
    return jsonify(ok=True)

def requested_case_ids(body):
    values = body.get("ids") if isinstance(body, dict) else None
    if not isinstance(values, list):
        return []
    return list(dict.fromkeys(str(value) for value in values if value))


@app.post("/api/cases/bulk-claim")
@login_required
def bulk_claim_cases():
    body = request.get_json(silent=True) or {}
    case_ids = requested_case_ids(body)
    if not case_ids:
        return jsonify(error="Selecione ao menos um caso."), 400
    me = current_user()
    claimed = 0
    skipped = 0
    with closing(connect()) as db:
        for case_id in case_ids:
            case = db.execute("""SELECT c.owner_id,c.completed_at,c.pendency_at,a.audience,a.created_by,a.stages
                FROM cases c JOIN activities a ON a.id=c.activity_id WHERE c.id=?""", (case_id,)).fetchone()
            if not case or case["owner_id"] or case["completed_at"] or case["pendency_at"]:
                skipped += 1
                continue
            allowed = ((case["audience"] == "technicians" and me["role"] == "user") or
                       (case["audience"] == "self" and case["created_by"] == me["id"]))
            if not allowed:
                skipped += 1
                continue
            stages = json.loads(case["stages"])
            initial_stage = min(1, max(0, len(stages) - 2))
            changed = db.execute("""UPDATE cases SET owner_id=?,claimed_at=?,stage=?
                WHERE id=? AND owner_id IS NULL AND completed_at IS NULL AND pendency_at IS NULL""",
                (me["id"], utcnow(), initial_stage, case_id)).rowcount
            claimed += changed
            skipped += 0 if changed else 1
        db.commit()
    return jsonify(ok=True, claimed=claimed, skipped=skipped)


@app.put("/api/cases/bulk-correction")
@login_required
def bulk_correct_cases():
    body = request.get_json(silent=True) or {}
    case_ids = requested_case_ids(body)
    column = str(body.get("column") or "").strip()
    new_value = str(body.get("value") if body.get("value") is not None else "")[:4000]
    if not case_ids or not column:
        return jsonify(error="Selecione os casos e a coluna que será corrigida."), 400
    me = current_user()
    corrected = 0
    skipped = 0
    with closing(connect()) as db:
        creators = {row["id"]: row for row in db.execute("SELECT * FROM users").fetchall()}
        for case_id in case_ids:
            case = db.execute("""SELECT c.*,a.name,a.description,a.status,a.color,a.stages,a.columns_json,
                a.deadline,a.goal,a.audience,a.created_by,a.inbox_folder,a.created_at,a.updated_at
                FROM cases c JOIN activities a ON a.id=c.activity_id WHERE c.id=?""", (case_id,)).fetchone()
            if not case or column not in json.loads(case["columns_json"]):
                skipped += 1
                continue
            if not can_view_activity(me, case, creators) or (me["role"] != "admin" and case["owner_id"] != me["id"]):
                skipped += 1
                continue
            data = json.loads(case["data_json"])
            old_value = data.get(column, "")
            if str(old_value) == new_value:
                skipped += 1
                continue
            data[column] = new_value
            db.execute("UPDATE cases SET data_json=? WHERE id=?",
                       (json.dumps(data, ensure_ascii=False), case_id))
            db.execute("""INSERT INTO case_corrections
                (id,case_id,actor_id,column_name,old_value,new_value,created_at)
                VALUES (?,?,?,?,?,?,?)""", (f"cc-{uuid4().hex[:14]}", case_id, me["id"], column,
                json.dumps(old_value, ensure_ascii=False), new_value, utcnow()))
            corrected += 1
        db.commit()
    return jsonify(ok=True, corrected=corrected, skipped=skipped)

def mutate_case(case_id, action, actor=None):
    me = actor or current_user()
    with closing(connect()) as db:
        case = db.execute("""SELECT c.*,a.stages,a.created_by,a.audience,u.role AS creator_role,
            u.admin_title AS creator_title FROM cases c JOIN activities a ON a.id=c.activity_id
            JOIN users u ON u.id=a.created_by WHERE c.id=?""", (case_id,)).fetchone()
        if not case:
            return jsonify(error="Caso não encontrado."), 404
        visible = (case["audience"] == "technicians" or case["created_by"] == me["id"] or
                   (case["creator_role"] == "user" and me["role"] == "admin") or
                   (case["creator_role"] == "admin" and case["creator_title"] == "analista" and
                    me["role"] == "admin" and me["admin_title"] == "coordenador"))
        if not visible:
            return jsonify(error="Este caso não está disponível para o seu perfil."), 403
        if action == "claim":
            if case["pendency_at"]:
                return jsonify(error="Retire o caso da pendência antes de assumi-lo."), 409
            if case["audience"] == "technicians" and me["role"] != "user":
                return jsonify(error="Este caso é destinado à equipe técnica."), 403
            if case["audience"] == "self" and case["created_by"] != me["id"]:
                return jsonify(error="Esta atividade pertence ao administrador responsável."), 403
            if case["owner_id"]:
                return jsonify(error="Este caso já foi assumido."), 409
            db.execute("UPDATE cases SET owner_id=?,claimed_at=?,stage=1 WHERE id=?", (me["id"], utcnow(), case_id))
        else:
            if case["owner_id"] != me["id"] and me["role"] != "admin":
                return jsonify(error="O caso pertence a outro usuário."), 403
            stages = json.loads(case["stages"])
            if action == "advance":
                db.execute("UPDATE cases SET stage=MIN(stage+1,?) WHERE id=?", (max(0, len(stages)-2), case_id))
            elif action == "complete":
                db.execute("UPDATE cases SET stage=?,completed_at=?,pendency_at=NULL WHERE id=?", (len(stages)-1, utcnow(), case_id))
            elif action == "pendency":
                if case["completed_at"]:
                    return jsonify(error="Um caso concluído não pode ser colocado em pendência."), 409
                db.execute("UPDATE cases SET pendency_at=? WHERE id=?", (utcnow(), case_id))
            elif action == "resolve-pendency":
                db.execute("UPDATE cases SET pendency_at=NULL WHERE id=?", (case_id,))
        db.commit()
    return jsonify(ok=True)


@app.post("/api/cases/<case_id>/claim")
@login_required
def claim_case(case_id): return mutate_case(case_id, "claim")

@app.post("/api/cases/<case_id>/advance")
@login_required
def advance_case(case_id): return mutate_case(case_id, "advance")

@app.post("/api/cases/<case_id>/complete")
@login_required
def complete_case(case_id): return mutate_case(case_id, "complete")

@app.post("/api/cases/<case_id>/pendency")
@login_required
def set_case_pendency(case_id): return mutate_case(case_id, "pendency")

@app.post("/api/cases/<case_id>/resolve-pendency")
@login_required
def resolve_case_pendency(case_id): return mutate_case(case_id, "resolve-pendency")


ALLOWED_ACTIVITY_FILE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tif", ".tiff", ".pdf", ".html", ".htm"}
AUXILIARY_SPREADSHEET_EXTENSIONS = {".xlsx", ".xlsm"}


def auxiliary_folder(activity):
    folder = AUXILIARY_SPREADSHEET_DIR / activity["inbox_folder"]
    folder.mkdir(parents=True, exist_ok=True)
    return folder


def auxiliary_access(activity_id, actor, public=False):
    db = connect()
    activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
    if (not activity or not activity["inbox_folder"]
            or (public and activity["audience"] != "technicians")
            or not activity_visible_to(actor, activity, db)):
        db.close()
        return None, None
    return db, activity


def requested_auxiliary_file(activity, file_name):
    # Somente nomes da raiz da pasta são aceitos; impede travessia de diretórios.
    clean_name = Path(str(file_name or "").replace("\\", "/")).name
    path = auxiliary_folder(activity) / clean_name
    if (not clean_name or path.suffix.lower() not in AUXILIARY_SPREADSHEET_EXTENSIONS
            or not path.is_file() or path.name.startswith("~$")):
        return None
    return path


def list_auxiliary_spreadsheets_response(activity_id, actor, public=False):
    db, activity = auxiliary_access(activity_id, actor, public)
    if not activity:
        return jsonify(error="Atividade não disponível."), 404
    try:
        files = []
        for path in sorted(auxiliary_folder(activity).iterdir(), key=lambda item: item.name.lower()):
            if path.is_file() and path.suffix.lower() in AUXILIARY_SPREADSHEET_EXTENSIONS and not path.name.startswith("~$"):
                stat = path.stat()
                files.append({"name": path.name, "size": stat.st_size,
                              "updatedAt": datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat()})
        return jsonify(files=files)
    finally:
        db.close()


def preview_auxiliary_spreadsheet_response(activity_id, actor, public=False):
    db, activity = auxiliary_access(activity_id, actor, public)
    if not activity:
        return jsonify(error="Atividade não disponível."), 404
    try:
        path = requested_auxiliary_file(activity, request.args.get("file"))
        if not path:
            return jsonify(error="Planilha auxiliar não encontrada."), 404
        workbook = load_workbook(path, read_only=True, data_only=True)
        try:
            requested_sheet = request.args.get("sheet")
            sheet = workbook[requested_sheet] if requested_sheet in workbook.sheetnames else workbook.active
            rows = []
            truncated_columns = False
            for index, values in enumerate(sheet.iter_rows(values_only=True)):
                if index >= 100:
                    break
                if len(values) > 30:
                    truncated_columns = True
                rows.append([serialize_cell(value) for value in values[:30]])
            return jsonify(file=path.name, sheet=sheet.title, sheets=workbook.sheetnames,
                           rows=rows, truncatedRows=sheet.max_row > 100,
                           truncatedColumns=truncated_columns or sheet.max_column > 30)
        finally:
            workbook.close()
    finally:
        db.close()


def download_auxiliary_spreadsheet_response(activity_id, actor, public=False):
    db, activity = auxiliary_access(activity_id, actor, public)
    if not activity:
        return jsonify(error="Atividade não disponível."), 404
    try:
        path = requested_auxiliary_file(activity, request.args.get("file"))
        if not path:
            return jsonify(error="Planilha auxiliar não encontrada."), 404
        return send_file(path, as_attachment=True, download_name=path.name)
    finally:
        db.close()


@app.get("/api/activities/<activity_id>/auxiliary-spreadsheets")
@login_required
def list_auxiliary_spreadsheets(activity_id):
    return list_auxiliary_spreadsheets_response(activity_id, current_user())


@app.get("/api/activities/<activity_id>/auxiliary-spreadsheets/preview")
@login_required
def preview_auxiliary_spreadsheet(activity_id):
    return preview_auxiliary_spreadsheet_response(activity_id, current_user())


@app.get("/api/activities/<activity_id>/auxiliary-spreadsheets/download")
@login_required
def download_auxiliary_spreadsheet(activity_id):
    return download_auxiliary_spreadsheet_response(activity_id, current_user())


def public_spreadsheet_actor():
    return public_operator(request.args.get("code") or request.headers.get("X-Operator-Code"))


@app.get("/api/public/activities/<activity_id>/auxiliary-spreadsheets")
def public_list_auxiliary_spreadsheets(activity_id):
    actor = public_spreadsheet_actor()
    if not actor:
        return jsonify(error="Código de operador inválido."), 401
    return list_auxiliary_spreadsheets_response(activity_id, actor, True)


@app.get("/api/public/activities/<activity_id>/auxiliary-spreadsheets/preview")
def public_preview_auxiliary_spreadsheet(activity_id):
    actor = public_spreadsheet_actor()
    if not actor:
        return jsonify(error="Código de operador inválido."), 401
    return preview_auxiliary_spreadsheet_response(activity_id, actor, True)


@app.get("/api/public/activities/<activity_id>/auxiliary-spreadsheets/download")
def public_download_auxiliary_spreadsheet(activity_id):
    actor = public_spreadsheet_actor()
    if not actor:
        return jsonify(error="Código de operador inválido."), 401
    return download_auxiliary_spreadsheet_response(activity_id, actor, True)


def activity_files_json(db, activity_id):
    rows = db.execute("""SELECT id,original_name,mime_type,size_bytes,created_at
        FROM activity_files WHERE activity_id=? ORDER BY original_name""", (activity_id,)).fetchall()
    return [{"id": r["id"], "name": r["original_name"], "mimeType": r["mime_type"],
             "size": r["size_bytes"], "createdAt": r["created_at"]} for r in rows]


def activity_visible_to(actor, activity, db):
    creators = {u["id"]: u for u in db.execute("SELECT * FROM users").fetchall()}
    return can_view_activity(actor, activity, creators)


def files_response(activity_id, actor, public=False):
    with closing(connect()) as db:
        activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity or (public and activity["audience"] != "technicians") or not activity_visible_to(actor, activity, db):
            return jsonify(error="Atividade não disponível."), 404
        return jsonify(files=activity_files_json(db, activity_id))


@app.get("/api/activities/<activity_id>/files")
@login_required
def list_activity_files(activity_id):
    return files_response(activity_id, current_user())


@app.get("/api/public/activities/<activity_id>/files")
def public_list_activity_files(activity_id):
    actor = public_operator(request.args.get("code") or request.headers.get("X-Operator-Code"))
    if not actor:
        return jsonify(error="Código de operador inválido."), 401
    return files_response(activity_id, actor, True)


@app.post("/api/activities/<activity_id>/files")
@admin_required
def upload_activity_files(activity_id):
    files = request.files.getlist("files")
    paths = request.form.getlist("paths")
    with closing(connect()) as db:
        if not db.execute("SELECT id FROM activities WHERE id=?", (activity_id,)).fetchone():
            return jsonify(error="Atividade não encontrada."), 404
        folder = UPLOAD_DIR / activity_id
        folder.mkdir(parents=True, exist_ok=True)
        added = 0
        for index, incoming in enumerate(files):
            suffix = Path(incoming.filename or "").suffix.lower()
            if not incoming or suffix not in ALLOWED_ACTIVITY_FILE_EXTENSIONS:
                continue
            file_id = f"f-{uuid4().hex[:16]}"
            stored = f"{file_id}{suffix}"
            incoming.save(folder / stored)
            original = (paths[index] if index < len(paths) and paths[index] else incoming.filename)[:500]
            db.execute("""INSERT INTO activity_files
                (id,activity_id,original_name,stored_name,mime_type,size_bytes,created_at)
                VALUES (?,?,?,?,?,?,?)""", (file_id, activity_id, original, stored,
                incoming.mimetype or "application/octet-stream", (folder / stored).stat().st_size, utcnow()))
            added += 1
        db.commit()
    return jsonify(uploaded=added), 201


def download_files_response(activity_id, actor, public=False):
    ids = [x for x in request.args.get("ids", "").split(",") if x]
    with closing(connect()) as db:
        activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity or (public and activity["audience"] != "technicians") or not activity_visible_to(actor, activity, db):
            return jsonify(error="Atividade não disponível."), 404
        query = "SELECT * FROM activity_files WHERE activity_id=?"
        params = [activity_id]
        if ids:
            query += f" AND id IN ({','.join('?' for _ in ids)})"
            params.extend(ids)
        files = db.execute(query, params).fetchall()
        if not files:
            return jsonify(error="Selecione ao menos um arquivo."), 400
        buffer = BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for row in files:
                path = UPLOAD_DIR / activity_id / row["stored_name"]
                if path.is_file():
                    archive.write(path, arcname=row["original_name"])
        buffer.seek(0)
        safe_name = secure_filename(activity["name"]) or "atividade"
        return send_file(buffer, mimetype="application/zip", as_attachment=True,
                         download_name=f"{safe_name}_arquivos.zip")


@app.get("/api/activities/<activity_id>/files/download")
@login_required
def download_activity_files(activity_id):
    return download_files_response(activity_id, current_user())


def download_single_file_response(activity_id, file_id, actor):
    with closing(connect()) as db:
        activity = db.execute("SELECT * FROM activities WHERE id=?", (activity_id,)).fetchone()
        if not activity or not activity_visible_to(actor, activity, db):
            return jsonify(error="Atividade não disponível."), 404
        item = db.execute("""SELECT * FROM activity_files
            WHERE id=? AND activity_id=?""", (file_id, activity_id)).fetchone()
        if not item:
            return jsonify(error="Arquivo não encontrado."), 404
        path = UPLOAD_DIR / activity_id / item["stored_name"]
        if not path.is_file():
            return jsonify(error="Arquivo indisponível no servidor."), 404
        original_name = Path(item["original_name"].replace("\\", "/")).name
        return send_file(path, mimetype=item["mime_type"], as_attachment=True,
                         download_name=original_name)


@app.get("/api/activities/<activity_id>/files/<file_id>/download")
@login_required
def download_single_activity_file(activity_id, file_id):
    return download_single_file_response(activity_id, file_id, current_user())

@app.get("/api/public/activities/<activity_id>/files/download")
def public_download_activity_files(activity_id):
    actor = public_operator(request.args.get("code") or request.headers.get("X-Operator-Code"))
    if not actor:
        return jsonify(error="Código de operador inválido."), 401
    return download_files_response(activity_id, actor, True)

def annotation_update(case_id, actor, body):
    with closing(connect()) as db:
        case = db.execute("""SELECT c.*,a.audience,a.created_by FROM cases c
            JOIN activities a ON a.id=c.activity_id WHERE c.id=?""", (case_id,)).fetchone()
        if not case:
            return jsonify(error="Caso não encontrado."), 404
        allowed = (actor["role"] == "admin" or case["created_by"] == actor["id"] or
                   (case["audience"] == "technicians" and actor["role"] == "user"))
        if not allowed:
            return jsonify(error="Você não pode registrar informações neste caso."), 403
        issue_note = str(body.get("issueNote") or "").strip()[:4000]
        number = str(body.get("fieldNoteNumber") or "").strip()[:120] or None
        if not number:
            started = None
        elif number != case["field_note_number"] or not case["field_started_at"]:
            started = utcnow()
        else:
            started = case["field_started_at"]
        db.execute("""UPDATE cases SET issue_note=?,field_note_number=?,field_started_at=?
            WHERE id=?""", (issue_note, number, started, case_id))
        db.commit()
    return jsonify(ok=True, fieldStartedAt=started)


@app.put("/api/cases/<case_id>/annotation")
@login_required
def update_case_annotation(case_id):
    return annotation_update(case_id, current_user(), request.get_json(silent=True) or {})


@app.post("/api/public/cases/<case_id>/<action>")
def public_case_action(case_id, action):
    return jsonify(error="O acesso público é somente para consulta."), 403


@app.put("/api/public/cases/<case_id>/annotation")
def public_case_annotation(case_id):
    return jsonify(error="O acesso público é somente para consulta."), 403

@app.get("/brand/logo.png")
def logo():
    return send_from_directory(BRAND_DIR, "logo.png", mimetype="image/png", max_age=3600)


@app.get("/")
@app.get("/public")
@app.get("/public/")
@app.get("/admin")
@app.get("/admin/")
def index():
    if not (DIST_DIR / "index.html").exists():
        return "Interface não compilada. Execute npm run build.", 503
    return send_from_directory(DIST_DIR, "index.html")


@app.get("/<path:path>")
def static_or_spa(path: str):
    target = DIST_DIR / path
    if target.is_file():
        return send_from_directory(DIST_DIR, path)
    return send_from_directory(DIST_DIR, "index.html")


if __name__ == "__main__":
    init_database()
    start_folder_watcher()
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5001")), debug=False, threaded=True)
