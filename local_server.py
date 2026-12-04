#!/usr/bin/env python3
"""Local LabelStudio service: SQLite, single-admin login, and static frontend."""
import base64
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import sys
import time
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('LABELSTUDIO_DATA', str(ROOT / 'data'))).expanduser()
DB = DATA / 'labelstudio.sqlite3'
SESSIONS = {}
ATTEMPTS = {}


def connect():
    db = sqlite3.connect(str(DB), timeout=10)
    db.execute('PRAGMA busy_timeout=10000')
    return db


def initialize(seed_path):
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    if DB.exists():
        raise SystemExit('Database already exists; refusing to overwrite it.')
    with open(seed_path, encoding='utf-8') as source:
        products = json.load(source)
    if not isinstance(products, list) or not products or len({p['id'] for p in products}) != len(products):
        raise SystemExit('Invalid or empty migration snapshot.')
    password = getpass.getpass('Create local admin password (at least 12 characters): ')
    if len(password) < 12 or password != getpass.getpass('Confirm password: '):
        raise SystemExit('Password too short or confirmation does not match.')
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600000)
    db = connect()
    try:
        db.executescript('CREATE TABLE products (id INTEGER PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);')
        db.executemany('INSERT INTO products VALUES (?,?)', [(p['id'], json.dumps(p, ensure_ascii=False)) for p in products])
        db.executemany('INSERT INTO settings VALUES (?,?)', [('salt', salt.hex()), ('password_hash', digest.hex()), ('revision', '1')])
        db.commit()
    finally:
        db.close()
    os.chmod(DB, 0o600)
    print('Created local database with', len(products), 'products.')


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / 'dist'), **kwargs)

    def reply(self, status, data, cookies=None):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        if cookies:
            self.send_header('Set-Cookie', cookies)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def authenticated(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get('Cookie', ''))
            token = cookie['labelstudio_session'].value
        except (KeyError, ValueError):
            return False
        return SESSIONS.get(token, 0) > time.time()

    def request_json(self):
        origin = self.headers.get('Origin', '')
        parsed = urlparse(origin)
        if not origin or parsed.netloc != self.headers.get('Host') or parsed.scheme not in ('http', 'https'):
            raise ValueError('Invalid origin')
        length = int(self.headers.get('Content-Length', '0'))
        if length <= 0 or length > 4_000_000:
            raise ValueError('Invalid request size')
        return json.loads(self.rfile.read(length))

    def do_GET(self):
        if self.path == '/api/session':
            return self.reply(200, {'authenticated': self.authenticated()})
        if self.path == '/api/products':
            if not self.authenticated(): return self.reply(401, {'error': '请先登录'})
            with connect() as db:
                products = [json.loads(row[0]) for row in db.execute('SELECT data FROM products ORDER BY id')]
                revision = int(db.execute("SELECT value FROM settings WHERE key='revision'").fetchone()[0])
            return self.reply(200, {'products': products, 'revision': revision})
        if self.path.startswith('/api/'):
            return self.reply(404, {'error': 'Not found'})
        path = urlparse(self.path).path
        if path in ('/', '/products', '/templates', '/history'):
            self.path = '/index.html'
        return super().do_GET()

    def do_POST(self):
        try:
            data = self.request_json()
            if self.path == '/api/login':
                peer = self.client_address[0]
                now = time.time()
                attempts = [t for t in ATTEMPTS.get(peer, []) if now - t < 300]
                if len(attempts) >= 10: return self.reply(429, {'error': '尝试次数过多，请稍后再试。'})
                with connect() as db:
                    settings = dict(db.execute("SELECT key,value FROM settings WHERE key IN ('salt','password_hash')"))
                digest = hashlib.pbkdf2_hmac('sha256', str(data.get('password', '')).encode(), bytes.fromhex(settings['salt']), 600000).hex()
                if not hmac.compare_digest(digest, settings['password_hash']):
                    ATTEMPTS[peer] = attempts + [now]
                    return self.reply(401, {'error': '密码错误'})
                ATTEMPTS.pop(peer, None)
                token = secrets.token_urlsafe(32)
                SESSIONS[token] = now + 8 * 3600
                secure = '; Secure' if self.headers.get('X-Forwarded-Proto') == 'https' else ''
                return self.reply(200, {'ok': True}, 'labelstudio_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800' + secure)
            if not self.authenticated(): return self.reply(401, {'error': '请先登录'})
            if self.path == '/api/logout':
                cookie = SimpleCookie(); cookie.load(self.headers.get('Cookie', ''))
                if 'labelstudio_session' in cookie: SESSIONS.pop(cookie['labelstudio_session'].value, None)
                return self.reply(200, {'ok': True}, 'labelstudio_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')
            if self.path == '/api/products/sync':
                changed, removed, expected = data['changed'], data['removed'], data['revision']
                if not isinstance(changed, list) or not isinstance(removed, list) or any(not isinstance(p.get('id'), int) for p in changed) or any(not isinstance(i, int) for i in removed):
                    raise ValueError('Invalid product data')
                with connect() as db:
                    db.execute('BEGIN IMMEDIATE')
                    revision = int(db.execute("SELECT value FROM settings WHERE key='revision'").fetchone()[0])
                    if revision != expected:
                        db.rollback(); return self.reply(409, {'error': '其他设备已修改产品。请先备份本页更改，再刷新。'})
                    db.executemany('INSERT INTO products(id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', [(p['id'], json.dumps(p, ensure_ascii=False)) for p in changed])
                    db.executemany('DELETE FROM products WHERE id=?', [(i,) for i in removed])
                    revision += 1
                    db.execute("UPDATE settings SET value=? WHERE key='revision'", (str(revision),))
                return self.reply(200, {'revision': revision})
            return self.reply(404, {'error': 'Not found'})
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            return self.reply(400, {'error': '请求格式错误'})
        except Exception as error:
            print('Request failed:', error, file=sys.stderr)
            return self.reply(500, {'error': '本地服务错误'})


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == 'init':
        initialize(sys.argv[2])
    elif not DB.exists():
        raise SystemExit('Database missing. Run local_server.py init SNAPSHOT first.')
    else:
        ThreadingHTTPServer(('127.0.0.1', int(os.environ.get('PORT', '3107'))), Handler).serve_forever()
