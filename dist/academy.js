"use strict";

const $ = (id) => document.getElementById(id);
const apiRoot = "/api/academy";
const I18n = globalThis.AcademyI18n;
const tr = I18n.ref;
const setText = I18n.setText;
I18n.initialize();
setText($("library-description"), tr("library.description", () => ({ lessons: I18n.number(25), exercises: I18n.number(75) })));

class LocalizedError extends Error {
  constructor(translation) {
    super(I18n.translate(translation.key, translation.values));
    this.translation = translation;
  }
}
function errorMessage(error) {
  if (error.translation) return error.translation;
  if (error instanceof TypeError || error.name === "TimeoutError") return tr("error.network");
  return error.message || tr("error.internal_error");
}
let user = null;
let activeLesson = 0;
let editingLesson = 0;
let editingClass = 0;
let confirmingClassCancellation = false;
let dashboardVersion = 0;

async function api(path, method = "GET", data) {
  const response = await fetch(apiRoot + path, {
    method, headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  let value;
  try { value = await response.json(); }
  catch { throw new LocalizedError(tr("error.invalid_response", { status: response.status })); }
  if (!response.ok) {
    if (response.status === 401 && user) {
      message(tr("error.session_notice"), $("status"), true);
      throw new LocalizedError(tr("error.session_expired"));
    }
    throw new LocalizedError(I18n.apiError(value, response.status));
  }
  return value;
}

function make(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) setText(node, value);
  return node;
}

function action(label, run, style = "outline") {
  const button = make("button", "button " + style, label);
  button.type = "button";
  button.addEventListener("click", () => perform(button, run));
  return button;
}

function externalLink(label, href) {
  const link = make("a", "button outline", label);
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function message(text, target = $("status"), error = false) {
  setText(target, text);
  target.hidden = !text;
  target.classList.toggle("error", error);
}

async function perform(control, work, feedback = $("status")) {
  message("", feedback);
  control.disabled = true;
  control.setAttribute("aria-busy", "true");
  try {
    await work();
  } catch (error) {
    const target = feedback.closest("dialog") && !feedback.closest("dialog").open ? $("status") : feedback;
    message(errorMessage(error), target, true);
  } finally {
    control.disabled = false;
    control.removeAttribute("aria-busy");
  }
}

function displayUser(account) {
  user = account;
  dashboardVersion += 1;
  $("logout").hidden = !user;
  $("login-panel").hidden = Boolean(user);
  $("dashboard").hidden = !user;
  $("teacher-actions").hidden = user?.role !== "teacher";
  setText($("hero-context"), !user ? tr("hero.context") : user.role === "teacher" ? tr("hero.teacher") : tr("hero.student"));
  setText($("hero-title"), user ? tr("hero.welcome", { name: "\u2068" + user.name + "\u2069" }) : tr("hero.title"));
  setText($("hero-description"), !user ? tr("hero.description")
    : user.role === "teacher" ? tr("hero.teacherDescription") : tr("hero.studentDescription"));
  $("hero-action").href = user ? "#dashboard" : "#login-panel";
  setText($("hero-action-label"), user ? tr("hero.dashboard") : tr("hero.login"));
  $("lessons").replaceChildren();
  $("classes").replaceChildren();
  $("assignments").replaceChildren();
  setText($("assignment-count"), "");
  setText($("lesson-count"), "");
  setText($("desk-summary"), "");
  if (user) {
    setText($("assignment-help"), user.role === "teacher" ? tr("dashboard.teacherHelp") : tr("dashboard.studentHelp"));
    $("assignments").append(make("p", "empty", tr("dashboard.loadingAssignments")));
    $("lessons").append(make("p", "empty", tr("dashboard.loadingLessons")));
    $("classes").append(make("p", "empty", tr("dashboard.loadingClasses")));
  } else {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  }
}

function renderLessons(lessons) {
  const isTeacher = user.role === "teacher";
  setText($("lesson-count"), tr("count", () => ({ count: I18n.number(lessons.length) })));
  const completed = lessons.filter((lesson) => lesson.completed_at).length;
  setText($("desk-summary"), isTeacher
    ? tr("dashboard.published", () => ({ count: I18n.number(lessons.filter((lesson) => lesson.published).length) }))
    : tr("dashboard.completed", () => ({ completed: I18n.number(completed), total: I18n.number(lessons.length) })));
  const entries = lessons.map((lesson) => {
    const card = make("article", "entry");
    const badges = make("div", "badges");
    const subject = make("span", "badge", lesson.subject);
    subject.dir = "auto";
    badges.append(subject);
    if (isTeacher || lesson.completed_at) {
      const done = isTeacher ? lesson.published : lesson.completed_at;
      badges.append(make("span", done ? "badge done" : "badge", isTeacher ? (done ? tr("lesson.published") : tr("lesson.draft")) : tr("lesson.completed")));
    }
    const title = make("h4", "", lesson.title);
    const summary = make("p", "caption", lesson.summary);
    title.dir = summary.dir = "auto";
    const actions = make("div", "actions");
    actions.append(action(tr("lesson.open"), () => openLesson(lesson.id)));
    if (isTeacher) actions.append(action(tr("edit"), () => openEditor(lesson.id)));
    card.append(badges, title, summary, actions);
    return card;
  });
  $("lessons").replaceChildren(...(entries.length ? entries : [make("p", "empty", isTeacher ? tr("lesson.emptyTeacher") : tr("lesson.emptyStudent"))]));
}

function renderClasses(classes) {
  const isTeacher = user.role === "teacher";
  const now = Date.now();
  const entries = classes.filter((item) => isTeacher || Date.parse(item.starts_at) + item.duration * 60000 >= now).map((item) => {
    const card = make("article", "entry");
    const title = make("h4", "", item.title);
    title.dir = "auto";
    const time = make("time", "caption", tr("class.time", () => ({ date: I18n.date(item.starts_at), minutes: I18n.number(item.duration) })));
    time.dateTime = item.starts_at;
    const actions = make("div", "actions");
    actions.append(externalLink(tr("class.link"), item.meeting_url));
    if (isTeacher) {
      if (Date.parse(item.starts_at) > now) actions.append(action(tr("edit"), () => editClass(item)));
      if (Date.parse(item.starts_at) <= now) actions.append(make("span", "badge", tr("class.past")));
    }
    card.append(title, time, actions);
    return card;
  });
  $("classes").replaceChildren(...(entries.length ? entries : [make("p", "empty", isTeacher ? tr("class.emptyTeacher") : tr("class.emptyStudent"))]));
}

async function refreshDashboard() {
  const version = ++dashboardVersion;
  try {
    const data = await api("/dashboard");
    if (version !== dashboardVersion || !user) return;
    renderLessons(data.lessons);
    renderClasses(data.classes);
    renderAssignments(data.assignments || []);
  } catch (error) {
    if (version !== dashboardVersion || !user) throw error;
    $("lessons").replaceChildren(action(tr("dashboard.retry"), refreshDashboard));
    $("classes").replaceChildren();
    $("assignments").replaceChildren();
    throw error;
  }
}

async function openLesson(id) {
  const lesson = await api("/lessons/" + id);
  if (!user) return;
  activeLesson = id;
  $("lesson-title").textContent = lesson.title;
  $("lesson-title").dir = "auto";
  $("lesson-subject").textContent = lesson.subject;
  $("lesson-body").textContent = lesson.body;
  const resource = $("lesson-resource");
  resource.hidden = !lesson.resource;
  if (lesson.resource) resource.href = lesson.resource;
  else resource.removeAttribute("href");
  $("complete-lesson").hidden = user.role !== "student" || Boolean(lesson.completed_at);
  message(lesson.completed_at ? tr("lesson.alreadyCompleted") : "", $("lesson-message"));
  $("lesson-dialog").showModal();
  $("lesson-title").focus();
}

async function openEditor(id = 0) {
  const form = $("lesson-form");
  const lesson = id ? await api("/lessons/" + id) : null;
  if (user?.role !== "teacher") return;
  editingLesson = id;
  form.reset();
  message("", form.querySelector(".local-error"));
  if (lesson) {
    for (const name of ["title", "subject", "summary", "body", "resource"]) form.elements[name].value = lesson[name];
    form.elements.published.checked = Boolean(lesson.published);
  }
  setText($("edit-lesson-title"), id ? tr("lesson.edit") : tr("lesson.new"));
  markSaved(form);
  $("edit-lesson").showModal();
}

function editClass(item) {
  const form = $("class-form");
  editingClass = item?.id || 0;
  form.reset();
  message("", form.querySelector(".local-error"));
  if (item) {
    const date = new Date(item.starts_at);
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    form.elements.title.value = item.title;
    form.elements.starts_at.value = local.toISOString().slice(0, 16);
    form.elements.duration.value = item.duration;
    form.elements.meeting_url.value = item.meeting_url;
  }
  setText($("edit-class-title"), item ? tr("class.edit") : tr("class.schedule"));
  $("cancel-class").hidden = !item;
  confirmingClassCancellation = false;
  setText($("cancel-class"), tr("class.cancel"));
  markSaved(form);
  $("edit-class").showModal();
}

function submit(id, run) {
  const form = $(id);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (event.submitter.disabled || !validateForm(form)) return;
    perform(event.submitter, () => run(Object.fromEntries(new FormData(form)), form), form.querySelector(".local-error"));
  });
}

