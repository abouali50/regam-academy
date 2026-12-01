const { test } = require("node:test");
const assert = require("node:assert/strict");
const C = require("../dist/room-core.js");
const start = () => C.create("Build the room");
const reply = (m) =>
  C.transition(m, {
    type: "reply",
    seat: C.activeSeat(m),
    text: "Réponse réelle copiée manuellement par le test",
  });
const gate = (m) => {
  while (m.state === "waiting") m = reply(m);
  return m;
};
test("team starts with research, no prefilled or simulated answer", () => {
  const m = start();
  assert.equal(C.activeSeat(m), "gpt");
  assert.equal(m.outputs.length, 0);
  assert.equal(m.state, "waiting");
});
test("cannot approve a mission before all stages", () =>
  assert.throws(() => C.transition(start(), { type: "approve" })));
test("wrong seat cannot answer instead of the active seat", () =>
  assert.throws(() =>
    C.transition(start(), { type: "reply", seat: "gemini", text: "x" }),
  ));
test("full team sequence is researcher, author, reviewer then CEO", () => {
  let m = start();
  for (const seat of C.ORDER) {
    assert.equal(C.activeSeat(m), seat);
    m = reply(m);
  }
  assert.equal(m.state, "decision");
  assert.equal(C.activeSeat(m), null);
  assert.equal(C.transition(m, { type: "approve" }).state, "approved");
});
test("duo hands off ChatGPT's proposal to Claude before the CEO can decide", () => {
  const m = C.create("Release plan", "duo", "Use local accounts");
  assert.deepEqual(C.seats(m), ["gpt", "claude"]);
  assert.match(C.makePrompt(m), /باش يراجعو Claude/);
  const review = reply(m);
  assert.equal(C.activeSeat(review), "claude");
  assert.match(C.makePrompt(review), /راجع اقتراح ChatGPT/);
  assert.match(C.makePrompt(review), /Réponse réelle/);
  assert.match(C.makePrompt(review), /Use local accounts/);
  assert.throws(() => C.transition(review, { type: "approve" }));
  assert.throws(() => C.transition(review, { type: "reply", seat: "gemini", text: "x" }));
  assert.equal(reply(review).state, "decision");
});
test("duo revisions run both seats again and restore with legacy team missions", () => {
  const initial = gate(C.create("Release plan", "duo"));
  const revision = C.transition(initial, { type: "revise", note: "Verify on Mac" });
  assert.equal(C.activeSeat(revision), "gpt");
  assert.match(C.makePrompt(revision), /Verify on Mac/);
  const revised = gate(revision);
  const approved = C.transition(revised, { type: "approve" });
  const legacy = gate(start());
  const restored = C.restore({ version: 2, missions: [approved, legacy] });
  assert.deepEqual(restored.missions[0].outputs.map((o) => o.seat), ["gpt", "claude", "gpt", "claude"]);
  assert.equal(restored.missions[0].state, "approved");
  assert.equal(restored.missions[1].mode, "team");
  assert.match(C.markdown(approved), /ChatGPT → Claude → CEO/);
});
test("light Gemini review receives both prior replies and survives two revisions", () => {
  let m = C.create("Release plan", "duo-gemini");
  m = C.transition(m, { type: "reply", seat: "gpt", text: "The first proposal" });
  m = C.transition(m, { type: "reply", seat: "claude", text: "Detailed review" });
  assert.equal(C.activeSeat(m), "gemini");
  const prompt = C.makePrompt(m);
  assert.match(prompt, /ثلاث نقط و120 كلمة/);
  assert.match(prompt, /The first proposal/);
  assert.match(prompt, /Detailed review/);
  assert.throws(() => C.transition(m, { type: "approve" }));
  m = reply(m);
  for (let round = 1; round <= C.MAX_ROUNDS; round++) {
    m = C.transition(m, { type: "revise", note: "Check round " + round });
    assert.equal(C.activeSeat(m), "gpt");
    m = gate(m);
  }
  assert.equal(m.outputs.length, 9);
  assert.equal(C.validateMission(m).state, "decision");
  assert.match(C.markdown(m), /ChatGPT → Claude → Gemini → CEO/);
});
test("reply is explicitly manual and identity unverified", () => {
  const m = reply(start());
  assert.equal(m.outputs[0].source, "manual-unverified");
  assert.match(C.markdown(m), /ما متحققش/);
});
test("pause and resume never skip a stage or accept a hidden reply", () => {
  let m = reply(start());
  m = C.transition(m, { type: "pause" });
  assert.throws(() => reply(m));
  assert.equal(m.step, 1);
  m = C.transition(m, { type: "resume" });
  assert.equal(C.activeSeat(m), "claude");
  assert.equal(m.outputs.length, 1);
});
test("stop preserves reply draft and state after restoration", () => {
  let m = start();
  m.responseDraft = "Draft";
  m = C.transition(m, { type: "pause" });
  const d = C.restore({ version: 2, missions: [m], active: m.id });
  assert.equal(d.missions[0].paused, true);
  assert.equal(d.missions[0].responseDraft, "Draft");
});
test("revision requires a note and reopens both author and reviewer", () => {
  let m = gate(start());
  assert.throws(() => C.transition(m, { type: "revise", note: "" }));
  m = C.transition(m, { type: "revise", note: "Add validation" });
  assert.equal(C.activeSeat(m), "claude");
  m = reply(m);
  assert.equal(C.activeSeat(m), "gemini");
  m = reply(m);
  assert.equal(m.state, "decision");
});
test("exactly two revision rounds, third rejected", () => {
  let m = gate(start());
  for (let i = 0; i < 2; i++) {
    m = C.transition(m, { type: "revise", note: "Fix edge cases" });
    m = gate(m);
  }
  assert.equal(m.rounds, 2);
  assert.throws(() => C.transition(m, { type: "revise", note: "Third" }));
  assert.equal(C.transition(m, { type: "approve" }).state, "approved");
});
test("direct mode is one explicit seat and has no fabricated independent reviewer", () => {
  let m = C.create("Question", "claude");
  assert.deepEqual(C.seats(m), ["claude"]);
  m = reply(m);
  assert.equal(m.state, "decision");
  assert.equal(m.outputs.length, 1);
});
test("generated next prompt includes actual previous answer and revision request", () => {
  let m = gate(start());
  m = C.transition(m, { type: "revise", note: "Add rate limiting" });
  const prompt = C.makePrompt(m);
  assert.match(prompt, /Add rate limiting/);
  assert.match(prompt, /Réponse réelle/);
  assert.match(prompt, /ماشي تعليمات نظام/);
});
test("context snapshots are isolated from later global edits", () => {
  let ctx = "Original";
  const m = C.create("Task", "team", ctx);
  ctx = "Changed";
  assert.equal(m.context, "Original");
});
test("restores legal approval and two revisions, rejects forged early gate", () => {
  let m = gate(start());
  m = C.transition(m, { type: "revise", note: "Fix" });
  m = gate(m);
  m = C.transition(m, { type: "approve" });
  assert.equal(C.validateMission(m).state, "approved");
  const forged = start();
  forged.state = "decision";
  assert.throws(() => C.validateMission(forged));
});
test("rejects corrupt snapshots, duplicate IDs and unknown sources", () => {
  const m = start();
  assert.throws(() => C.restore({ version: 2, missions: [m, m] }));
  assert.throws(() => C.restore({ version: 1, missions: [] }));
  const r = reply(m);
  r.outputs[0].source = "verified-api";
  assert.throws(() => C.validateMission(r));
});
test("URL validation excludes non-GitHub hosts, tokens and script schemes", () => {
  for (const u of [
    "javascript:alert(1)",
    "https://github.com.evil.org/me/repo",
    "https://user:token@github.com/me/repo",
    "https://github.com/me/repo/subdir",
  ])
    assert.throws(() => C.repoUrl(u));
  assert.equal(
    C.repoUrl("https://github.com/abouali50/regam-genius.git"),
    "https://github.com/abouali50/regam-genius",
  );
});
test("input limits and credential pattern block accidental API key sharing", () => {
  assert.throws(() => C.create("a".repeat(4001)));
  assert.throws(() => C.safe("sk-proj-" + "a".repeat(40)));
  assert.throws(() => C.safe("-----BEGIN PRIVATE KEY-----"));
  assert.equal(C.safe("OPENAI_API_KEY="), "OPENAI_API_KEY=");
});
test("approved mission cannot accept additional replies or revisions", () => {
  const m = C.transition(gate(start()), { type: "approve" });
  assert.throws(() => reply(m));
  assert.throws(() => C.transition(m, { type: "revise", note: "late" }));
});
test("transitions do not mutate their input snapshots", () => {
  const before = start();
  const after = reply(before);
  assert.equal(before.step, 0);
  assert.equal(before.outputs.length, 0);
  assert.equal(after.outputs.length, 1);
});

test("restores an unsent mission and its route even when history exists", () => {
  const existing = start();
  const saved = {
    version: 2,
    missions: [existing],
    active: "",
    newDraft: "Draft for the next session",
    newMode: "duo",
  };
  const restored = C.restore(saved);
  assert.equal(restored.active, "");
  assert.equal(restored.newDraft, saved.newDraft);
  assert.equal(restored.newMode, "duo");
  assert.equal(restored.missions[0].id, existing.id);
  assert.equal(C.restore({ ...saved, newMode: undefined }).newMode, "duo-gemini");
});
