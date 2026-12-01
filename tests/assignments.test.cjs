"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { openAcademy, saveUser } = require("../academy-db.cjs");
const { createServer } = require("../server.cjs");
const http = require("node:http");
const fs = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");

test("homework keeps private answers, grades current revisions and survives backup restoration", async (t) => {
  const directory = fs.mkdtempSync(join(tmpdir(), "regam-assignments-"));
  const file = join(directory, "academy.sqlite");
  const db = openAcademy(file);
  const server = createServer(4318, { db });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(directory, { recursive: true, force: true });
  });
  for (const [name, role] of [["teacher", "teacher"], ["second", "teacher"], ["student", "student"], ["other", "student"]]) {
    await saveUser(db, { name, email: name + "@example.org", password: "test password for academy", role });
  }
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  function request(path, method = "GET", cookie = "", data, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
      if (process.env.REGAM_QA_TRACE) console.log(method, path);
      const body = data ? JSON.stringify(data) : "";
      const req = http.request({ hostname: "127.0.0.1", port, path, method, headers: {
        Host: "localhost:4318", Origin: "http://localhost:4318", Cookie: cookie,
        "Content-Type": "application/json", ...extraHeaders,
      } }, (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const bytes = Buffer.concat(chunks);
          resolve({ status: res.statusCode, headers: res.headers,
            data: res.headers["content-type"]?.includes("application/json") ? JSON.parse(bytes) : bytes });
        });
      });
      req.setTimeout(8000, () => req.destroy(new Error(method + " " + path + " timed out")));
      req.on("error", reject);
      req.end(body);
    });
  }
  const accounts = {};
  for (const name of ["teacher", "second", "student", "other"]) {
    const result = await request("/api/academy/login", "POST", "", { email: name + "@example.org", password: "test password for academy" });
    accounts[name] = result.headers["set-cookie"][0].split(";")[0];
  }
  const assignments = "/api/academy/assignments";
  const draft = { title: "Les limites", instructions: "Calculer la limite de (x²−1)/(x−1) en 1.", due_at: "", request_id: randomUUID() };
  assert.equal((await request(assignments, "POST", accounts.student, draft)).status, 403);
  const created = await request(assignments, "POST", accounts.teacher, draft);
  assert.equal(created.status, 201);
  const repeat = await request(assignments, "POST", accounts.teacher, draft);
  assert.equal(repeat.status, 200);
  assert.equal(repeat.data.id, created.data.id);
  const route = assignments + "/" + created.data.id;
  assert.equal((await request(route, "GET", accounts.second)).status, 404);
  assert.equal((await request(route + "/submit", "POST", accounts.student, { answer: "2", version: 0 })).status, 200);
  const stale = { answer: "A stale attempt", version: 0 };
  assert.equal((await request(route + "/submit", "POST", accounts.student, stale)).status, 409);
  const otherView = await request(route, "GET", accounts.other);
  assert.deepEqual(otherView.data.submissions, []);
  const professor = await request(route, "GET", accounts.teacher);
  const answer = professor.data.submissions[0];
  const grade = { student_id: answer.student_id, score: 18, feedback: "Bonne factorisation", version: answer.version };
  assert.equal((await request(route + "/grade", "POST", accounts.other, grade)).status, 403);
  assert.equal((await request(route + "/grade", "POST", accounts.second, grade)).status, 404);
  assert.equal((await request(route + "/grade", "POST", accounts.teacher, { ...grade, score: 21 })).status, 400);
  assert.equal((await request(route + "/grade", "POST", accounts.teacher, grade)).status, 200);
  assert.equal((await request(route + "/grade", "POST", accounts.teacher, grade)).status, 200);
  const marked = await request(route, "GET", accounts.student);
  assert.equal(marked.data.submissions[0].score, 18);
  assert.equal((await request(route + "/submit", "POST", accounts.student, { answer: "La limite vaut 2.", version: 2 })).status, 200);
  assert.equal((await request(route + "/grade", "POST", accounts.teacher, grade)).status, 409);
  const revision = (await request(route, "GET", accounts.student)).data.submissions[0];
  assert.equal(revision.score, null);
  assert.equal(revision.version, 3);
  assert.equal((await request(route + "/status", "POST", accounts.teacher, { closed: true })).status, 200);
  assert.equal((await request(route + "/submit", "POST", accounts.student, { answer: "Too late", version: 3 })).status, 409);
  assert.equal((await request(route + "/status", "POST", accounts.teacher, { closed: false })).status, 200);
  assert.equal((await request(route + "/grade", "POST", accounts.teacher, { ...grade, version: 3 })).status, 200);

  const opts = { env: { ...process.env, REGAM_DB: file }, timeout: 10000 };
  const admin = join(__dirname, "../ops/academy-admin.cjs");
  const snapshot = join(directory, "copy.sqlite");
  const restored = join(directory, "restored.sqlite");
  execFileSync(process.execPath, [admin, "backup", snapshot], opts);
  execFileSync(process.execPath, [admin, "restore", snapshot, restored], opts);
  const copy = openAcademy(restored, { readOnly: true });
  assert.equal(copy.prepare("SELECT count(*) AS n FROM assignments").get().n, 1);
  assert.equal(copy.prepare("SELECT score FROM submissions").get().score, 18);
  copy.close();

  const library = await request("/library/");
  assert.equal(library.status, 200);
  assert.match(library.data.toString(), /REGAM Academy/);
  assert.equal((await request("/library")).status, 308);
  assert.equal((await request("/library/../academy-db.cjs")).status, 404);
  const media = await request("/library/media/01_Zero_sur_Zero.mp4", "GET", "", undefined, { Range: "bytes=0-99" });
  assert.equal(media.status, 206);
  assert.equal(media.data.length, 100);
  assert.equal(media.headers["content-type"], "video/mp4");
  assert.equal((await request("/library/media/01_Zero_sur_Zero.mp4", "GET", "", undefined, { Range: "bytes=999999999-" })).status, 416);
  const head = await request("/library/media/01_Zero_sur_Zero.mp4", "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.data.length, 0);
});

test("schema migration preserves v0.5 users and lessons", () => {
  const { DatabaseSync } = require("node:sqlite");
  const directory = fs.mkdtempSync(join(tmpdir(), "regam-migrate-"));
  const file = join(directory, "old.sqlite");
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,role TEXT NOT NULL) STRICT;
    INSERT INTO users VALUES(1,'Teacher','teacher@example.org','unused','teacher');
    CREATE TABLE lessons(id INTEGER PRIMARY KEY,teacher_id INTEGER NOT NULL,title TEXT NOT NULL,subject TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL,resource TEXT NOT NULL,published INTEGER NOT NULL) STRICT;
    INSERT INTO lessons VALUES(1,1,'Old lesson','Maths','Summary','Body','',1);`);
  db.close();
  const migrated = openAcademy(file);
  try {
    assert.equal(migrated.prepare("SELECT title FROM lessons WHERE id=1").get().title, "Old lesson");
    assert.equal(migrated.prepare("SELECT name FROM users WHERE id=1").get().name, "Teacher");
    assert.equal(migrated.prepare("SELECT count(*) AS n FROM assignments").get().n, 0);
  } finally {
    migrated.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
