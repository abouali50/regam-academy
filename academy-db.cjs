"use strict";

const { DatabaseSync } = require("node:sqlite");
const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { mkdirSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { promisify } = require("node:util");

const derive = promisify(scrypt);
const databasePath = () => resolve(process.env.REGAM_DB || "data/academy.sqlite");

function openAcademy(file = databasePath(), { readOnly = false } = {}) {
  if (file !== ":memory:" && !readOnly) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { timeout: 5000, readOnly });
  if (readOnly) return db;
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('teacher','student'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, subject TEXT NOT NULL, summary TEXT NOT NULL, body TEXT NOT NULL,
      resource TEXT NOT NULL, published INTEGER NOT NULL CHECK(published IN (0,1))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS progress (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
      completed_at TEXT NOT NULL, PRIMARY KEY(user_id, lesson_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, starts_at TEXT NOT NULL, duration INTEGER NOT NULL, meeting_url TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL, instructions TEXT NOT NULL, due_at TEXT NOT NULL,
      closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1)),
      request_id TEXT NOT NULL, UNIQUE(teacher_id, request_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS submissions (
      assignment_id INTEGER NOT NULL REFERENCES assignments(id),
      student_id INTEGER NOT NULL REFERENCES users(id), answer TEXT NOT NULL,
      submitted_at TEXT NOT NULL, score INTEGER CHECK(score BETWEEN 0 AND 20),
      feedback TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(assignment_id, student_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS login_attempts (
      address TEXT PRIMARY KEY NOT NULL, hits INTEGER NOT NULL, expires INTEGER NOT NULL
    ) STRICT;
  `);
  return db;
}

function normalizeEmail(value) {
  if (typeof value !== "string") return "";
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
}

const validPassword = (value) => typeof value === "string" && value.length >= 12 && value.length <= 128;

async function encodePassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64);
  return salt + ":" + key.toString("hex");
}

async function verifyPassword(password, record) {
  const [salt, hash] = record.split(":");
  const key = await derive(password, salt, 64);
  return timingSafeEqual(key, Buffer.from(hash, "hex"));
}

async function saveUser(db, { name, email, role, password }) {
  const normalized = normalizeEmail(email);
  if (!normalized || !name?.trim() || name.trim().length > 100 || !["teacher", "student"].includes(role) || !validPassword(password)) {
    throw new Error("Enter a name, valid email, teacher or student role, and a 12–128 character password.");
  }
  const encoded = await encodePassword(password);
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`
      INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)
      ON CONFLICT(email) DO UPDATE SET name=excluded.name,password=excluded.password
      WHERE users.role=excluded.role
    `).run(name.trim(), normalized, encoded, role);
    if (db.prepare("SELECT role FROM users WHERE email=?").get(normalized).role !== role) {
      throw new Error("That email already belongs to an account with a different role.");
    }
    db.prepare("DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE email=?)").run(normalized);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

module.exports = { openAcademy, databasePath, normalizeEmail, validPassword, verifyPassword, saveUser };
