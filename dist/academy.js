"use strict";

const $ = (id) => document.getElementById(id);
const apiRoot = "/api/academy";
const dateLabel = new Intl.DateTimeFormat("ar-MA", { dateStyle: "medium", timeStyle: "short" });
let user = null;
let activeLesson = 0;
let editingLesson = 0;
let editingClass = 0;
let dashboardVersion = 0;

async function api(path, method = "GET", data) {
  const response = await fetch(apiRoot + path, {
    method, headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 401 && user) {
      message("انتهت الجلسة. انسخ النص الذي تعمل عليه ثم سجّل الدخول في نافذة أخرى.", $("status"), true);
      throw new Error("انتهت الجلسة. احتفظ بنسخة من النص وسجّل الدخول في نافذة أخرى ثم حاول مجدداً.");
    }
    throw new Error(value.error || "حدث خطأ. حاول مجدداً.");
  }
  return value;
}

function make(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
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
  target.textContent = text;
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
    message((error instanceof TypeError || error.name === "TimeoutError") ? "تعذر الاتصال. تحقق من الشبكة ثم حاول مجدداً." : error.message, target, true);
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
  $("hero-context").textContent = !user ? "التعلّم عن بعد" : user.role === "teacher" ? "فضاء الأستاذ" : "فضاء التلميذ";
  $("hero-title").textContent = user ? "مرحباً، " + user.name : "تعلّم اليوم. تقدّم كل يوم.";
  $("hero-description").textContent = !user ? "دروس الرياضيات، حصص مباشرة وواجبات مصحّحة. مسار تعلّم يجمعك بأستاذك."
    : user.role === "teacher" ? "انشر الدروس، برمج الحصص وتابع أجوبة المتعلمين." : "دروسك، واجباتك وتقدّمك في فضاء واحد.";
  $("hero-action").href = user ? "#dashboard" : "#login-panel";
  $("hero-action").firstChild.textContent = user ? "فضاء التعلّم " : "دخول إلى حسابي ";
  $("lessons").replaceChildren();
  $("classes").replaceChildren();
  $("assignments").replaceChildren();
  $("assignment-count").textContent = "";
  $("lesson-count").textContent = "";
  $("desk-summary").textContent = "";
  if (user) {
    $("assignment-help").textContent = user.role === "teacher" ? "واجباتك وأجوبة المتعلمين. النقطة من 0 إلى 20." : "سلّم إجابتك وتابع تصحيح الأستاذ. يمكنك تعديلها خلال فترة استقبال الأجوبة.";
    $("assignments").append(make("p", "empty", "جار تحميل الواجبات…"));
    $("lessons").append(make("p", "empty", "جار تحميل الدروس…"));
    $("classes").append(make("p", "empty", "جار تحميل المواعيد…"));
  } else {
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  }
}

function renderLessons(lessons) {
  const isTeacher = user.role === "teacher";
  $("lesson-count").textContent = lessons.length.toLocaleString("ar-MA");
  const completed = lessons.filter((lesson) => lesson.completed_at).length;
  $("desk-summary").textContent = isTeacher
    ? "الدروس المنشورة: " + lessons.filter((lesson) => lesson.published).length
    : "الدروس المكتملة: " + completed + " من " + lessons.length;
  const entries = lessons.map((lesson) => {
    const card = make("article", "entry");
    const badges = make("div", "badges");
    const subject = make("span", "badge", lesson.subject);
    subject.dir = "auto";
    badges.append(subject);
    if (isTeacher || lesson.completed_at) {
      const done = isTeacher ? lesson.published : lesson.completed_at;
      badges.append(make("span", done ? "badge done" : "badge", isTeacher ? (done ? "منشور" : "مسودّة") : "مكتمل"));
    }
    const title = make("h4", "", lesson.title);
    const summary = make("p", "caption", lesson.summary);
    title.dir = summary.dir = "auto";
    const actions = make("div", "actions");
    actions.append(action("فتح الدرس", () => openLesson(lesson.id)));
    if (isTeacher) actions.append(action("تعديل", () => openEditor(lesson.id)));
    card.append(badges, title, summary, actions);
    return card;
  });
  $("lessons").replaceChildren(...(entries.length ? entries : [make("p", "empty", isTeacher ? "أضف أول درس عبر زر «درس جديد»." : "ستظهر الدروس هنا عندما ينشرها الأستاذ.")]));
}