submit("login-form", async (formData, form) => {
  const data = await api("/login", "POST", formData);
  form.reset();
  displayUser(data.user);
  $("desk-title").focus();
  try {
    await refreshDashboard();
  } catch (error) {
    message(errorMessage(error), $("status"), true);
  }
});

submit("lesson-form", async (formData, form) => {
  await api(editingLesson ? "/lessons/" + editingLesson : "/lessons", editingLesson ? "PUT" : "POST", {
    ...formData, published: form.elements.published.checked,
  });
  $("edit-lesson").close();
  await refreshDashboard();
  message(form.elements.published.checked ? tr("lesson.publishedNotice") : tr("lesson.draftSaved"));
});

submit("class-form", async (formData) => {
  const local = new Date(formData.starts_at);
  if (!Number.isFinite(local.getTime())) throw new LocalizedError(tr("validation.date"));
  await api(editingClass ? "/classes/" + editingClass : "/classes", editingClass ? "PUT" : "POST", {
    ...formData, starts_at: local.toISOString(),
  });
  $("edit-class").close();
  await refreshDashboard();
  message(tr("class.saved"));
});

$("complete-lesson").addEventListener("click", (event) => perform(event.currentTarget, async () => {
  await api("/lessons/" + activeLesson + "/complete", "POST");
  $("complete-lesson").hidden = true;
  message(tr("lesson.progressSaved"), $("lesson-message"));
  try {
    await refreshDashboard();
  } catch (error) {
    message(errorMessage(error), $("status"), true);
  }
}, $("lesson-message")));

