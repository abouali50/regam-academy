# REGAM Genius Room UX contract

Source: current user request to develop the upload without sharing secrets. Product evidence: uploaded README.md and HANDOFF.md. Preserve their CEO approval, maximum two revisions and distinct author/reviewer roles. Visual context: DESIGN.md. Account names and proposed repo names in the upload do not grant write authority.

| Capability     | Canonical owner            | Source of truth                   | Allowed variants                   | Verification         |
| -------------- | -------------------------- | --------------------------------- | ---------------------------------- | -------------------- |
| Select/Listbox | native select              | DESIGN.md                         | OS-owned popup                     | browser              |
| Form           | app.js field and safeDraft | this contract                     | mission, reply, note, project      | browser + core tests |
| Scrollbar      | styles.css global baseline | DESIGN.md                         | history geometry                   | browser              |
| Toast          | app.js toast               | this contract                     | info, recovery                     | browser              |
| CRUD           | room-core.js transitions   | uploaded workflow + this contract | create, read, reply, pause, decide | core tests + browser |

The UI uses Moroccan Arabic, RTL. External AI applications retain their own locale and account permissions. Dates use ar-MA, Africa/Casablanca. Native selects deliberately accept the OS-owned popup.

No inference endpoint, no external automated actions, no secret inputs. The existing Claude-host-only call and simulated models have been removed. Replies are copied manually and their identity is unverified. Manual mode is a deliberate new supported variant because the user asks not to disclose API credentials. Login-based CLI automation is documented as future architecture, not implemented.

Create mission → persisted local state → first pending handoff. Record reply → advance exactly one stage. Pause → preserve stage and draft. Resume → same stage. Decision → app-owned confirmation for approval, optional note. Revision requires a note and has a two-round limit. The default workflow routes ChatGPT as author, Claude as primary reviewer, and Gemini for a brief final review every round. The duo option omits the last review. The legacy team workflow assigns research to ChatGPT, implementation to Claude, and review to Gemini, with Claude and Gemini on revision. Direct mode has one seat. Imports add new copies and require fresh confirmation of historical approvals. Snapshots are replay-validated against the path chosen when the mission started.

Business-source mapping: no merge/deploy and two-round limit from uploaded HANDOFF.md; no secret sharing from current request; manual provenance from current implementation. External account tokens never enter the document. API authentication, a GitHub App and a VS Code extension remain future features requiring their own explicit setup. The current repository links are navigation, not OAuth integration.

Persist missions, safe drafts and context to localStorage, with explicit local-only copy and JSON backups. Project context snapshots are immutable per mission. If local storage is corrupt, preserve it and disable automatic overwrites. If another tab writes, stop saving and mutating, offer export and reload. Failed clipboard copy expands the selectable prompt. Import adds copies without replacing current tasks; malformed data is rejected. Exports contain history and project context and should be kept private by the user.

Native dialogs restore focus to the trigger. Input errors are textual, associated and focus the field. All model output and code render via textContent, never HTML. Local HTTP server binds to loopback, serves an explicit asset list and rejects foreign Host headers and writes. Hosted access uses the private Site boundary. CSP forbids frontend network connections.

Mission history supports an in-place title search, a clear control, and an announced result count. Selecting a result opens the mission. The unsent mission draft retains the selected route across reloads and backups.

## Academy v0.6

Business evidence is the delivered v0.5 API, its DEPLOIEMENT.md pilot scope, and the current request to continue development. The pilot exposes published lesson text, class links and homework prompts to every signed-in student. Only the owning teacher can read the submissions on an assignment. Students receive only their own answer, score and feedback. Academy-api.cjs enforces these boundaries.

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
| --- | --- | --- | --- | --- |
| Date | labeled datetime-local input | current account UI | OS-owned popup, device timezone | server date checks |
| Form | academy.js validateForm, inputField, submit/onSave | this contract | lesson, class, assignment, answer, correction | API tests, source inspection |
| Scrollbar | academy.css global baseline | DESIGN.md | system forced colors | static audit |
| Toast | academy.js message | current account UI | global status, field error, saved correction | source inspection |
| CRUD | academy-api.cjs | pilot scope above | publish, close, reopen, submit, grade | tests/assignments.test.cjs |
| Overlay | app-owned native dialog and requestClose | this contract | edit, read, discard edits | source inspection |

Homework creation retries use a teacher-scoped request_id. Student answer revisions increment a server version and clear their prior score and feedback. Grading increments the same version. Stale edits receive 409. Identical answer retries preserve the existing grade. A closed assignment or a passed deadline rejects changed answers after streaming the request body. Reopening removes the manual closure, while the deadline still applies.

The account interface uses classical Arabic, with dates shown in ar-MA and the device timezone. Prompts and answers accept mixed-direction text. New forms disable native validation popups and focus the first invalid field with a linked textual error. Fields preserve values on failed saves. An expired session preserves an open draft and instructs the user to sign in in another window, then retry.

Assignments return to the list after successful creation or answer submission. Grading stays in the correction card and refreshes its version. Closing an edited dialog offers app-owned discard confirmation. Failure messages stay within the open dialog. On page unload the browser's narrow beforeunload mechanism warns of unsaved edits.

The inherited library's completion and favorites remain browser-local. It has no account data access. The account's teacher-authored progress, answers and grades remain in SQLite.
