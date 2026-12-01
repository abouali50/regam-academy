"use strict";

const { createHash, randomBytes } = require("node:crypto");
const { normalizeEmail, validPassword, verifyPassword } = require("./academy-db.cjs");

const SESSION_SECONDS = 86400 * 7;
const PROTECTED_COOKIE = "__Host-regam_session";
const LOCAL_COOKIE = "regam_dev_session";
const DUMMY_RECORD = "ac3271fcfd11a34c7d9b81c950bcdbd2:" + "0".repeat(128);
const digest = (token) => createHash("sha256").update(token).digest("hex");

class RequestError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(res, status, value, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", ...headers,
  });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
    throw new RequestError(415, "صيغة الطلب غير مدعومة.", "unsupported_media_type");
  }
  const limit = 65536;
  const chunks = [];
  let received = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    received += chunk.length;
    if (received > limit) {
      req.resume();
      throw new RequestError(413, "النص يتجاوز الطول المسموح.", "request_too_large");
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new RequestError(400, "الطلب غير صالح.", "invalid_request");
  }
}

function field(body, key, maximum, optional = false) {
  const value = typeof body[key] === "string" ? body[key].trim() : "";
  if ((!optional && !value) || value.length > maximum) throw new RequestError(400, "راجع الخانات وطول النص.", "invalid_fields");
  return value;
}

function secureUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname && !url.username && !url.password) return url.href;
  } catch {
    // Report an actionable validation message below.
  }
  throw new RequestError(400, "أدخل رابط HTTPS صالحاً.", "invalid_https_url");
}