$("cancel-class").addEventListener("click", (event) => {
  const button = event.currentTarget;
  if (!confirmingClassCancellation) {
    confirmingClassCancellation = true;
    setText(button, tr("class.confirmCancel"));
    return;
  }
  perform(button, async () => {
    await api("/classes/" + editingClass, "DELETE");
    $("edit-class").close();
    await refreshDashboard();
    message(tr("class.cancelled"));
  }, $("class-form").querySelector(".local-error"));
});

$("logout").addEventListener("click", (event) => perform(event.currentTarget, async () => {
  await api("/logout", "POST");
  displayUser(null);
  $("login-form").elements.email.focus();
}));
$("new-lesson").addEventListener("click", (event) => perform(event.currentTarget, () => openEditor()));
$("new-class").addEventListener("click", () => editClass());
document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => requestClose(button.closest("dialog"))));

(async function initialize() {
  try {
    const data = await api("/session");
    displayUser(data.user);
    if (user) await refreshDashboard();
  } catch (error) {
    if (!user) displayUser(null);
    message(errorMessage(error), $("status"), true);
  }
})();

const savedForms = new WeakMap();
let pendingClose = null;
let assignmentRequest = "";
let assignmentGeneration = 0;

function formSnapshot(form) {
  return JSON.stringify([...new FormData(form)]);
}

function markSaved(form) {
  savedForms.set(form, formSnapshot(form));
}

function hasEdits(dialog) {
  return [...dialog.querySelectorAll("form")].some((form) => savedForms.has(form) && savedForms.get(form) !== formSnapshot(form));
}

function requestClose(dialog) {
  if (!hasEdits(dialog)) return dialog.close();
  pendingClose = dialog;
  $("discard-dialog").showModal();
  $("keep-editing").focus();
}

document.querySelectorAll("dialog:not(#discard-dialog)").forEach((dialog) => {
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    requestClose(dialog);
  });
});
$("keep-editing").addEventListener("click", () => $("discard-dialog").close());
$("discard-edits").addEventListener("click", () => {
  $("discard-dialog").close();
  pendingClose?.close();
  pendingClose = null;
});
window.addEventListener("beforeunload", (event) => {
  if ([...document.querySelectorAll("dialog[open]")].some(hasEdits)) event.preventDefault();
});

