"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const i18n = require("../dist/academy-i18n.js");

const source = (path) => readFileSync(join(__dirname, "..", path), "utf8");
const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test("every interface key and API error has complete French, English and Arabic copy", () => {
  const keys = new Set([
    ...[...source("dist/academy.html").matchAll(/data-i18n(?:-aria-label|-placeholder)?="([^"]+)"/g)].map((match) => match[1]),
    ...[...source("dist/academy.js").matchAll(/\btr\("([^"]+)"/g)].map((match) => match[1]),
    ...[...source("academy-api.cjs").matchAll(/new RequestError\(\d+, "[^"]+", "([^"]+)"\)/g)].map((match) => "error." + match[1]),
  ]);
  assert.ok(keys.size > 140, "Check real forms, dashboard, notices and server errors");
  for (const key of keys) {
    for (const lang of ["ar", "fr", "en"]) {
      assert.equal(typeof i18n.catalogs[lang][key], "string", `${lang}: missing ${key}`);
      assert.ok(i18n.catalogs[lang][key].trim(), `${lang}: empty ${key}`);
      assert.deepEqual(placeholders(i18n.catalogs[lang][key]), placeholders(i18n.catalogs.ar[key]), `${lang}: missing values in ${key}`);
    }
  }
  for (const lang of ["fr", "en"]) {
    for (const [key, text] of Object.entries(i18n.catalogs[lang])) {
      assert.doesNotMatch(text, /[\u0600-\u06ff]/u, `${lang}: untranslated Arabic in ${key}`);
    }
  }
  assert.doesNotMatch(source("dist/academy.js"), /[\u0600-\u06ff]/u, "Runtime interface copy belongs in the catalogue");
});

test("API translation preserves individual failure causes, including older server responses", () => {
  const failures = [...source("academy-api.cjs").matchAll(/new RequestError\((\d+), "([^"]+)", "([^"]+)"\)/g)];
  for (const [, status, error, code] of failures) {
    const coded = i18n.apiError({ error, code }, Number(status));
    const legacy = i18n.apiError({ error }, Number(status));
    assert.equal(coded.key, "error." + code);
    assert.deepEqual(legacy, coded, `Legacy message must retain the cause: ${code}`);
  }
  i18n.setLanguage("fr");
  assert.match(i18n.translate(i18n.apiError({ code: "answer_conflict" }, 409).key), /autre session.*Copiez votre travail/u);
  assert.match(i18n.translate(i18n.apiError({ code: "submissions_closed" }, 409).key), /remises sont closes.*copie/u);
  assert.match(i18n.translate(i18n.apiError({ code: "invalid_credentials" }, 401).key), /adresse e-mail.*mot de passe/u);
  const unknown = i18n.apiError({ code: "new_server_problem", error: "Upstream unavailable" }, 503);
  const detail = i18n.translate(unknown.key, unknown.values);
  assert.match(detail, /503/);
  assert.match(detail, /Upstream unavailable/, "A future server error must keep its diagnostic detail");
  i18n.setLanguage("ar");
});

test("formatting changes with the locale without changing raw values", () => {
  const timestamp = "2026-12-01T10:36:00Z";
  const original = { name: "Mernissi درس", score: 17, timestamp };
  const before = JSON.stringify(original);
  const welcome = i18n.ref("hero.welcome", { name: original.name });
  i18n.setLanguage("fr");
  assert.equal(i18n.translate(welcome.key, welcome.values), "Bienvenue, Mernissi درس");
  assert.match(i18n.date(timestamp), /déc\./u);
  assert.match(i18n.number(1234.5), /1[\u202f\u00a0 ]234,5/u);
  i18n.setLanguage("en");
  assert.equal(i18n.translate(welcome.key, welcome.values), "Welcome, Mernissi درس");
  assert.match(i18n.date(timestamp), /Dec/u);
  assert.equal(i18n.number(1234.5), "1,234.5");
  assert.equal(JSON.stringify(original), before);
  assert.equal(i18n.setLanguage("xx"), false);
  assert.equal(i18n.language, "en");
  i18n.setLanguage("ar");
});

test("only interface descriptors are marked for later translation", () => {
  const node = {
    dataset: {}, textContent: "",
    removeAttribute(name) { if (name === "data-i18n") delete this.dataset.i18n; },
  };
  i18n.setLanguage("fr");
  i18n.setText(node, i18n.ref("assignment.gradeSaved"));
  assert.equal(node.dataset.i18n, "assignment.gradeSaved");
  assert.equal(node.textContent, "La correction a été enregistrée.");
  const answer = "تم حفظ التصحيح. Un texte saisi par l’élève.";
  i18n.setText(node, answer);
  assert.equal(node.dataset.i18n, undefined);
  assert.equal(node.textContent, answer);
  i18n.setLanguage("ar");
});