function createAcademyApi(db, config) {
  const cookieName = config.origin ? PROTECTED_COOKIE : LOCAL_COOKIE;
  const publicUser = (user) => ({ id: user.id, name: user.name, role: user.role });
  const cookie = (token, seconds) =>
    `${cookieName}=${token}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${config.origin ? "; Secure" : ""}`;
  const session = db.prepare(`
    SELECT users.id,users.name,users.role FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE token_hash=? AND expires>?
  `);
  let pendingLogins = 0;

  async function handle(req, res, url) {
    const route = url.pathname;
    const method = req.method;
    const now = Date.now();
    const token = (req.headers.cookie || "").split(/;\s*/).find((entry) => entry.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
    const tokenHash = /^[a-f0-9]{64}$/.test(token) ? digest(token) : "";
    const user = tokenHash && session.get(tokenHash, now);

    if (method !== "GET" && req.headers.origin !== (config.origin || "http://" + req.headers.host)) {
      throw new RequestError(403, "افتح المنصة من عنوانها الرسمي ثم حاول مجدداً.", "invalid_origin");
    }
    if (route === "/api/academy/session" && method === "GET") {
      return json(res, 200, { user: user ? publicUser(user) : null });
    }
    if (route === "/api/academy/login" && method === "POST") {
      const data = await readJson(req);
      const email = normalizeEmail(data.email);
      if (!email || !validPassword(data.password)) throw new RequestError(401, "تحقق من البريد الإلكتروني وكلمة السر.", "invalid_credentials");
      const address = config.origin ? (req.headers["x-forwarded-for"] || req.socket.remoteAddress).split(",").at(-1).trim() : req.socket.remoteAddress;
      db.prepare("DELETE FROM login_attempts WHERE expires<=?").run(now);
      const attempts = db.prepare(`
        INSERT INTO login_attempts(address,hits,expires) VALUES (?,1,?)
        ON CONFLICT(address) DO UPDATE SET hits=hits+1
        RETURNING hits
      `).get(address.slice(0, 100), now + 15 * 60 * 1000);
      if (attempts.hits > 20 || pendingLogins >= 8) throw new RequestError(429, "محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً.", "too_many_attempts");
      const account = db.prepare("SELECT id,name,role,password FROM users WHERE email=?").get(email);
      pendingLogins += 1;
      let matches;
      try {
        matches = await verifyPassword(data.password, account?.password || DUMMY_RECORD);
      } finally {
        pendingLogins -= 1;
      }
      if (!account || !matches) throw new RequestError(401, "تحقق من البريد الإلكتروني وكلمة السر.", "invalid_credentials");
      const current = db.prepare("SELECT password FROM users WHERE id=?").get(account.id);
      if (current?.password !== account.password) throw new RequestError(401, "يرجى تسجيل الدخول مجدداً.", "login_again");
      const newToken = randomBytes(32).toString("hex");
      db.prepare("DELETE FROM sessions WHERE expires<=? OR token_hash=?").run(now, tokenHash);
      db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(digest(newToken), account.id, now + SESSION_SECONDS * 1000);
      return json(res, 200, { user: publicUser(account) }, { "Set-Cookie": cookie(newToken, SESSION_SECONDS) });
    }
    if (!user) throw new RequestError(401, "يرجى تسجيل الدخول.", "login_required");
    if (route === "/api/academy/logout" && method === "POST") {
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(tokenHash);
      return json(res, 200, { ok: true }, { "Set-Cookie": cookie("", 0) });
    }
    if (route === "/api/academy/dashboard" && method === "GET") {
      const lessons = user.role === "teacher"
        ? db.prepare("SELECT id,title,subject,summary,published FROM lessons WHERE teacher_id=? ORDER BY id DESC").all(user.id)
        : db.prepare(`
            SELECT l.id,l.title,l.subject,l.summary,p.completed_at FROM lessons l
            LEFT JOIN progress p ON p.lesson_id=l.id AND p.user_id=?
            WHERE l.published=1 ORDER BY l.id
          `).all(user.id);
      const classes = user.role === "teacher"
        ? db.prepare("SELECT id,title,starts_at,duration,meeting_url FROM classes WHERE teacher_id=? ORDER BY starts_at").all(user.id)
        : db.prepare("SELECT id,title,starts_at,duration,meeting_url FROM classes ORDER BY starts_at").all();
      const assignments = user.role === "teacher"
        ? db.prepare(`SELECT a.*, count(s.student_id) AS submitted_count,
            count(s.score) AS graded_count FROM assignments a
            LEFT JOIN submissions s ON s.assignment_id=a.id
            WHERE a.teacher_id=? GROUP BY a.id ORDER BY a.id DESC`).all(user.id)
        : db.prepare(`SELECT a.id,a.title,a.due_at,a.closed,s.submitted_at,s.score,s.version
            FROM assignments a LEFT JOIN submissions s ON s.assignment_id=a.id AND s.student_id=?
            ORDER BY a.id DESC`).all(user.id);
      return json(res, 200, { lessons, classes, assignments });
    }
    if (route === "/api/academy/assignments" && method === "POST") {
      if (user.role !== "teacher") throw new RequestError(403, "إنشاء الواجبات متاح للأستاذ.", "assignment_teacher_only");
      const data = await readJson(req);
      if (!session.get(tokenHash, Date.now())) throw new RequestError(401, "يرجى تسجيل الدخول مجدداً.", "login_again");
      const title = field(data, "title", 120);
      const instructions = field(data, "instructions", 12000);
      const dueAt = field(data, "due_at", 30, true);
      const requestId = field(data, "request_id", 80);
      if (!/^[a-f0-9-]{36}$/.test(requestId)) throw new RequestError(400, "حدّث الصفحة ثم حاول مجدداً.", "invalid_request_id");
      const existing = db.prepare("SELECT * FROM assignments WHERE teacher_id=? AND request_id=?").get(user.id, requestId);
      if (existing) {
        if (existing.title !== title || existing.instructions !== instructions || existing.due_at !== dueAt) {
          throw new RequestError(409, "سبق حفظ هذا الواجب. أعد تحميل القائمة قبل إنشاء واجب آخر.", "assignment_already_saved");
        }
        return json(res, 200, { id: existing.id });
      }
      if (dueAt && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(dueAt) ||
          !Number.isFinite(Date.parse(dueAt)) || new Date(dueAt).toISOString() !== dueAt || Date.parse(dueAt) <= now)) {
        throw new RequestError(400, "اختر أجلاً مستقبلياً أو اتركه فارغاً.", "invalid_deadline");
      }
      const result = db.prepare("INSERT INTO assignments(teacher_id,title,instructions,due_at,request_id) VALUES(?,?,?,?,?)")
        .run(user.id, title, instructions, dueAt, requestId);
      return json(res, 201, { id: result.lastInsertRowid });
    }
    const assignmentRoute = /^\/api\/academy\/assignments\/(\d+)(?:\/(submit|grade|status))?$/.exec(route);
    if (assignmentRoute) {
      const assignment = db.prepare("SELECT * FROM assignments WHERE id=?").get(assignmentRoute[1]);
      if (!assignment || (user.role === "teacher" && assignment.teacher_id !== user.id)) {
        throw new RequestError(404, "الواجب غير متاح.", "assignment_unavailable");
      }
      const operation = assignmentRoute[2];
      if (method === "GET" && !operation) {
        const submissions = user.role === "teacher"
          ? db.prepare(`SELECT s.*,u.name AS student_name FROM submissions s JOIN users u ON u.id=s.student_id
              WHERE s.assignment_id=? ORDER BY s.submitted_at DESC`).all(assignment.id)
          : db.prepare("SELECT * FROM submissions WHERE assignment_id=? AND student_id=?").all(assignment.id, user.id);
        return json(res, 200, { ...assignment, submissions });
      }
      if (method !== "POST") throw new RequestError(405, "العملية غير متاحة.", "method_not_allowed");
      const data = await readJson(req);
      if (!session.get(tokenHash, Date.now())) throw new RequestError(401, "يرجى تسجيل الدخول مجدداً.", "login_again");
      if (operation === "status" && user.role === "teacher") {
        if (typeof data.closed !== "boolean") throw new RequestError(400, "حدد حالة الواجب.", "invalid_assignment_status");
        db.prepare("UPDATE assignments SET closed=? WHERE id=?").run(data.closed ? 1 : 0, assignment.id);
        return json(res, 200, { ok: true });
      }
      if (operation === "submit" && user.role === "student") {
        const answer = field(data, "answer", 12000);
        const current = db.prepare("SELECT * FROM submissions WHERE assignment_id=? AND student_id=?").get(assignment.id, user.id);
        const version = current?.version || 0;
        if (current?.answer === answer) return json(res, 200, { version });
        if (!Number.isInteger(data.version) || data.version !== version) {
          throw new RequestError(409, "تغيّرت الإجابة في جلسة أخرى. انسخ عملك ثم أعد فتح الواجب.", "answer_conflict");
        }
        // Re-read after streaming the body so a concurrently closed task stays closed.
        const latest = db.prepare("SELECT closed,due_at FROM assignments WHERE id=?").get(assignment.id);
        if (latest.closed || (latest.due_at && Date.parse(latest.due_at) <= Date.now())) {
          throw new RequestError(409, "انتهى استقبال الأجوبة لهذا الواجب. احتفظ بنسخة من عملك.", "submissions_closed");
        }
        const written = db.prepare(`INSERT INTO submissions(assignment_id,student_id,answer,submitted_at,version)
          SELECT ?,?,?,?,1 WHERE EXISTS (
            SELECT 1 FROM assignments WHERE id=? AND closed=0 AND (due_at='' OR due_at>?)
          )
          ON CONFLICT(assignment_id,student_id) DO UPDATE SET answer=excluded.answer,
          submitted_at=excluded.submitted_at,score=NULL,feedback='',version=submissions.version+1
          WHERE submissions.version=?`)
          .run(assignment.id, user.id, answer, new Date().toISOString(),
            assignment.id, new Date().toISOString(), data.version);
        if (!written.changes) throw new RequestError(409, "تغيّر الواجب أو الجواب. انسخ عملك ثم أعد فتح الواجب.", "assignment_changed");
        return json(res, 200, { version: version + 1 });
      }
      if (operation === "grade" && user.role === "teacher") {
        const feedback = field(data, "feedback", 4000, true);
        if (!Number.isInteger(data.student_id) || !Number.isInteger(data.version) ||
            !Number.isInteger(data.score) || data.score < 0 || data.score > 20) {
          throw new RequestError(400, "أدخل نقطة صحيحة من 0 إلى 20.", "invalid_score");
        }
        const current = db.prepare("SELECT * FROM submissions WHERE assignment_id=? AND student_id=?").get(assignment.id, data.student_id);
        if (!current) throw new RequestError(404, "لم يتم تسليم إجابة.", "submission_unavailable");
        if (current.version !== data.version) {
          if (current.version === data.version + 1 && current.score === data.score && current.feedback === feedback) {
            return json(res, 200, { version: current.version });
          }
          throw new RequestError(409, "تغيّرت الإجابة أو النقطة. أعد فتح الواجب للاطلاع على آخر نسخة.", "grade_conflict");
        }
        const written = db.prepare("UPDATE submissions SET score=?,feedback=?,version=version+1 WHERE assignment_id=? AND student_id=? AND version=?")
          .run(data.score, feedback, assignment.id, data.student_id, data.version);
        if (!written.changes) throw new RequestError(409, "تغيّرت الإجابة. أعد فتح الواجب قبل التصحيح.", "answer_changed");
        return json(res, 200, { version: data.version + 1 });
      }
      throw new RequestError(403, "هذه العملية غير متاحة لحسابك.", "forbidden");
    }
    const lessonRoute = /^\/api\/academy\/lessons\/(\d+)(\/complete)?$/.exec(route);
    if (lessonRoute) {
      const lesson = db.prepare("SELECT * FROM lessons WHERE id=?").get(lessonRoute[1]);
      if (!lesson || !(user.role === "teacher" ? lesson.teacher_id === user.id : lesson.published)) {
        throw new RequestError(404, "الدرس غير متاح.", "lesson_unavailable");
      }
      if (method === "GET" && !lessonRoute[2]) {
        const completion = db.prepare("SELECT completed_at FROM progress WHERE user_id=? AND lesson_id=?").get(user.id, lesson.id);
        return json(res, 200, { ...lesson, completed_at: completion?.completed_at || null });
      }
      if (method === "POST" && lessonRoute[2] && user.role === "student") {
        db.prepare("INSERT INTO progress VALUES (?,?,?) ON CONFLICT DO NOTHING").run(user.id, lesson.id, new Date(now).toISOString());
        return json(res, 200, { ok: true });
      }
      if (method === "PUT" && !lessonRoute[2] && user.role === "teacher") {
        const values = lessonValues(await readJson(req));
        if (!session.get(tokenHash, Date.now())) throw new RequestError(401, "يرجى تسجيل الدخول مجدداً.", "login_again");
        db.prepare(`UPDATE lessons SET title=?,subject=?,summary=?,body=?,resource=?,published=? WHERE id=? AND teacher_id=?`)
          .run(...values, lesson.id, user.id);
        return json(res, 200, { id: lesson.id });
      }
      throw new RequestError(403, "هذه العملية غير متاحة لحسابك.", "forbidden");
    }
    if (route === "/api/academy/lessons" && method === "POST") {
      if (user.role !== "teacher") throw new RequestError(403, "النشر متاح للأستاذ.", "lesson_teacher_only");
      const values = lessonValues(await readJson(req));
      if (!session.get(tokenHash, Date.now())) throw new RequestError(401, "يرجى تسجيل الدخول مجدداً.", "login_again");
      const result = db.prepare(`INSERT INTO lessons(teacher_id,title,subject,summary,body,resource,published) VALUES (?,?,?,?,?,?,?)`).run(user.id, ...values);
      return json(res, 201, { id: result.lastInsertRowid });
    }
    const classRoute = /^\/api\/academy\/classes\/(\d+)$/.exec(route);
    if ((classRoute && ["PUT", "DELETE"].includes(method)) || (route === "/api/academy/classes" && method === "POST")) {
      if (user.role !== "teacher") throw new RequestError(403, "برمجة الحصص متاحة للأستاذ.", "class_teacher_only");
      if (classRoute && !db.prepare("SELECT id FROM classes WHERE id=? AND teacher_id=?").get(classRoute[1], user.id)) {
        throw new RequestError(404, "الحصة غير متاحة.", "class_unavailable");
      }
      if (method === "DELETE") {
        db.prepare("DELETE FROM classes WHERE id=? AND teacher_id=?").run(classRoute[1], user.id);
        return json(res, 200, { ok: true });
      }
      const data = await readJson(req);
      const title = field(data, "title", 120);
      const startsAt = field(data, "starts_at", 30);
      const parsed = new Date(startsAt);
      const duration = Number(data.duration);
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(startsAt) ||
          Number.isNaN(parsed.getTime()) || parsed.toISOString() !== startsAt || parsed.getTime() <= now ||
          !Number.isInteger(duration) || duration < 15 || duration > 240) {
        throw new RequestError(400, "اختر موعداً مستقبلياً ومدة بين 15 و240 دقيقة.", "invalid_class");
      }
      const meeting = secureUrl(field(data, "meeting_url", 1000));
      if (!session.get(tokenHash, Date.now())) throw new RequestError(401, "يرجى تسجيل الدخول مجدداً.", "login_again");
      if (method === "PUT") {
        db.prepare("UPDATE classes SET title=?,starts_at=?,duration=?,meeting_url=? WHERE id=? AND teacher_id=?")
          .run(title, startsAt, duration, meeting, classRoute[1], user.id);
        return json(res, 200, { id: Number(classRoute[1]) });
      }
      const result = db.prepare("INSERT INTO classes(teacher_id,title,starts_at,duration,meeting_url) VALUES (?,?,?,?,?)")
        .run(user.id, title, startsAt, duration, meeting);
      return json(res, 201, { id: result.lastInsertRowid });
    }
    throw new RequestError(404, "الصفحة غير متاحة.", "page_unavailable");
  }

  return async (req, res, url) => {
    try {
      await handle(req, res, url);
    } catch (error) {
      if (error instanceof RequestError) return json(res, error.status, { error: error.message, code: error.code });
      console.error("Academy request failed:", error.code || error.name);
      if (!res.headersSent && !res.destroyed) json(res, 500, { error: "حدث خطأ. حاول مجدداً بعد قليل.", code: "internal_error" });
    }
  };
}

function lessonValues(data) {
  return [
    field(data, "title", 120), field(data, "subject", 60), field(data, "summary", 280),
    field(data, "body", 12000), secureUrl(field(data, "resource", 1000, true)), data.published === true ? 1 : 0,
  ];
}

module.exports = { createAcademyApi };