function renderClasses(classes) {
  const isTeacher = user.role === "teacher";
  const now = Date.now();
  const entries = classes.filter((item) => isTeacher || Date.parse(item.starts_at) + item.duration * 60000 >= now).map((item) => {
    const card = make("article", "entry");
    const title = make("h4", "", item.title);
    title.dir = "auto";
    const time = make("time", "caption", dateLabel.format(new Date(item.starts_at)) + " · " + item.duration + " دقيقة");
    time.dateTime = item.starts_at;
    const actions = make("div", "actions");
    actions.append(externalLink("رابط الحصة ↗", item.meeting_url));
    if (isTeacher) {
      if (Date.parse(item.starts_at) > now) actions.append(action("تعديل", () => editClass(item)));
      if (Date.parse(item.starts_at) <= now) actions.append(make("span", "badge", "فات موعد البداية"));
    }
    card.append(title, time, actions);
    return card;
  });
  $("classes").replaceChildren(...(entries.length ? entries : [make("p", "empty", isTeacher ? "برمج حصة ليظهر موعدها هنا." : "لا توجد حصص مبرمجة حالياً.")]));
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
    $("lessons").replaceChildren(action("إعادة تحميل الفضاء", refreshDashboard));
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
  message(lesson.completed_at ? "هذا الدرس مسجّل كمكتمل." : "", $("lesson-message"));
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
  $("edit-lesson-title").textContent = id ? "تعديل الدرس" : "درس جديد";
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
  $("edit-class-title").textContent = item ? "تعديل الحصة" : "برمجة حصة";
  $("cancel-class").hidden = !item;
  $("cancel-class").textContent = "إلغاء الحصة";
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
    message(error.message, $("status"), true);
  }
});

submit("lesson-form", async (formData, form) => {
  await api(editingLesson ? "/lessons/" + editingLesson : "/lessons", editingLesson ? "PUT" : "POST", {
    ...formData, published: form.elements.published.checked,
  });
  $("edit-lesson").close();
  await refreshDashboard();
  message(form.elements.published.checked ? "تم نشر الدرس." : "تم حفظ مسودّة الدرس.");
});

submit("class-form", async (formData) => {
  const local = new Date(formData.starts_at);
  if (!Number.isFinite(local.getTime())) throw new Error("اختر تاريخاً وساعة صالحين.");
  await api(editingClass ? "/classes/" + editingClass : "/classes", editingClass ? "PUT" : "POST", {
    ...formData, starts_at: local.toISOString(),
  });
  $("edit-class").close();
  await refreshDashboard();
  message("تم حفظ موعد الحصة.");
});

$("complete-lesson").addEventListener("click", (event) => perform(event.currentTarget, async () => {
  await api("/lessons/" + activeLesson + "/complete", "POST");
  $("complete-lesson").hidden = true;
  message("تم حفظ تقدّمك.", $("lesson-message"));
  try {
    await refreshDashboard();
  } catch (error) {
    message(error.message, $("status"), true);
  }
}, $("lesson-message")));

