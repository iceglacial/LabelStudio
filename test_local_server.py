import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import local_server as app


class LocalServerTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        app.DATA = Path(self.temp.name)
        app.DB = app.DATA / 'test.sqlite3'
        seed = app.DATA / 'seed.json'
        seed.write_text(json.dumps([{'id': 1, 'name': 'Sample'}]))
        with patch('getpass.getpass', side_effect=['a-long-test-password', 'a-long-test-password']):
            app.initialize(str(seed))
        self.server = app.ThreadingHTTPServer(('127.0.0.1', 0), app.Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.port = self.server.server_port
        self.host = f'127.0.0.1:{self.port}'

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.temp.cleanup()

    def request(self, method, path, body=None, cookie=None, origin=True):
        conn = http.client.HTTPConnection('127.0.0.1', self.port)
        headers = {'Origin': f'http://{self.host}'} if origin else {}
        if cookie: headers['Cookie'] = cookie
        if body is not None:
            headers['Content-Type'] = 'application/json'
            body = json.dumps(body)
        conn.request(method, path, body, headers)
        response = conn.getresponse()
        result = json.loads(response.read())
        cookie_header = response.getheader('Set-Cookie')
        conn.close()
        return response.status, result, cookie_header

    def test_login_and_transactional_sync_with_conflict(self):
        self.assertEqual(self.request('GET', '/api/products')[0], 401)
        self.assertEqual(self.request('POST', '/api/login', {'password': 'wrong'})[0], 401)
        self.assertEqual(self.request('POST', '/api/login', {'password': 'a-long-test-password'}, origin=False)[0], 400)
        status, _, cookie = self.request('POST', '/api/login', {'password': 'a-long-test-password'})
        self.assertEqual(status, 200)
        cookie = cookie.split(';')[0]
        _, result, _ = self.request('GET', '/api/products', cookie=cookie)
        self.assertEqual(result['products'], [{'id': 1, 'name': 'Sample'}])
        update = {'revision': result['revision'], 'changed': [{'id': 2, 'name': 'Imported'}], 'removed': [1]}
        self.assertEqual(self.request('POST', '/api/products/sync', update, cookie)[0], 200)
        self.assertEqual(self.request('POST', '/api/products/sync', update, cookie)[0], 409)
        _, result, _ = self.request('GET', '/api/products', cookie=cookie)
        self.assertEqual(result['products'], [{'id': 2, 'name': 'Imported'}])


if __name__ == '__main__':
    unittest.main()
