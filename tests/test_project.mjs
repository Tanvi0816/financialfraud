import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test("required files exist", () => {
  const required = [
    "index.html",
    "Helpline.html",
    "quiz.html",
    "login.html",
    "config.js",
    "auth.js",
    "schema.sql",
    "cybersafe_delhi_quiz_assessment.json",
  ];
  for (const fname of required) {
    assert.ok(fs.existsSync(path.join(ROOT, fname)), `Missing ${fname}`);
  }
});

test("no broken local links or scripts", () => {
  const htmlFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"));
  for (const hf of htmlFiles) {
    const content = fs.readFileSync(path.join(ROOT, hf), "utf8");
    const re = /(?:href|src)=["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(content)) !== null) {
      const target = m[1];
      if (/^(https?:\/\/|#|tel:|mailto:|data:)/.test(target)) continue;
      const clean = target.split("#")[0].split("?")[0];
      if (clean) {
        assert.ok(
          fs.existsSync(path.join(ROOT, clean)),
          `${hf} references missing local file: ${target}`
        );
      }
    }
  }
});

test("quiz JSON has 6 categories x 20 = 120 valid questions", () => {
  const data = JSON.parse(
    fs.readFileSync(path.join(ROOT, "cybersafe_delhi_quiz_assessment.json"), "utf8")
  );
  assert.equal(data.categories.length, 6);
  let total = 0;
  for (const cat of data.categories) {
    let catCount = 0;
    for (const stage of ["basic", "moderate", "advanced"]) {
      const qs = cat.stages[stage].questions;
      catCount += qs.length;
      for (const q of qs) {
        assert.equal(q.options.length, 4);
        const ids = new Set(q.options.map((o) => o.id));
        assert.ok(ids.has(q.correctAnswer), `Invalid answer in ${q.id}`);
      }
    }
    assert.equal(catCount, 20, `Category ${cat.id} has ${catCount} questions`);
    total += catCount;
  }
  assert.equal(total, 120);
});

test("HTTP server serves core files with 200 OK", async () => {
  const mime = {
    ".html": "text/html",
    ".js": "application/javascript",
    ".json": "application/json",
  };
  const srv = http.createServer((req, res) => {
    const urlPath = req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0];
    const full = path.join(ROOT, urlPath);
    if (!fs.existsSync(full)) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(full)] || "application/octet-stream" });
    fs.createReadStream(full).pipe(res);
  });

  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  try {
    for (const p of [
      "/index.html",
      "/Helpline.html",
      "/quiz.html",
      "/login.html",
      "/config.js",
      "/auth.js",
      "/cybersafe_delhi_quiz_assessment.json",
    ]) {
      const res = await fetch(`http://127.0.0.1:${port}${p}`);
      assert.equal(res.status, 200, `GET ${p} returned ${res.status}`);
    }
  } finally {
    srv.close();
  }
});
