"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, statSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const http = require("node:http");
const { openAcademy, saveUser } = require("../academy-db.cjs");
const { createServer } = require("../server.cjs");

const origin = "https://academy.example.org";
const password = "a sample test password";

test("an invitation-only pilot preserves ownership, progress and recoverable records", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "regam-test-"));
  const dbFile = join(folder, "academy.sqlite");
  const db = openAcademy(dbFile);
  const server = createServer(4318, { db, origin });
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { force: true, recursive: true });
  });
  for (const [name, role] of [["teacher", "teacher"], ["second", "teacher"], ["student", "student"], ["other", "student"]]) {
    await saveUser(db, { name, email: name + "@example.org", password, role });
  }
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  function request(route, { method = "GET", body, cookie, requestOrigin = origin } = {}) {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const request = http.request({
        hostname: "127.0.0.1", port: server.address().port, path: route, method,
        headers: {
          Host: new URL(origin).host, Origin: requestOrigin, Cookie: cookie || "",
          ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      }, (response) => {
        let responseBody = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { responseBody += chunk; });
        response.on("end", () => resolve({
          status: response.statusCode, headers: response.headers,
          data: response.headers["content-type"]?.startsWith("application/json") ? JSON.parse(responseBody) : responseBody,
        }));
      });
      request.on("error", reject);
      request.end(payload);
    });
  }

  const academy = await request("/");
  assert.equal(academy.status, 200);
  assert.match(academy.data, /REGAM Academy/);
  assert.equal((await request("/room")).status, 200);
  assert.equal((await request("/healthz")).status, 200);
  assert.equal((await request("/api/academy/dashboard")).status, 401);
  const login = (name, requestOrigin) => request("/api/academy/login", {
    method: "POST", body: { email: name + "@example.org", password }, requestOrigin,
  });
  assert.equal((await login("teacher", "https://elsewhere.invalid")).status, 403);
  assert.equal((await login("uninvited")).status, 401);
  async function signIn(name) {
    const handle = await login(name);
    assert.equal(handle.status, 200);
    assert.match(handle.headers["set-cookie"][0], /^__Host-regam_session=.*HttpOnly; SameSite=Strict; Secure$/);
    return handle.headers["set-cookie"][0].split(";")[0];
  }
  const teacher = await signIn("teacher");
  const secondTeacher = await signIn("second");
  const student = await signIn("student");
  const otherStudent = await signIn("other");
  const draft = { title: "ALG", subject: "Maths", summary: "Intro", body: "y = ax + b", published: false };
  const lessons = "/api/academy/lessons";
  const classes = "/api/academy/classes";
  assert.equal((await request(lessons, { method: "POST", cookie: student, body: draft })).status, 403);
  const created = await request(lessons, { method: "POST", cookie: teacher, body: draft });
  assert.equal(created.status, 201);
  const lesson = lessons + "/" + created.data.id;
  assert.equal((await request(lesson, { cookie: student })).status, 404);
  assert.equal((await request(lesson, { cookie: secondTeacher })).status, 404);
  assert.equal((await request(lesson, { method: "PUT", cookie: secondTeacher, body: draft })).status, 404);
  assert.equal((await request(lesson, { method: "PUT", cookie: teacher, body: { ...draft, resource: "http://example.org" } })).status, 400);
  assert.equal((await request(lesson, { method: "PUT", cookie: teacher, body: { ...draft, published: true } })).status, 200);
  assert.equal((await request(lesson, { cookie: student })).data.body, draft.body);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    assert.equal((await request(lesson + "/complete", { method: "POST", cookie: student })).status, 200);
  }
  assert.ok((await request(lesson, { cookie: student })).data.completed_at);
  assert.equal((await request(lesson, { cookie: otherStudent })).data.completed_at, null);

  const future = new Date(Date.now() + 86400000).toISOString();
  const classBody = { title: "Algebra live", starts_at: future, duration: 45, meeting_url: "https://meet.google.com/abc-wxyz-mno" };
  assert.equal((await request(classes, { method: "POST", cookie: student, body: classBody })).status, 403);
  const savedClass = await request(classes, { method: "POST", cookie: teacher, body: classBody });
  assert.equal(savedClass.status, 201);
  const classId = classes + "/" + savedClass.data.id;
  assert.equal((await request(classId, { method: "PUT", cookie: secondTeacher, body: classBody })).status, 404);
  assert.equal((await request(classId, { method: "PUT", cookie: teacher, body: { ...classBody, duration: 60 } })).status, 200);
  const board = await request("/api/academy/dashboard", { cookie: student });
  assert.equal(board.data.classes[0].duration, 60);

  const options = { env: { ...process.env, REGAM_DB: dbFile }, timeout: 10000 };
  const admin = join(__dirname, "../ops/academy-admin.cjs");
  const savedFile = join(folder, "backup.sqlite");
  const restored = join(folder, "restored.sqlite");
  execFileSync(process.execPath, [admin, "backup", savedFile], options);
  execFileSync(process.execPath, [admin, "restore", savedFile, restored], options);
  assert.equal(statSync(restored).mode & 0o777, 0o600);
  const copied = openAcademy(restored, { readOnly: true });
  try {
    assert.equal(copied.prepare("SELECT count(*) AS count FROM sessions").get().count, 0);
    assert.equal(copied.prepare("SELECT count(*) AS count FROM progress").get().count, 1);
    assert.equal(copied.prepare("SELECT count(*) AS count FROM lessons").get().count, 1);
    assert.equal(copied.prepare("SELECT count(*) AS count FROM classes").get().count, 1);
    assert.equal(copied.prepare("SELECT count(*) AS count FROM users").get().count, 4);
  } finally {
    copied.close();
  }
  assert.equal((await request(classId, { method: "DELETE", cookie: teacher })).status, 200);
  assert.deepEqual((await request("/api/academy/dashboard", { cookie: student })).data.classes, []);
  assert.equal((await request("/api/academy/logout", { method: "POST", cookie: student })).status, 200);
  assert.equal((await request("/api/academy/dashboard", { cookie: student })).status, 401);
});
