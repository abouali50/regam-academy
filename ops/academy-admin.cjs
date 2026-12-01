"use strict";

const { backup } = require("node:sqlite");
const { readFileSync, mkdtempSync, mkdirSync, rmSync, linkSync, chmodSync, existsSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");
const { openAcademy, databasePath, saveUser } = require("../academy-db.cjs");

process.umask(0o077);

async function snapshot(source, target, clearSessions = false) {
  if ([target, target + "-wal", target + "-shm"].some((file) => existsSync(file))) {
    throw new Error("The target database already exists. Choose an unused path.");
  }
  const parent = dirname(target);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const directory = mkdtempSync(join(parent, ".regam-"));
  const temporary = join(directory, "copy.sqlite");
  try {
    const existing = openAcademy(source, { readOnly: true });
    try {
      await backup(existing, temporary);
    } finally {
      existing.close();
    }
    const copy = openAcademy(temporary, { readOnly: !clearSessions });
    try {
      if (copy.prepare("PRAGMA quick_check").get().quick_check !== "ok") throw new Error("Backup integrity check failed.");
      for (const table of ["users", "sessions", "lessons", "progress", "classes", "login_attempts", "assignments", "submissions"]) {
        if (!copy.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) {
          throw new Error("Missing Academy tables.");
        }
      }
      if (clearSessions) copy.exec("DELETE FROM sessions; DELETE FROM login_attempts; PRAGMA wal_checkpoint(TRUNCATE);");
    } finally {
      copy.close();
    }
    chmodSync(temporary, 0o600);
    linkSync(temporary, target);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

async function main() {
  const [command, first, second, third] = process.argv.slice(2);
  const file = databasePath();
  if (command === "user" && first && second && third) {
    if (process.stdin.isTTY) throw new Error("Pipe the password on stdin. See DEPLOIEMENT.md.");
    const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
    const db = openAcademy(file);
    try {
      await saveUser(db, { role: first, email: second, name: third, password });
    } finally {
      db.close();
    }
    console.log("Account saved. Previous sessions were revoked.");
  } else if (command === "backup" && first) {
    await snapshot(file, resolve(first));
    console.log("Backup created:", resolve(first));
  } else if (command === "restore" && first && second) {
    await snapshot(resolve(first), resolve(second), true);
    console.log("Restored to a new path:", resolve(second));
  } else {
    throw new Error("Usage: academy-admin.cjs user ROLE EMAIL NAME | backup FILE | restore BACKUP NEW_FILE");
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