function validateForm(form) {
  const feedback = form.querySelector(".local-error");
  const fields = [...form.elements].filter((control) => control.willValidate);
  fields.forEach((field) => {
    field.removeAttribute("aria-invalid");
    field.removeAttribute("aria-describedby");
  });
  const invalid = fields.find((field) => !field.checkValidity());
  if (!invalid) return true;
  const feedbackId = feedback.id || "error-" + form.id;
  feedback.id = feedbackId;
  invalid.setAttribute("aria-invalid", "true");
  invalid.setAttribute("aria-describedby", feedbackId);
  message(invalid.type === "email" ? tr("validation.email") :
    invalid.validity.tooShort ? tr("validation.password") :
    invalid.name === "duration" ? tr("validation.duration") :
    invalid.type === "number" ? tr("error.invalid_score") :
    tr("validation.field"), feedback, true);
  invalid.focus();
  return false;
}

$("show-password").addEventListener("click", () => {
  const field = $("login-password");
  const show = field.type === "password";
  field.type = show ? "text" : "password";
  setText($("show-password"), show ? tr("login.hidePassword") : tr("login.showPassword"));
  $("show-password").setAttribute("aria-pressed", String(show));
});

function renderAssignments(assignments) {
  setText($("assignment-count"), tr("count", () => ({ count: I18n.number(assignments.length) })));
  const teacher = user.role === "teacher";
  const cards = assignments.map((item) => {
    const card = make("article", "entry");
    const title = make("h4", "", item.title);
    title.dir = "auto";
    const closed = item.closed || Boolean(item.due_at && Date.parse(item.due_at) <= Date.now());
    const badge = make("span", "badge", closed ? tr("assignment.closed") : tr("assignment.open"));
    const text = teacher
      ? tr("assignment.stats", () => ({ submitted: I18n.number(item.submitted_count), graded: I18n.number(item.graded_count) }))
      : item.score !== null && item.score !== undefined ? tr("assignment.score", () => ({ score: I18n.number(item.score), maximum: I18n.number(20) }))
      : item.submitted_at ? tr("assignment.awaitingGrade") : tr("assignment.awaitingAnswer");
    const date = make("span", "caption due-date", item.due_at ? tr("assignment.deadline", () => ({ date: I18n.date(item.due_at) })) : tr("assignment.noDeadline"));
    const actions = make("div", "actions");
    actions.append(action(teacher ? tr("assignment.review") : tr("assignment.view"), () => openAssignment(item.id)));
    card.append(badge, title, make("p", "caption", text), date, actions);
    return card;
  });
  $("assignments").replaceChildren(...(cards.length ? cards : [make("p", "empty", teacher ? tr("assignment.emptyTeacher") : tr("assignment.emptyStudent"))]));
}

function localForm(id) {
  const form = make("form");
  form.id = id;
  form.noValidate = true;
  return form;
}

function inputField(label, name, value, { type = "text", rows, required = true, maxLength, min, max } = {}) {
  const wrapper = make("label");
  wrapper.append(make("span", "", label));
  const input = make(rows ? "textarea" : "input");
  input.name = name;
  input.value = value ?? "";
  input.dir = "auto";
  input.required = required;
  if (rows) input.rows = rows;
  else input.type = type;
  if (maxLength) input.maxLength = maxLength;
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  wrapper.append(input);
  return wrapper;
}

function formError(form) {
  const message = make("p", "notice local-error");
  message.hidden = true;
  message.role = "alert";
  form.append(message);
  return message;
}

function onSave(form, label, run) {
  const error = formError(form);
  const button = make("button", "button solid", label);
  button.type = "submit";
  form.append(button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (button.disabled || !validateForm(form)) return;
    perform(button, () => run(Object.fromEntries(new FormData(form))), error);
  });
}

