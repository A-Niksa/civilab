"""CiviLab's WSGI application and SQLite-backed course portal."""

import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import sys
import tempfile
import time
import zipfile
from contextlib import contextmanager
from datetime import datetime
from email import policy
from email.parser import BytesParser
from http import HTTPStatus
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / 'static'
DATABASE = Path(os.environ.get('CIVILAB_DB', ROOT / 'data' / 'civilab.sqlite3'))
ORIGIN = os.environ.get('CIVILAB_ORIGIN', 'http://127.0.0.1:8000')
SESSION = 'civilab_session' if ORIGIN.startswith('http:') else '__Host-civilab_session'
COOKIE = '; Path=/; HttpOnly; SameSite=Lax' + ('; Secure' if ORIGIN.startswith('https:') else '')
MAX_FILE = 20 * 1024 * 1024
SESSION_SECONDS = 12 * 60 * 60
TEHRAN = ZoneInfo('Asia/Tehran')
DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
MANAGERS = ('professor', 'site_admin')
REVIEWERS = (*MANAGERS, 'ta')
ROLES = ('student', 'professor', 'ta', 'site_admin')
STUDENT = re.compile(r'[0-9]{5,15}')
USERNAME = re.compile(r'[a-z0-9][a-z0-9._-]{2,39}')

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('student','professor','ta','site_admin')),
  password TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS attempts (
  ip TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contents BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS homework (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
  deadline INTEGER NOT NULL, file_id INTEGER REFERENCES files(id)
);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
  created_at INTEGER NOT NULL, file_id INTEGER NOT NULL REFERENCES files(id)
);
CREATE TABLE IF NOT EXISTS submissions (
  homework_id INTEGER NOT NULL REFERENCES homework(id),
  student_id INTEGER NOT NULL REFERENCES users(id),
  file_id INTEGER NOT NULL REFERENCES files(id), submitted_at INTEGER NOT NULL,
  PRIMARY KEY(homework_id, student_id)
);
"""


@contextmanager
def database():
    connection = sqlite3.connect(DATABASE, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute('PRAGMA foreign_keys = ON')
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize():
    DATABASE.parent.mkdir(parents=True, exist_ok=True)
    with database() as db:
        db.execute('PRAGMA journal_mode = WAL')
        db.executescript(SCHEMA)


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1
    ).hex()
    return f'{salt}:{digest}'


DUMMY = password_hash('unused-password')


def verifies(password, stored):
    return hmac.compare_digest(stored, password_hash(password, stored.partition(':')[0]))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


class Error(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message


class Download:
    def __init__(self, source, name, size, kind):
        self.source, self.size, self.kind = source, size, kind
        self.disposition = "attachment; filename*=UTF-8''" + quote(name, safe='')


def file_chunks(source):
    try:
        while chunk := source.read(64 * 1024):
            yield chunk
    finally:
        source.close()


def current_user(env, db, now):
    cookie = SimpleCookie()
    cookie.load(env.get('HTTP_COOKIE', ''))
    value = cookie.get(SESSION)
    if not value:
        return None, None
    token = token_hash(value.value)
    user = db.execute(
        'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id '
        'WHERE s.token=? AND s.expires>?', (token, now)
    ).fetchone()
    return user, token


def profile(user):
    return {key: user[key] for key in ('username', 'name', 'role', 'must_change')} if user else None


def require_role(user, roles):
    if user['role'] not in roles:
        raise Error(403, 'به این بخش دسترسی ندارید.')


def require_text(fields, key, limit, required=True):
    value = fields.get(key, '')
    value = value.strip() if isinstance(value, str) else ''
    if len(value) > limit or (required and not value) or '\x00' in value:
        raise Error(400, 'لطفاً اطلاعات فرم را بررسی کنید.')
    return value


def new_password(data):
    password = data.get('password')
    if not isinstance(password, str) or not 12 <= len(password) <= 128:
        raise Error(400, 'گذرواژه باید بین ۱۲ تا ۱۲۸ نویسه باشد.')
    return password


def body(env):
    try:
        size = int(env.get('CONTENT_LENGTH') or 0)
    except ValueError:
        raise Error(400, 'درخواست معتبر نیست.')
    if not 0 < size <= MAX_FILE + 65536:
        raise Error(413, 'حداکثر حجم مجاز هر فایل ۲۰ مگابایت است.')
    content_type = env.get('CONTENT_TYPE', '')
    if content_type.split(';')[0] == 'application/json' and size <= 16384:
        try:
            data = json.loads(env['wsgi.input'].read(size))
        except (ValueError, UnicodeError):
            data = None
        if isinstance(data, dict):
            return data
    elif content_type.startswith('multipart/form-data;') and '\n' not in content_type and '\r' not in content_type:
        message = BytesParser(policy=policy.default).parsebytes(
            b'Content-Type: ' + content_type.encode('ascii') + b'\r\n\r\n' + env['wsgi.input'].read(size)
        )
        fields = {}
        for part in message.iter_parts():
            name = part.get_param('name', header='Content-Disposition')
            raw = part.get_payload(decode=True)
            if name is None or name in fields or raw is None:
                raise Error(400, 'فرم بارگذاری معتبر نیست.')
            if filename := part.get_filename():
                fields[name] = (filename, raw)
            elif len(raw) <= 16000:
                fields[name] = raw.decode('utf-8', errors='replace')
            else:
                raise Error(400, 'متن واردشده بیش از حد طولانی است.')
        return fields
    raise Error(400, 'اطلاعات ارسالی معتبر نیست.')


def store_file(db, upload, *, pdf=False, required=True):
    if not upload and not required:
        return None
    if not isinstance(upload, tuple) or not upload[1]:
        raise Error(400, 'لطفاً فایل را انتخاب کنید.')
    name, contents = upload
    name = re.sub(r'[\x00-\x1f\x7f/\\]', '_', name).strip(' .')[:180] or 'file'
    if len(contents) > MAX_FILE:
        raise Error(413, 'حداکثر حجم مجاز هر فایل ۲۰ مگابایت است.')
    if pdf and (not name.lower().endswith('.pdf') or not contents.startswith(b'%PDF-')):
        raise Error(400, 'لطفاً یک فایل PDF معتبر انتخاب کنید.')
    return db.execute('INSERT INTO files(name,contents) VALUES (?,?)', (name, contents)).lastrowid


def attachment(db, file_id):
    row = db.execute('SELECT name,contents FROM files WHERE id=?', (file_id,)).fetchone()
    if not row:
        raise Error(404, 'فایل پیدا نشد.')
    return Download(row['contents'], row['name'], len(row['contents']), 'application/octet-stream')


def submission_zip(db, homework_id):
    rows = db.execute(
        'SELECT f.id,f.name,u.username FROM submissions s JOIN files f ON f.id=s.file_id '
        'JOIN users u ON u.id=s.student_id WHERE s.homework_id=? ORDER BY u.username', (homework_id,)
    ).fetchall()
    if not rows:
        raise Error(404, 'هنوز پاسخی برای این تمرین دریافت نشده است.')
    output = tempfile.SpooledTemporaryFile(max_size=4 * 1024 * 1024)
    try:
        with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_STORED) as archive:
            for row in rows:
                content = db.execute('SELECT contents FROM files WHERE id=?', (row['id'],)).fetchone()
                archive.writestr(f"{row['username']}/{row['name']}", content['contents'])
        size = output.tell()
        output.seek(0)
        return Download(output, f'homework-{homework_id}.zip', size, 'application/zip')
    except BaseException:
        output.close()
        raise


def login(env, db, now):
    data = body(env)
    ip = env.get('HTTP_X_FORWARDED_FOR', env.get('REMOTE_ADDR', '')).split(',')[0].strip()[:64]
    window = now // 300
    db.execute('DELETE FROM attempts WHERE window<?', (window - 1,))
    count = db.execute(
        'INSERT INTO attempts(ip,window,count) VALUES (?,?,1) ON CONFLICT(ip) DO UPDATE SET '
        'count=CASE WHEN window=excluded.window THEN min(count+1, 21) ELSE 1 END, window=excluded.window '
        'RETURNING count', (ip, window)
    ).fetchone()['count']
    db.commit()
    if count > 20:
        raise Error(429, 'تعداد تلاش‌ها زیاد است. چند دقیقهٔ دیگر دوباره امتحان کنید.')
    username = require_text(data, 'username', 64).translate(DIGITS).lower()
    password = data.get('password')
    if data.get('university') != 'sharif' or not isinstance(password, str) or len(password) > 128:
        raise Error(400, 'اطلاعات ورود را بررسی کنید.')
    user = db.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
    if not verifies(password, user['password'] if user else DUMMY) or not user:
        raise Error(401, 'نام کاربری یا گذرواژه درست نیست.')
    db.execute('DELETE FROM sessions WHERE expires<=?', (now,))
    token = secrets.token_urlsafe(32)
    db.execute('INSERT INTO sessions VALUES (?,?,?)', (token_hash(token), user['id'], now + SESSION_SECONDS))
    return {'user': profile(user)}, [('Set-Cookie', f'{SESSION}={token}{COOKIE}; Max-Age={SESSION_SECONDS}')]


def change_password(db, env, user, token):
    data = body(env)
    previous = data.get('current')
    if not isinstance(previous, str) or len(previous) > 128 or not verifies(previous, user['password']):
        raise Error(400, 'گذرواژهٔ فعلی درست نیست.')
    password = new_password(data)
    if password == previous:
        raise Error(400, 'گذرواژهٔ تازه باید با گذرواژهٔ فعلی فرق داشته باشد.')
    db.execute('UPDATE users SET password=?,must_change=0 WHERE id=?', (password_hash(password), user['id']))
    db.execute('DELETE FROM sessions WHERE user_id=? AND token<>?', (user['id'], token))
    return {'ok': True}


def accounts(db, env, user, method, user_id):
    require_role(user, MANAGERS)
    if method == 'GET' and user_id is None:
        roles = ('student', 'ta') if user['role'] == 'site_admin' else ('student',)
        placeholders = ','.join('?' for _ in roles)
        return [dict(row) for row in db.execute(
            f'SELECT id, username, name, role FROM users WHERE role IN ({placeholders}) ORDER BY name', roles
        )]
    if method == 'POST':
        data = body(env)
        password = password_hash(new_password(data))
        if user_id is not None:
            target = db.execute('SELECT role FROM users WHERE id=?', (user_id,)).fetchone()
            if not target or (target['role'] != 'student' and
                              (target['role'] != 'ta' or user['role'] != 'site_admin')):
                raise Error(404, 'حساب کاربری پیدا نشد.')
            db.execute('UPDATE users SET password=?,must_change=1 WHERE id=?', (password, user_id))
            db.execute('DELETE FROM sessions WHERE user_id=?', (user_id,))
            return {'ok': True}
        role = data.get('role', 'student')
        if role != 'student' and (role != 'ta' or user['role'] != 'site_admin'):
            raise Error(403, 'اجازهٔ ساخت این نوع حساب را ندارید.')
        username = require_text(data, 'username', 40).translate(DIGITS).lower()
        if not (STUDENT if role == 'student' else USERNAME).fullmatch(username):
            raise Error(400, 'شمارهٔ دانشجویی یا نام کاربری معتبر نیست.')
        name = require_text(data, 'name', 100)
        changed = db.execute(
            'INSERT INTO users(username,name,role,password) VALUES (?,?,?,?) ON CONFLICT(username) DO NOTHING',
            (username, name, role, password)
        ).rowcount
        if not changed:
            raise Error(409, 'برای این شناسه قبلاً حساب ساخته شده است.')
        return {'ok': True}
    raise Error(404, 'این مسیر پیدا نشد.')


def create_homework(db, env, homework_id, now):
    data = body(env)
    title = require_text(data, 'title', 120)
    description = require_text(data, 'description', 3000)
    local = require_text(data, 'deadline', 16)
    try:
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}', local):
            raise ValueError()
        deadline = int(datetime.strptime(local, '%Y-%m-%dT%H:%M').replace(tzinfo=TEHRAN).timestamp())
    except (ValueError, OverflowError):
        raise Error(400, 'تاریخ و ساعت مهلت معتبر نیست.')
    if deadline <= now:
        raise Error(400, 'مهلت تحویل باید در آینده باشد.')
    db.execute('BEGIN IMMEDIATE')
    file_id = store_file(db, data.get('file'), pdf=True, required=False)
    if homework_id is None:
        homework_id = db.execute(
            'INSERT INTO homework(title,description,deadline,file_id) VALUES (?,?,?,?)',
            (title, description, deadline, file_id)
        ).lastrowid
    else:
        old = db.execute('SELECT file_id FROM homework WHERE id=?', (homework_id,)).fetchone()
        if not old:
            raise Error(404, 'تمرین پیدا نشد.')
        db.execute(
            'UPDATE homework SET title=?,description=?,deadline=?,file_id=coalesce(?,file_id) WHERE id=?',
            (title, description, deadline, file_id, homework_id)
        )
        if file_id and old['file_id']:
            db.execute('DELETE FROM files WHERE id=?', (old['file_id'],))
    return {'id': homework_id}


def homework_detail(db, user, homework_id):
    row = db.execute(
        'SELECT h.*,f.name AS file_name FROM homework h LEFT JOIN files f ON f.id=h.file_id WHERE h.id=?',
        (homework_id,)
    ).fetchone()
    if not row:
        raise Error(404, 'تمرین پیدا نشد.')
    if user['role'] in REVIEWERS:
        submissions = db.execute(
            'SELECT s.student_id,u.username,u.name,s.submitted_at,f.name AS file_name FROM submissions s '
            'JOIN users u ON u.id=s.student_id JOIN files f ON f.id=s.file_id WHERE s.homework_id=? ORDER BY u.name',
            (homework_id,)
        )
    else:
        submissions = db.execute(
            'SELECT s.student_id,s.submitted_at,f.name AS file_name FROM submissions s JOIN files f ON f.id=s.file_id '
            'WHERE s.homework_id=? AND s.student_id=?', (homework_id, user['id'])
        )
    return {**dict(row), 'submissions': [dict(s) for s in submissions]}


def submit(db, env, user, homework_id):
    require_role(user, ('student',))
    data = body(env)
    db.execute('BEGIN IMMEDIATE')
    row = db.execute('SELECT deadline FROM homework WHERE id=?', (homework_id,)).fetchone()
    if not row:
        raise Error(404, 'تمرین پیدا نشد.')
    now = int(time.time())
    if now >= row['deadline']:
        raise Error(409, 'مهلت ارسال پاسخ این تمرین تمام شده است.')
    old = db.execute(
        'SELECT file_id FROM submissions WHERE homework_id=? AND student_id=?', (homework_id, user['id'])
    ).fetchone()
    file_id = store_file(db, data.get('file'))
    db.execute(
        'INSERT INTO submissions VALUES (?,?,?,?) ON CONFLICT(homework_id,student_id) '
        'DO UPDATE SET file_id=excluded.file_id,submitted_at=excluded.submitted_at',
        (homework_id, user['id'], file_id, now)
    )
    if old:
        db.execute('DELETE FROM files WHERE id=?', (old['file_id'],))
    return {'ok': True}


def resources(db, env, user, method, resource_id, now):
    if method == 'GET':
        if resource_id is not None:
            row = db.execute('SELECT file_id FROM resources WHERE id=?', (resource_id,)).fetchone()
            return attachment(db, row['file_id'] if row else None)
        return [dict(row) for row in db.execute(
            'SELECT r.id,r.title,r.description,r.created_at,f.name AS file_name FROM resources r '
            'JOIN files f ON f.id=r.file_id ORDER BY r.created_at DESC,r.id DESC'
        )]
    if method == 'POST' and resource_id is None:
        require_role(user, MANAGERS)
        fields = body(env)
        title = require_text(fields, 'title', 120)
        description = require_text(fields, 'description', 1500, required=False)
        file_id = store_file(db, fields.get('file'), pdf=True)
        db.execute('INSERT INTO resources(title,description,created_at,file_id) VALUES (?,?,?,?)',
                   (title, description, now, file_id))
        return {'ok': True}
    raise Error(404, 'این مسیر پیدا نشد.')


def portal(db, env, user, token, method, path, now):
    if method == 'POST' and path == '/password':
        return change_password(db, env, user, token)
    if user['must_change']:
        raise Error(403, 'برای ادامه، گذرواژهٔ موقت خود را عوض کنید.')
    if path == '/homework':
        if method == 'POST':
            require_role(user, MANAGERS)
            return create_homework(db, env, None, now)
        if method == 'GET':
            return [dict(row) for row in db.execute(
                'SELECT h.id,h.title,h.deadline,s.submitted_at FROM homework h LEFT JOIN submissions s '
                'ON s.homework_id=h.id AND s.student_id=? ORDER BY h.deadline DESC,h.id DESC', (user['id'],)
            )]
    if match := re.fullmatch(r'/homework/([0-9]{1,14})(?:/(file|submit|zip|submission)(?:/([0-9]{1,14}))?)?', path):
        homework_id, action, student_id = match.groups()
        homework_id = int(homework_id)
        if method == 'POST' and action == 'submit':
            return submit(db, env, user, homework_id)
        if method == 'POST' and action is None:
            require_role(user, MANAGERS)
            return create_homework(db, env, homework_id, now)
        if method == 'GET':
            if action is None:
                return homework_detail(db, user, homework_id)
            if action == 'zip':
                require_role(user, REVIEWERS)
                return submission_zip(db, homework_id)
            if action == 'file':
                row = db.execute('SELECT file_id FROM homework WHERE id=?', (homework_id,)).fetchone()
                return attachment(db, row['file_id'] if row else None)
            if action == 'submission' and student_id is not None:
                if user['role'] == 'student' and user['id'] != int(student_id):
                    raise Error(403, 'به این فایل دسترسی ندارید.')
                row = db.execute('SELECT file_id FROM submissions WHERE homework_id=? AND student_id=?',
                                 (homework_id, student_id)).fetchone()
                return attachment(db, row['file_id'] if row else None)
    if match := re.fullmatch(r'/resources(?:/([0-9]{1,14})/file)?', path):
        return resources(db, env, user, method, match[1], now)
    if match := re.fullmatch(r'/accounts(?:/([0-9]{1,14})/reset)?', path):
        return accounts(db, env, user, method, match[1])
    raise Error(404, 'این مسیر پیدا نشد.')


def api(env, path, method):
    now = int(time.time())
    if method not in ('GET', 'POST'):
        raise Error(405, 'این روش درخواست پشتیبانی نمی‌شود.')
    if method == 'POST' and (env.get('HTTP_ORIGIN') != ORIGIN or env.get('HTTP_X_CIVILAB') != '1'):
        raise Error(403, 'درخواست معتبر نیست.')
    with database() as db:
        if method == 'POST' and path == '/login':
            return login(env, db, now)
        user, token = current_user(env, db, now)
        if method == 'GET' and path == '/me':
            return {'user': profile(user)}, []
        if not user:
            raise Error(401, 'برای ادامه دوباره وارد شوید.')
        if method == 'POST' and path == '/logout':
            db.execute('DELETE FROM sessions WHERE token=?', (token,))
            return {'ok': True}, [('Set-Cookie', f'{SESSION}={COOKIE}; Max-Age=0')]
        return portal(db, env, user, token, method, path, now), []


def application(env, start_response):
    path = env.get('PATH_INFO', '/')
    method = env.get('REQUEST_METHOD', 'GET')
    headers = [
        ('X-Content-Type-Options', 'nosniff'),
        ('Referrer-Policy', 'same-origin'),
        ('X-Frame-Options', 'DENY'),
        ('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"),
    ]
    extra = []
    code = 200
    try:
        if path.startswith('/api/'):
            value, extra = api(env, path[4:], method)
            cache = 'no-store'
            if isinstance(value, Download):
                chunks = [value.source] if isinstance(value.source, bytes) else file_chunks(value.source)
                kind, length = value.kind, value.size
                extra.append(('Content-Disposition', value.disposition))
            else:
                payload = json.dumps(value, ensure_ascii=False).encode()
                chunks, kind, length = [payload], 'application/json; charset=utf-8', len(payload)
        else:
            if method not in ('GET', 'HEAD'):
                raise Error(405, 'این روش درخواست پشتیبانی نمی‌شود.')
            if path == '/':
                file = STATIC / 'index.html'
            elif re.fullmatch(r'/static/[\w.-]+', path) and not path.endswith(('/.', '/..')):
                file = STATIC / path.rsplit('/', 1)[1]
            else:
                raise Error(404, 'این صفحه پیدا نشد.')
            if not file.is_file():
                raise Error(404, 'این فایل پیدا نشد.')
            data = file.read_bytes()
            kind = mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
            if file.suffix in ('.html', '.css', '.js'):
                kind += '; charset=utf-8'
            chunks, length, cache = [data], len(data), 'no-cache'
            if file.suffix in ('.webp', '.svg', '.woff2', '.png'):
                cache = 'public, max-age=86400'
    except Error as error:
        code = error.status
        payload = json.dumps({'error': error.message}, ensure_ascii=False).encode()
        chunks, kind, length, cache = [payload], 'application/json; charset=utf-8', len(payload), 'no-store'
    start_response(f'{code} {HTTPStatus(code).phrase}', headers + extra + [
        ('Content-Type', kind), ('Content-Length', str(length)), ('Cache-Control', cache)
    ])
    return [] if method == 'HEAD' else chunks


def bootstrap(path):
    users = json.loads(Path(path).read_text())
    with database() as db:
        for record in users:
            if record['role'] not in ROLES or not USERNAME.fullmatch(record['username']):
                raise ValueError('Invalid account configuration')
            db.execute(
                'INSERT INTO users(username,name,role,password) VALUES (?,?,?,?) ON CONFLICT(username) DO NOTHING',
                (record['username'], record['name'], record['role'], password_hash(new_password(record)))
            )


if __name__ == '__main__':
    initialize()
    if len(sys.argv) == 3 and sys.argv[1] == 'bootstrap':
        bootstrap(sys.argv[2])
    elif sys.argv[1:] == ['serve']:
        from wsgiref.simple_server import make_server
        with make_server('127.0.0.1', 8000, application) as server:
            print(ORIGIN, flush=True)
            server.serve_forever()
