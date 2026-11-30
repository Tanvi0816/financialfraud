#!/usr/bin/env python3
"""Zero-dependency smoke test suite for CyberSafe Delhi."""
import http.client
import json
import os
import re
import subprocess
import tempfile
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, format, *args):
        pass


class TestCyberSafeProject(unittest.TestCase):
    def test_required_files_exist(self):
        required = [
            "index.html",
            "Helpline.html",
            "quiz.html",
            "login.html",
            "config.js",
            "auth.js",
            "schema.sql",
            "cybersafe_delhi_quiz_assessment.json",
        ]
        for fname in required:
            self.assertTrue(os.path.exists(os.path.join(ROOT, fname)), f"Missing {fname}")

    def test_no_broken_local_links_or_scripts(self):
        html_files = [f for f in os.listdir(ROOT) if f.endswith(".html")]
        for hf in html_files:
            with open(os.path.join(ROOT, hf), encoding="utf-8") as f:
                content = f.read()
            for attr in ("href", "src"):
                for target in re.findall(rf'{attr}=["\']([^"\']+)["\']', content):
                    if target.startswith(("http://", "https://", "#", "tel:", "mailto:", "data:")):
                        continue
                    path = target.split("#")[0].split("?")[0]
                    if path:
                        self.assertTrue(
                            os.path.exists(os.path.join(ROOT, path)),
                            f"{hf} references missing local file: {target}",
                        )

    def test_quiz_json_integrity(self):
        with open(os.path.join(ROOT, "cybersafe_delhi_quiz_assessment.json"), encoding="utf-8") as f:
            data = json.load(f)
        cats = data["categories"]
        self.assertEqual(len(cats), 6)
        total_q = 0
        for c in cats:
            cat_q = 0
            for stage in ("basic", "moderate", "advanced"):
                qs = c["stages"][stage]["questions"]
                cat_q += len(qs)
                for q in qs:
                    self.assertEqual(len(q["options"]), 4)
                    opt_ids = {o["id"] for o in q["options"]}
                    self.assertIn(q["correctAnswer"], opt_ids)
            self.assertEqual(cat_q, 20, f"Category {c['id']} has {cat_q} questions")
            total_q += cat_q
        self.assertEqual(total_q, 120)

    def test_js_syntax_with_node(self):
        if subprocess.run(["which", "node"], capture_output=True).returncode != 0:
            self.skipTest("node not installed")
        for jf in ("config.js", "auth.js"):
            r = subprocess.run(["node", "--check", os.path.join(ROOT, jf)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, f"{jf} syntax error: {r.stderr}")
        for hf in [f for f in os.listdir(ROOT) if f.endswith(".html")]:
            with open(os.path.join(ROOT, hf), encoding="utf-8") as f:
                content = f.read()
            blocks = re.findall(r'<script(?![^>]*src=)(?![^>]*ld\+json)[^>]*>(.*?)</script>', content, re.S)
            for idx, b in enumerate(blocks):
                with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
                    tf.write(b)
                    tpath = tf.name
                try:
                    r = subprocess.run(["node", "--check", tpath], capture_output=True, text=True)
                    self.assertEqual(r.returncode, 0, f"{hf} script {idx+1} error: {r.stderr}")
                finally:
                    os.unlink(tpath)

    def test_http_server_serves_all_pages(self):
        srv = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
        port = srv.server_address[1]
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            for path in ("/index.html", "/Helpline.html", "/quiz.html", "/login.html", "/config.js", "/auth.js", "/cybersafe_delhi_quiz_assessment.json"):
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                conn.request("GET", path)
                resp = conn.getresponse()
                resp.read()
                conn.close()
                self.assertEqual(resp.status, 200, f"GET {path} returned {resp.status}")
        finally:
            srv.shutdown()
            srv.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