async function openAssignment(id) {
  const generation = ++assignmentGeneration;
  const assignment = await api("/assignments/" + id);
  if (!user || generation !== assignmentGeneration) return;
  const dialog = $("assignment-dialog");
  $("assignment-title").textContent = assignment.title;
  $("assignment-title").dir = "auto";
  $("assignment-instructions").textContent = assignment.instructions;
  setText($("assignment-deadline"), assignment.due_at ? tr("assignment.deadline", () => ({ date: I18n.date(assignment.due_at) })) : tr("assignment.noDeadline"));
  const content = $("assignment-content");
  content.replaceChildren();
  const closed = assignment.closed || Boolean(assignment.due_at && Date.parse(assignment.due_at) <= Date.now());
  if (user.role === "teacher") {
    const status = action(assignment.closed ? tr("assignment.reopen") : tr("assignment.close"), async () => {
      await api("/assignments/" + id + "/status", "POST", { closed: !assignment.closed });
      assignment.closed = !assignment.closed;
      setText(status, assignment.closed ? tr("assignment.reopen") : tr("assignment.close"));
      await refreshDashboard();
    });
    content.append(status);
    if (!assignment.submissions.length) content.append(make("p", "empty", tr("assignment.noSubmissions")));
    for (const submission of assignment.submissions) {
      const card = make("article", "grade-card");
      card.append(make("h3", "", submission.student_name),
        make("p", "caption", tr("assignment.submittedAt", () => ({ date: I18n.date(submission.submitted_at) }))),
        make("p", "answer-text", submission.answer));
      card.querySelector("h3").dir = "auto";
      card.querySelector(".answer-text").dir = "auto";
      const form = localForm("grade-" + submission.student_id);
      form.append(inputField(tr("assignment.gradeLabel"), "score", submission.score, { type: "number", min: 0, max: 20 }),
        inputField(tr("assignment.feedback"), "feedback", submission.feedback, { rows: 3, maxLength: 4000, required: false }));
      const saved = make("p", "notice");
      saved.hidden = true;
      saved.role = "status";
      form.append(saved);
      onSave(form, tr("assignment.saveGrade"), async (data) => {
        const result = await api("/assignments/" + id + "/grade", "POST", {
          score: Number(data.score), feedback: data.feedback, version: submission.version, student_id: submission.student_id,
        });
        submission.version = result.version;
        markSaved(form);
        message(tr("assignment.gradeSaved"), saved);
        try { await refreshDashboard(); } catch (error) { message(errorMessage(error), $("status"), true); }
      });
      markSaved(form);
      card.append(form);
      content.append(card);
    }
  } else {
    const submission = assignment.submissions[0];
    if (submission?.score !== null && submission?.score !== undefined) {
      const grade = make("div", "grade-result");
      grade.append(make("strong", "", tr("assignment.score", () => ({ score: I18n.number(submission.score), maximum: I18n.number(20) }))), make("p", "", submission.feedback || tr("assignment.graded")));
      grade.querySelector("p").dir = "auto";
      content.append(grade);
    }
    const form = localForm("answer-form");
    const label = inputField(tr("assignment.answer"), "answer", submission?.answer, { rows: 7, maxLength: 12000 });
    form.append(label);
    if (closed) {
      label.querySelector("textarea").readOnly = true;
      form.append(make("p", "notice", tr("assignment.closedNotice")));
    } else {
      if (submission?.score !== null && submission?.score !== undefined) {
        form.append(make("p", "caption", tr("assignment.editNotice")));
      }
      onSave(form, submission ? tr("assignment.saveAnswer") : tr("assignment.submitAnswer"), async (data) => {
        await api("/assignments/" + id + "/submit", "POST", { answer: data.answer, version: submission?.version || 0 });
        dialog.close();
        await refreshDashboard();
        message(tr("assignment.submitted"));
      });
    }
    markSaved(form);
    content.append(form);
  }
  if (!dialog.open) dialog.showModal();
  $("assignment-title").focus();
}

$("new-assignment").addEventListener("click", () => {
  const form = $("assignment-form");
  form.reset();
  assignmentRequest = crypto.randomUUID();
  message("", form.querySelector(".local-error"));
  markSaved(form);
  $("new-assignment-dialog").showModal();
});
submit("assignment-form", async (data) => {
  if (data.due_at && !Number.isFinite(new Date(data.due_at).getTime())) throw new LocalizedError(tr("validation.date"));
  const dueAt = data.due_at ? new Date(data.due_at).toISOString() : "";
  await api("/assignments", "POST", { ...data, due_at: dueAt, request_id: assignmentRequest });
  $("new-assignment-dialog").close();
  await refreshDashboard();
  message(tr("assignment.published"));
});