$("cancel-class").addEventListener("click", (event) => {
  const button = event.currentTarget;
  if (button.textContent === "إلغاء الحصة") {
    button.textContent = "تأكيد إلغاء الحصة";
    return;
  }
  perform(button, async () => {
    await api("/classes/" + editingClass, "DELETE");
    $("edit-class").close();
    await refreshDashboard();
    message("تم إلغاء الحصة.");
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
    message("تعذر الاتصال بالمنصة. حدّث الصفحة وحاول مجدداً.", $("status"), true);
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
  message(invalid.type === "email" ? "أدخل بريداً إلكترونياً صالحاً." :
    invalid.validity.tooShort ? "كلمة السر تحتاج إلى 12 حرفاً على الأقل." :
    invalid.type === "number" ? "أدخل نقطة صحيحة من 0 إلى 20." :
    "راجع هذه الخانة وأكمل المعلومات المطلوبة.", feedback, true);
  invalid.focus();
  return false;
}

$("show-password").addEventListener("click", () => {
  const field = $("login-password");
  const show = field.type === "password";
  field.type = show ? "text" : "password";
  $("show-password").textContent = show ? "إخفاء كلمة السر" : "إظهار كلمة السر";
  $("show-password").setAttribute("aria-pressed", String(show));
});

function renderAssignments(assignments) {
  $("assignment-count").textContent = assignments.length.toLocaleString("ar-MA");
  const teacher = user.role === "teacher";
  const cards = assignments.map((item) => {
    const card = make("article", "entry");
    const title = make("h4", "", item.title);
    title.dir = "auto";
    const closed = item.closed || Boolean(item.due_at && Date.parse(item.due_at) <= Date.now());
    const badge = make("span", "badge", closed ? "انتهى الاستقبال" : "مفتوح");
    const text = teacher
      ? "الأجوبة المسلّمة: " + item.submitted_count + " · المصحّحة: " + item.graded_count
      : item.score !== null && item.score !== undefined ? "نقطتك: " + item.score + " / 20"
      : item.submitted_at ? "تم التسليم · في انتظار التصحيح" : "في انتظار إجابتك";
    const date = make("span", "caption due-date", item.due_at ? "آخر أجل: " + dateLabel.format(new Date(item.due_at)) : "دون أجل محدد");
    const actions = make("div", "actions");
    actions.append(action(teacher ? "الأجوبة والتصحيح" : "فتح الواجب", () => openAssignment(item.id)));
    card.append(badge, title, make("p", "caption", text), date, actions);
    return card;
  });
  $("assignments").replaceChildren(...(cards.length ? cards : [make("p", "empty", teacher ? "أنشئ أول واجب عبر زر «واجب جديد»." : "ستظهر الواجبات هنا عند نشرها من الأستاذ.")]));
}

function localForm(id) {
  const form = make("form");
  form.id = id;
  form.noValidate = true;
  return form;
}

function inputField(label, name, value, { type = "text", rows, required = true, maxLength, min, max } = {}) {
  const wrapper = make("label", "", label);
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
  $("assignment-deadline").textContent = assignment.due_at ? "آخر أجل: " + dateLabel.format(new Date(assignment.due_at)) : "دون أجل محدد";
  const content = $("assignment-content");
  content.replaceChildren();
  const closed = assignment.closed || Boolean(assignment.due_at && Date.parse(assignment.due_at) <= Date.now());
  if (user.role === "teacher") {
    const status = action(assignment.closed ? "فتح استقبال الأجوبة" : "إغلاق استقبال الأجوبة", async () => {
      await api("/assignments/" + id + "/status", "POST", { closed: !assignment.closed });
      assignment.closed = !assignment.closed;
      status.textContent = assignment.closed ? "فتح استقبال الأجوبة" : "إغلاق استقبال الأجوبة";
      await refreshDashboard();
    });
    content.append(status);
    if (!assignment.submissions.length) content.append(make("p", "empty", "لم يتم تسليم أجوبة بعد."));
    for (const submission of assignment.submissions) {
      const card = make("article", "grade-card");
      card.append(make("h3", "", submission.student_name),
        make("p", "caption", "تم التسليم: " + dateLabel.format(new Date(submission.submitted_at))),
        make("p", "answer-text", submission.answer));
      const form = localForm("grade-" + submission.student_id);
      form.append(inputField("النقطة من 20", "score", submission.score, { type: "number", min: 0, max: 20 }),
        inputField("ملاحظات التصحيح (اختيارية)", "feedback", submission.feedback, { rows: 3, maxLength: 4000, required: false }));
      const saved = make("p", "notice");
      saved.hidden = true;
      saved.role = "status";
      form.append(saved);
      onSave(form, "حفظ التصحيح", async (data) => {
        const result = await api("/assignments/" + id + "/grade", "POST", {
          score: Number(data.score), feedback: data.feedback, version: submission.version, student_id: submission.student_id,
        });
        submission.version = result.version;
        markSaved(form);
        message("تم حفظ التصحيح.", saved);
        try { await refreshDashboard(); } catch (error) { message(error.message, $("status"), true); }
      });
      markSaved(form);
      card.append(form);
      content.append(card);
    }
  } else {
    const submission = assignment.submissions[0];
    if (submission?.score !== null && submission?.score !== undefined) {
      const grade = make("div", "grade-result");
      grade.append(make("strong", "", "نقطتك: " + submission.score + " / 20"), make("p", "", submission.feedback || "تم تصحيح الواجب."));
      content.append(grade);
    }
    const form = localForm("answer-form");
    const label = inputField("إجابتك", "answer", submission?.answer, { rows: 7, maxLength: 12000 });
    form.append(label);
    if (closed) {
      label.querySelector("textarea").readOnly = true;
      form.append(make("p", "notice", "انتهى استقبال الأجوبة لهذا الواجب."));
    } else {
      if (submission?.score !== null && submission?.score !== undefined) {
        form.append(make("p", "caption", "تعديل الإجابة يعيدها إلى الأستاذ لتصحيح جديد."));
      }
      onSave(form, submission ? "حفظ الإجابة المعدّلة" : "تسليم الإجابة", async (data) => {
        await api("/assignments/" + id + "/submit", "POST", { answer: data.answer, version: submission?.version || 0 });
        dialog.close();
        await refreshDashboard();
        message("تم تسليم إجابتك للأستاذ.");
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
  const dueAt = data.due_at ? new Date(data.due_at).toISOString() : "";
  await api("/assignments", "POST", { ...data, due_at: dueAt, request_id: assignmentRequest });
  $("new-assignment-dialog").close();
  await refreshDashboard();
  message("تم نشر الواجب للمتعلمين.");
});
