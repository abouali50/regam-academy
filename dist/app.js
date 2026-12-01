(function () {
  "use strict";
  const C = RoomCore,
    $ = (id) => document.getElementById(id),
    KEY = "regam-genius-room-v2";
  const links = {
    gpt: "https://chatgpt.com/",
    claude: "https://claude.ai/",
    gemini: "https://gemini.google.com/",
  };
  const reviewRoles = {
    gpt: "الاقتراح والخطة",
    claude: "مراجعة الاقتراح",
    gemini: "مراجعة خفيفة",
  };
  let data = {
      version: 2,
      missions: [],
      active: "",
      context: "",
      repo: "",
      newDraft: "",
      newMode: "duo-gemini",
    },
    lastSaved = "",
    conflicted = false,
    storageFailed = false,
    returnFocus = null,
    toastTimer;
  function current() {
    return data.missions.find((m) => m.id === data.active);
  }
  function toast(text) {
    $("toast").textContent = text;
    $("toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 4500);
  }
  function field(id, text = "") {
    const out = $(id + "-error");
    out.textContent = text;
    const input = $(
      { task: "box", reply: "reply", note: "note", project: "repo" }[id],
    );
    input.setAttribute("aria-invalid", String(!!text));
    if (text) input.focus();
  }
  function save() {
    if (conflicted || storageFailed) return;
    try {
      lastSaved = JSON.stringify(data);
      localStorage.setItem(KEY, lastSaved);
    } catch {
      storageFailed = true;
      $("storage-error").hidden = false;
      $("storage-error").textContent =
        "الحفظ المحلي ما خدمش. صدّر المهمة أو النسخة الاحتياطية باش تبقى عندك.";
    }
  }
  function ensureWritable() {
    if (conflicted)
      throw new Error("تاب آخر بدّل السجل. صدّر خدمتك وعاود حمّل الصفحة.");
  }
  function update(event) {
    ensureWritable();
    const m = current();
    if (!m) throw new Error("بدا مهمة أولا.");
    const next = C.transition(m, event);
    data.missions = data.missions.map((x) => (x.id === m.id ? next : x));
    save();
    render();
  }
  function node(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function renderText(root, text) {
    root.replaceChildren();
    String(text)
      .split("```")
      .forEach((part, i) => {
        if (!part.trim()) return;
        const n = node(
          i % 2 ? "pre" : "p",
          "",
          i % 2 ? part.replace(/^[\w+-]*\n/, "") : part.trim(),
        );
        n.dir = i % 2 ? "ltr" : "auto";
        root.append(n);
      });
  }
  function openDialog(id) {
    returnFocus = document.activeElement;
    $(id).showModal();
  }
  function closeDialog(d) {
    d.close();
    if (returnFocus?.isConnected && returnFocus.getClientRects().length)
      returnFocus.focus();
    else $("room-title").focus();
  }
  for (const d of document.querySelectorAll("dialog")) {
    d.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeDialog(d);
    });
    for (const b of d.querySelectorAll(".close-dialog"))
      b.addEventListener("click", () => closeDialog(d));
  }
  function agentRole(id, mode) {
    return (
      (["duo", "duo-gemini"].includes(mode) && reviewRoles[id]) || C.AGENTS[id].role
    );
  }
  function renderSeats(m, mode, order) {
    const active = m?.state === "decision" ? "ceo" : C.activeSeat(m);
    const seats = $("seats");
    seats.replaceChildren();
    seats.style.setProperty("--seat-count", order.length + 1);
    for (const id of ["ceo", ...order]) {
      const a = C.AGENTS[id];
      const s = node("div", "seat " + id + (id === active ? " busy" : ""));
      s.dataset.seat = id;
      const mono = node("span", "mono", a.mono),
        who = node("div", "who");
      who.append(
        node("span", "name", a.name),
        node("span", "role", agentRole(id, mode)),
      );
      if (id === active) {
        who.append(node(
          "span",
          "state",
          m?.paused ? "موقوف مؤقتا" : "عليه الدور دابا",
        ));
      }
      s.append(mono, who);
      seats.append(s);
    }
  }
  function renderBoard(m, mode, order) {
    $("mission-state").textContent = !m
      ? "ما بداتش"
      : m.paused
        ? "موقوفة"
        : {
            waiting: "خدامة بالنقل اليدوي",
            decision: "كتسنى قرارك",
            approved: "موافق عليها",
          }[m.state];
    $("mission").hidden = !m;
    $("mission").textContent = m ? "الجولة " + (m.rounds + 1) : "";
    $("stages").replaceChildren();
    const active = C.activeSeat(m);
    const roundSeats = m ? C.seats(m) : order;
    for (const [index, id] of [...order, "ceo"].entries()) {
      let done = false;
      if (m) {
        done =
          id === "ceo"
            ? m.state === "approved"
            : m.outputs.some(
                (o) =>
                  o.seat === id &&
                  (!roundSeats.includes(id) || o.round === m.rounds),
              );
      }
      const doing =
        m && (active === id || (id === "ceo" && m.state === "decision"));
      const li = node(
        "li",
        "stage " + id + (doing ? " doing" : "") + (done ? " done" : ""),
      );
      if (doing) li.setAttribute("aria-current", "step");
      li.append(node("span", "stage-num", String(index + 1).padStart(2, "0")));
      const label = node("span", "stage-label");
      label.append(
        node("b", "", id === "ceo" ? "القرار" : agentRole(id, mode)),
        node("small", "", C.AGENTS[id].name),
      );
      li.append(
        label,
        node(
          "span",
          "pill",
          done
            ? "سالا"
            : doing
              ? m.paused
                ? "موقوف"
                : "عليه الدور"
              : "",
        ),
      );
      $("stages").append(li);
    }
    $("gate").hidden = m?.state !== "decision";
    $("gateHint").textContent = m
      ? (order.length === 1 ? "جواب فردي بلا مراجعة مستقلة. " : "") +
        "باقي " +
        (C.MAX_ROUNDS - m.rounds) +
        " جولات تعديل."
      : "";
    $("revise").disabled = conflicted || !m || m.rounds >= C.MAX_ROUNDS;
    $("approve").disabled = conflicted;
    $("note").value = m?.draft || "";
  }
  function renderWorkflow(m) {
    const mode = m?.mode ?? $("target").value;
    const order = C.seats({ mode, rounds: 0 });
    renderSeats(m, mode, order);
    renderBoard(m, mode, order);
  }
  function renderLog(m) {
    $("log").replaceChildren();
    if (!m) return;
    const intro = node("article", "msg ceo"),
      a = node("span", "mono", "P"),
      bubble = node("div", "bubble");
    bubble.append(node("div", "meta", "Pro · CEO · المهمة"));
    const body = node("div", "body");
    renderText(body, m.title);
    bubble.append(body);
    intro.append(a, bubble);
    $("log").append(intro);
    const events = [
      ...m.outputs.map((o) => ({ ...o, kind: "reply" })),
      ...m.decisions.map((d) => ({ ...d, kind: "decision" })),
    ].sort((a, b) => a.round - b.round || (a.kind === b.kind ? 0 : a.kind === "decision" ? 1 : -1));
    for (const e of events) {
      const role = e.kind === "reply" ? e.seat : "ceo",
        row = node("article", "msg " + role),
        bub = node("div", "bubble"),
        meta = node("div", "meta");
      meta.append(
        node("strong", "", C.AGENTS[role].name),
        node(
          "span",
          "",
          e.kind === "reply" ? "نقل يدوي · الهوية ما متحققش منها" : "قرار CEO",
        ),
        node("span", "", `جولة ${e.round + 1}`),
      );
      const time = node(
        "time",
        "",
        new Date(e.at).toLocaleTimeString("ar-MA", {
          timeZone: "Africa/Casablanca",
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
      time.dateTime = new Date(e.at).toISOString();
      meta.append(time);
      const b = node("div", "body");
      renderText(
        b,
        e.kind === "reply"
          ? e.text
          : (e.verdict === "approved"
              ? "موافق على هاد النسخة. "
              : "طلب تعديل. ") + e.note,
      );
      bub.append(meta, b);
      row.append(node("span", "mono", C.AGENTS[role].mono), bub);
      $("log").append(row);
    }
  }
  function renderHistory() {
    const h = $("history");
    const query = $("mission-search").value.trim().toLocaleLowerCase("ar-MA");
    const matches = data.missions.filter((m) =>
      m.title.toLocaleLowerCase("ar-MA").includes(query),
    );
    h.replaceChildren();
    $("mission-count").textContent = data.missions.length;
    $("history-search").hidden = !data.missions.length;
    $("clear-search").hidden = !$("mission-search").value;
    $("search-status").textContent = query ? `المهام اللي لقا البحث: ${matches.length}` : "";
    if (!data.missions.length)
      h.append(node("p", "hint", "المهام المسجلة غادي يبانوا هنا."));
    else if (!matches.length)
      h.append(node("p", "hint", "ما لقيناش مهمة بهاد الاسم."));
    for (const m of matches) {
      const b = node(
        "button",
        "history-item" + (m.id === data.active ? " selected" : ""),
      );
      b.type = "button";
      b.title = m.title;
      const title = node("span", "", m.title);
      title.dir = "auto";
      b.append(
        title,
        node(
          "small",
          "",
          m.state === "approved"
            ? "موافق عليها"
            : m.state === "decision"
              ? "عند CEO"
              : m.paused
                ? "موقوفة"
                : "جولة " + (m.rounds + 1),
        ),
      );
      if (m.id === data.active) b.setAttribute("aria-current", "true");
      b.addEventListener("click", () => {
        data.active = m.id;
        save();
        render();
        $("room-title").focus();
      });
      h.append(b);
    }
  }
  function render() {
    const m = current();
    document.title =
      (m ? m.title.slice(0, 40) + " · " : "") + "REGAM Genius Room";
    $("room-title").textContent = m ? m.title : "شنو غادي نبنيو اليوم؟";
    $("room-title").tabIndex = -1;
    $("empty").hidden = !!m;
    $("log").hidden = !m;
    $("composer").hidden = !!m;
    $("export").disabled = !m;
    $("handoff").hidden = !m || m.state !== "waiting" || m.paused;
    $("paused").hidden = !m?.paused;
    if (m && m.state === "waiting" && !m.paused) {
      const id = C.activeSeat(m);
      $("handoff").dataset.agent = id;
      $("handoff-step").textContent = `المرحلة ${m.step + 1} من ${C.seats(m).length}`;
      $("handoff-title").textContent = C.AGENTS[id].name;
      $("handoff-role").textContent = agentRole(id, m.mode);
      $("open-agent").href = links[id];
      $("open-agent").textContent = "فتح " + C.AGENTS[id].name + " ↗";
      $("copy-prompt").disabled = conflicted;
      try {
        $("generated").value = C.makePrompt(m);
      } catch (e) {
        $("generated").value = e.message;
        $("prompt-details").open = true;
        $("copy-prompt").disabled = true;
      }
      $("reply").value = m.responseDraft;
      $("save-reply").disabled = conflicted;
    }
    $("box").value = data.newDraft;
    $("target").value = data.newMode;
    $("send").disabled = conflicted;
    $("pause").disabled = conflicted;
    $("resume").disabled = conflicted;
    renderWorkflow(m);
    renderLog(m);
    renderHistory();
    if (data.repo) {
      $("repo-link").href = data.repo;
      $("vscode-link").href =
        "vscode://vscode.git/clone?url=" + encodeURIComponent(data.repo);
    }
    $("repo-links").hidden = !data.repo;
  }
  function newMission() {
    ensureWritable();
    data.active = "";
    save();
    render();
    $("box").focus();
  }
  $("new-mission").addEventListener("click", () => {
    try {
      newMission();
    } catch (e) {
      toast(e.message);
    }
  });
  $("target").addEventListener("change", () => {
    if (conflicted) return;
    data.newMode = $("target").value;
    save();
    renderWorkflow(current());
  });
  $("mission-search").addEventListener("input", (e) => {
    if (!e.isComposing) renderHistory();
  });
  $("mission-search").addEventListener("compositionend", renderHistory);
  $("clear-search").addEventListener("click", () => {
    $("mission-search").value = "";
    renderHistory();
    $("mission-search").focus();
  });
  $("composer").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      ensureWritable();
      if (data.missions.length >= C.MAX_MISSIONS)
        throw new Error(
          "وصلتي 50 مهمة. صدّر نسخة احتياطية قبل ما نزيدو تنظيم الأرشيف.",
        );
      const m = C.create(
        $("box").value,
        $("target").value,
        data.context +
          (data.repo ? "\nرابط مرجعي فقط، ماشي وصول للكود: " + data.repo : ""),
      );
      data.missions.unshift(m);
      data.active = m.id;
      data.newDraft = "";
      save();
      field("task");
      render();
      $("handoff-title").focus();
      toast("المهمة بدات. نسخ السؤال للـAI اللي عليه الدور.");
    } catch (err) {
      field("task", err.message);
    }
  });
  function saveDraft(input, apply, kind, max) {
    input.addEventListener("input", () => {
      try {
        if (input.value.trim()) C.safe(input.value, max);
        ensureWritable();
        apply(input.value);
        save();
        $(kind + "-error").textContent = "";
        input.setAttribute("aria-invalid", "false");
      } catch (e) {
        $(kind + "-error").textContent = e.message;
        input.setAttribute("aria-invalid", "true");
      }
    });
  }
  saveDraft($("box"), (v) => (data.newDraft = v), "task", 4000);
  saveDraft(
    $("reply"),
    (v) => {
      if (current()) current().responseDraft = v;
    },
    "reply",
    C.MAX_TEXT,
  );
  saveDraft(
    $("note"),
    (v) => {
      if (current()) current().draft = v;
    },
    "note",
    2000,
  );
  $("reply-form").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      update({
        type: "reply",
        seat: C.activeSeat(current()),
        text: $("reply").value,
      });
      $("prompt-details").open = false;
      field("reply");
      toast(
        current().state === "decision"
          ? "المراحل سالاو. دابا القرار ديالك."
          : "الجواب تسجّل. المرحلة الجاية واجدة.",
      );
      if (current().state === "decision") $("note").focus();
      else $("handoff-title").focus();
    } catch (err) {
      field("reply", err.message);
    }
  });
  $("copy-prompt").addEventListener("click", async () => {
    try {
      const text = C.makePrompt(current());
      C.safe(text, 90000);
      await navigator.clipboard.writeText(text);
      toast("السؤال تنسخ. فتح حسابك ولسقو تما.");
    } catch (e) {
      $("prompt-details").open = true;
      $("generated").focus();
      $("generated").select();
      toast("ما قدرناش ننسخو أوتوماتيكيا. نسخو من الخانة المفتوحة.");
    }
  });
  for (const [button, type] of [
    ["pause", "pause"],
    ["resume", "resume"],
  ])
    $(button).addEventListener("click", () => {
      try {
        update({ type });
        $(type === "pause" ? "paused-title" : "handoff-title").focus();
        toast(
          type === "pause"
            ? "المهمة موقوفة ومحفوظة."
            : "كمّلنا من نفس المرحلة.",
        );
      } catch (e) {
        toast(e.message);
      }
    });
  $("approve").addEventListener("click", () => openDialog("approve-dialog"));
  $("confirm-approve").addEventListener("click", () => {
    try {
      update({ type: "approve", note: $("note").value });
      closeDialog($("approve-dialog"));
      toast("الموافقة تسجلات. ما تبدّل حتى كود خارج المنصة.");
    } catch (e) {
      closeDialog($("approve-dialog"));
      field("note", e.message);
    }
  });
  $("revise").addEventListener("click", () => {
    try {
      const note = $("note").value;
      update({ type: "revise", note });
      $("prompt-details").open = false;
      field("note");
      $("handoff-title").focus();
      toast("طلب التعديل تسجّل. السؤال ديال الجولة الجديدة واجد.");
    } catch (e) {
      field("note", e.message);
    }
  });
  $("connections").addEventListener("click", () =>
    openDialog("security-dialog"),
  );
  $("project").addEventListener("click", () => {
    $("repo").value = data.repo;
    $("context").value = data.context;
    openDialog("project-dialog");
  });
  $("project-form").addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      ensureWritable();
      const repo = C.repoUrl($("repo").value.trim()),
        context = $("context").value.trim();
      if (context) C.safe(context, 9800);
      data.repo = repo;
      data.context = context;
      save();
      field("project");
      render();
      closeDialog($("project-dialog"));
      toast("السياق تحفّظ للمهام الجاية. سياق المهمة الحالية بقى كيف كان.");
    } catch (err) {
      field("project", err.message);
    }
  });
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = node("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $("export").addEventListener("click", () => {
    if (current())
      download(
        "REGAM-Mission.md",
        C.markdown(current()),
        "text/markdown;charset=utf-8",
      );
  });
  $("backup").addEventListener("click", () => {
    download(
      "REGAM-Genius-Room-Backup.json",
      JSON.stringify(data, null, 2),
      "application/json",
    );
    toast("النسخة فيها المحادثات والسياق. احتافظ بها عندك.");
  });
  $("import").addEventListener("change", async (e) => {
    try {
      ensureWritable();
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024)
        throw new Error("الملف كبير بزاف. الحد هو 8 MB.");
      const imported = C.restore(JSON.parse(await file.text()));
      ensureWritable();
      if (data.missions.length + imported.missions.length > C.MAX_MISSIONS)
        throw new Error("الاستيراد غادي يفوت حد 50 مهمة.");
      const copies = imported.missions.map((m) => {
        const copy = C.create(m.title, m.mode, m.context);
        for (const round of Array.from({ length: m.rounds + 1 }, (_, i) => i)) {
          for (const o of m.outputs.filter((x) => x.round === round))
            Object.assign(
              copy,
              C.transition(copy, { type: "reply", seat: o.seat, text: o.text }),
            );
          for (const d of m.decisions.filter(
            (x) => x.round === round && x.verdict === "changes",
          ))
            Object.assign(
              copy,
              C.transition(copy, { type: "revise", note: d.note }),
            );
        }
        copy.responseDraft = m.responseDraft;
        copy.draft = m.draft;
        copy.paused = m.paused && copy.state === "waiting";
        copy.title = "[مستورد] " + copy.title.slice(0, 3988);
        return copy;
      });
      data.missions.unshift(...copies);
      if (!data.context) data.context = imported.context;
      if (!data.repo) data.repo = imported.repo;
      if (!data.newDraft && imported.newDraft) {
        data.newDraft = imported.newDraft;
        data.newMode = imported.newMode;
      }
      data.active = copies[0]?.id || data.active;
      save();
      render();
      toast("المهام تزادو كنسخ. أي موافقة قديمة خاصك تأكدها من جديد.");
    } catch (err) {
      toast(err instanceof SyntaxError ? "الملف ماشي JSON صالح." : err.message);
    } finally {
      e.target.value = "";
    }
  });
  $("starter-project").addEventListener("click", () => {
    $("target").value = "duo-gemini";
    $("target").dispatchEvent(new Event("change"));
    $("box").value =
      "راجع REGAM Genius Room v0.4 للاستعمال الشخصي على Mac. أنا CEO، ChatGPT كيقترح، Claude كيراجع بالتفصيل، وGemini كيعطي مراجعة خفيفة. كننقل الأجوبة بين حساباتي بلا مفاتيح API. المطلوب خطة لأول تجربة، ثلاثة اختبارات بمعايير نجاح واضحة، وأهم إصلاح خاصنا نديروه من بعد.";
    $("box").dispatchEvent(new Event("input"));
    $("box").focus();
  });
  $("starter-code").addEventListener("click", () => {
    $("box").value =
      "بغيت نراجع الكود ديال المشروع قبل النشر. حدّد شنو خاصنا نعرفو، عطينا خطة إصلاح، ومن بعد مراجعة مستقلة والتيستات الضرورية.";
    $("box").dispatchEvent(new Event("input"));
    $("box").focus();
  });
  $("theme").addEventListener("click", () => {
    const dark =
      document.documentElement.dataset.theme === "dark" ||
      (!document.documentElement.dataset.theme &&
        matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    $("theme").setAttribute(
      "aria-label",
      dark ? "تفعيل المظهر الداكن" : "تفعيل المظهر الفاتح",
    );
    try {
      localStorage.setItem(KEY + "-theme", dark ? "light" : "dark");
    } catch {}
  });
  $("reload").addEventListener("click", () => location.reload());
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && e.newValue !== lastSaved) {
      conflicted = true;
      $("conflict-error").hidden = false;
      render();
    }
  });
  try {
    const theme = localStorage.getItem(KEY + "-theme");
    if (["light", "dark"].includes(theme))
      document.documentElement.dataset.theme = theme;
    const raw = localStorage.getItem(KEY);
    if (raw) {
      data = C.restore(JSON.parse(raw));
      lastSaved = raw;
    }
  } catch {
    storageFailed = true;
    $("storage-error").hidden = false;
    $("storage-error").textContent =
      "السجل المحلي ما قدرناش نقراوه. ما مسحنا والو. خدمتك الجديدة ما غاديش تعوّض القديمة، استعمل التصدير.";
  }
  render();
})();
