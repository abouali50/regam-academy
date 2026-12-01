#!/usr/bin/env python3
"""Exercise the translated account UI against a real, disposable Academy database.

Run with Python Playwright, Chromium, and Node 24 available. No live account or
server is used. REGAM_TEST_NODE and REGAM_TEST_CHROMIUM override the executables.
"""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlparse
from urllib.request import urlopen
from zoneinfo import ZoneInfo

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PASSWORD = "Academy browser fixture 2026"
LESSON = "Limites et continuité"
BODY = "Une limite ne dépend pas du nom de la variable.\nملاحظة كتبها الأستاذ."
ANSWER = "La limite vaut 2.\nهذا نص التلميذ الأصلي."
FEEDBACK = "Bonne justification. راجع الإشارة في السطر الأخير."


def form_data(page, form_id):
    return page.locator("#" + form_id).evaluate("form => [...new FormData(form)]")


def switch(page, lang):
    dialogs = page.locator("dialog[open]")
    scope = dialogs.last if dialogs.count() else page.locator("header")
    selector = scope.locator('select:has(option[value="fr"])').first
    expect(selector).to_be_visible()
    selector.select_option(lang)
    expect(page.locator("html")).to_have_attribute("lang", lang)
    expect(page.locator("html")).to_have_attribute("dir", "rtl" if lang == "ar" else "ltr")
    assert parse_qs(urlparse(page.url).query)["lang"] == [lang]


def keep_draft(page, form_id, languages):
    original = form_data(page, form_id)
    for language in languages:
        switch(page, language)
        assert form_data(page, form_id) == original, (form_id, language)


def login(page, email):
    expect(page.locator("#login-panel")).to_be_visible()
    page.locator('#login-form [name="email"]').fill(email)
    page.locator("#login-password").fill(PASSWORD)
    page.locator('#login-form [type="submit"]').click()
    expect(page.locator("#dashboard")).to_be_visible()


def session_cookie(context):
    return next(cookie["value"] for cookie in context.cookies() if cookie["name"] == "regam_dev_session")


def screenshot(page, directory, name):
    if directory:
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(directory / (name + ".png")), full_page=True)


def assert_width(page):
    dimensions = page.evaluate("({viewport: innerWidth, content: document.documentElement.scrollWidth})")
    assert dimensions["content"] <= dimensions["viewport"] + 1, dimensions


def run_browser(base, chromium, screenshots):
    failures = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=chromium, headless=True, args=["--no-sandbox"])
        teacher_context = browser.new_context(viewport={"width": 1440, "height": 1100}, locale="fr-FR", timezone_id="Africa/Casablanca")
        teacher = teacher_context.new_page()
        teacher.on("pageerror", lambda error: failures.append(str(error)))
        teacher.goto(base + "/academy?lang=fr&from=qa#login-panel")
        expect(teacher.locator("html")).to_have_attribute("lang", "fr")
        expect(teacher.locator("#login-title")).to_have_text("Connexion à votre compte")
        expect(teacher.locator("#login-panel")).to_be_visible()
        teacher.locator('#login-form [name="email"]').fill("teacher@example.test")
        teacher.locator("#login-password").fill("Incorrect fixture password")
        keep_draft(teacher, "login-form", ["en", "ar", "fr"])
        teacher.locator('#login-form [type="submit"]').click()
        error = teacher.locator("#login-form .local-error")
        expect(error).to_be_visible()
        assert not re.search(r"[\u0600-\u06ff]", error.inner_text()), error.inner_text()
        switch(teacher, "en")
        expect(error).to_contain_text(re.compile(r"email|password", re.I))
        switch(teacher, "fr")
        screenshot(teacher, screenshots, "login-fr")
        login(teacher, "teacher@example.test")
        expect(teacher.locator("#hero-title")).to_contain_text("Mernissi Test")
        assert teacher.locator("#hero-title").inner_text().translate({0x2068: None, 0x2069: None}) == "Bienvenue, Mernissi Test"
        expect(teacher.locator("#desk-summary")).to_contain_text("Cours publiés")
        cookie = session_cookie(teacher_context)
        assert urlparse(teacher.url).fragment == "login-panel"
        assert parse_qs(urlparse(teacher.url).query)["from"] == ["qa"]

        # A language choice alone must not count as an edit or require discarding.
        teacher.locator("#new-lesson").click()
        keep_draft(teacher, "lesson-form", ["en", "fr"])
        teacher.locator("#edit-lesson [data-close]").click()
        expect(teacher.locator("#edit-lesson")).not_to_be_visible()
        expect(teacher.locator("#discard-dialog")).not_to_be_visible()

        teacher.locator("#new-lesson").click()
        form = teacher.locator("#lesson-form")
        for field, value in {"title": LESSON, "subject": "Mathématiques", "summary": "Cours de révision, version originale.", "body": BODY, "resource": "https://example.test/limites"}.items():
            form.locator('[name="' + field + '"]').fill(value)
        form.locator('[name="published"]').check()
        keep_draft(teacher, "lesson-form", ["en", "ar", "fr"])
        teacher.locator("#edit-lesson [data-close]").click()
        expect(teacher.locator("#discard-dialog")).to_be_visible()
        expect(teacher.locator("#discard-title")).to_have_text("Fermer sans enregistrer ?")
        teacher.locator("#keep-editing").click()
        expect(form.locator('[name="body"]')).to_have_value(BODY)
        form.locator('[type="submit"]').click()
        expect(teacher.locator("#edit-lesson")).not_to_be_visible()
        expect(teacher.locator("#lessons h4")).to_have_text(LESSON)
        expect(teacher.locator("#desk-summary")).to_contain_text("1")

        teacher.locator("#new-class").click()
        class_form = teacher.locator("#class-form")
        start = (datetime.now(ZoneInfo("Africa/Casablanca")) + timedelta(days=7)).replace(second=0, microsecond=0)
        for field, value in {"title": "Révision du bac", "starts_at": start.strftime("%Y-%m-%dT%H:%M"), "duration": "45", "meeting_url": "https://meet.google.com/abc-defg-hij"}.items():
            class_form.locator('[name="' + field + '"]').fill(value)
        keep_draft(teacher, "class-form", ["en", "ar", "fr"])
        class_form.locator('[type="submit"]').click()
        expect(teacher.locator("#edit-class")).not_to_be_visible()
        expect(teacher.locator("#classes time")).to_contain_text("45 min")
        french_time = teacher.locator("#classes time").inner_text()
        switch(teacher, "en")
        english_time = teacher.locator("#classes time").inner_text()
        assert french_time != english_time, (french_time, english_time)

        # Confirmation must depend on state, not the translated button label.
        deletes = []
        teacher.on("request", lambda request: deletes.append(request.url) if request.method == "DELETE" else None)
        teacher.locator("#classes .actions button").click()
        switch(teacher, "fr")
        teacher.locator("#cancel-class").click()
        expect(teacher.locator("#cancel-class")).to_have_text("Confirmer l’annulation")
        switch(teacher, "en")
        expect(teacher.locator("#cancel-class")).to_have_text("Confirm cancellation")
        assert not deletes, deletes
        teacher.locator("#edit-class [data-close]").click()
        expect(teacher.locator("#edit-class")).not_to_be_visible()
        expect(teacher.locator("#classes h4")).to_have_text("Révision du bac")

        teacher.locator("#new-assignment").click()
        assignment_form = teacher.locator("#assignment-form")
        assignment_form.locator('[name="title"]').fill("Devoir sur les limites")
        assignment_form.locator('[name="instructions"]').fill("Justifiez la limite. هذا السؤال لا يترجم تلقائياً.")
        keep_draft(teacher, "assignment-form", ["fr", "ar", "en"])
        assignment_form.locator('[type="submit"]').click()
        expect(teacher.locator("#new-assignment-dialog")).not_to_be_visible()
        expect(teacher.locator("#assignments h4")).to_have_text("Devoir sur les limites")
        expect(teacher.locator("#assignments .due-date")).to_have_text("No deadline")
        assert session_cookie(teacher_context) == cookie
        for language in ["fr", "en", "ar"]:
            switch(teacher, language)
            screenshot(teacher, screenshots, "teacher-" + language)
            assert_width(teacher)

        # A separate browser context uses the actual student account and cookie.
        student_context = browser.new_context(viewport={"width": 1280, "height": 1000}, locale="en-GB", timezone_id="Africa/Casablanca")
        student = student_context.new_page()
        student.on("pageerror", lambda error: failures.append(str(error)))
        student.goto(base + "/academy?lang=en")
        login(student, "student@example.test")
        expect(student.locator("#hero-title")).to_contain_text("Student Test")
        assert student.locator("#hero-title").inner_text().translate({0x2068: None, 0x2069: None}) == "Welcome, Student Test"
        expect(student.locator("#teacher-actions")).not_to_be_visible()
        expect(student.locator("#lessons h4")).to_have_text(LESSON)
        student.locator("#lessons .actions button").first.click()
        expect(student.locator("#lesson-body")).to_have_text(BODY)
        switch(student, "fr")
        expect(student.locator("#lesson-title")).to_have_text(LESSON)
        expect(student.locator("#lesson-body")).to_have_text(BODY)
        student.locator("#complete-lesson").click()
        expect(student.locator("#complete-lesson")).not_to_be_visible()
        expect(student.locator("#lesson-message")).to_be_visible()
        student.locator("#lesson-dialog [data-close]").click()
        expect(student.locator("#desk-summary")).to_have_text("Cours terminés : 1 sur 1")

        student.locator("#assignments .actions button").click()
        student.locator('#answer-form [name="answer"]').fill(ANSWER)
        keep_draft(student, "answer-form", ["en", "ar", "fr"])
        student.locator('#answer-form [type="submit"]').click()
        expect(student.locator("#assignment-dialog")).not_to_be_visible()
        expect(student.locator("#assignments")).to_contain_text("En attente de correction")

        teacher.reload()
        expect(teacher.locator("#dashboard")).to_be_visible()
        expect(teacher.locator("html")).to_have_attribute("lang", "ar")
        switch(teacher, "fr")
        teacher.locator("#assignments .actions button").click()
        expect(teacher.locator(".answer-text")).to_have_text(ANSWER)
        grade_form = teacher.locator('#assignment-content form[id^="grade-"]')
        grade_id = grade_form.get_attribute("id")
        grade_form.locator('[name="score"]').fill("18")
        grade_form.locator('[name="feedback"]').fill(FEEDBACK)
        keep_draft(teacher, grade_id, ["en", "ar", "fr"])
        screenshot(teacher, screenshots, "marking-fr")
        grade_form.locator('[type="submit"]').click()
        expect(grade_form.locator('[role="status"]')).to_have_text("La correction a été enregistrée.")
        teacher.locator("#assignment-dialog [data-close]").click()
        expect(teacher.locator("#assignment-dialog")).not_to_be_visible()
        expect(teacher.locator("#discard-dialog")).not_to_be_visible()
        assert session_cookie(teacher_context) == cookie

        student.reload()
        expect(student.locator("#dashboard")).to_be_visible()
        switch(student, "en")
        expect(student.locator("#assignments")).to_contain_text("Your mark: 18 / 20")
        student.locator("#assignments .actions button").click()
        expect(student.locator(".grade-result p")).to_have_text(FEEDBACK)
        expect(student.locator('#answer-form [name="answer"]')).to_have_value(ANSWER)
        switch(student, "ar")
        expect(student.locator(".grade-result p")).to_have_text(FEEDBACK)
        student.locator("#assignment-dialog [data-close]").click()
        switch(student, "en")
        screenshot(student, screenshots, "student-en")

        # Persisted language survives a link without ?lang and an ordinary reload.
        teacher.goto(base + "/academy#dashboard")
        expect(teacher.locator("#dashboard")).to_be_visible()
        expect(teacher.locator("html")).to_have_attribute("lang", "fr")
        teacher.reload()
        expect(teacher.locator("html")).to_have_attribute("lang", "fr")
        assert session_cookie(teacher_context) == cookie

        teacher.set_viewport_size({"width": 390, "height": 844})
        for language in ["fr", "en", "ar"]:
            switch(teacher, language)
            assert_width(teacher)
            screenshot(teacher, screenshots, "mobile-" + language)
        teacher.locator("#new-lesson").click()
        switch(teacher, "fr")
        assert_width(teacher)
        screenshot(teacher, screenshots, "mobile-course-fr")
        teacher.locator("#edit-lesson [data-close]").click()

        fresh = browser.new_context()
        fresh_page = fresh.new_page()
        fresh_page.goto(base + "/academy")
        expect(fresh_page.locator("html")).to_have_attribute("lang", "ar")
        expect(fresh_page.locator("html")).to_have_attribute("dir", "rtl")
        fresh.close()

        # A browser with blocked storage still supports explicit language links.
        blocked = browser.new_context()
        blocked.add_init_script("Object.defineProperty(window, 'localStorage', {get() {throw new DOMException('Disabled', 'SecurityError')}})")
        blocked_page = blocked.new_page()
        blocked_page.on("pageerror", lambda error: failures.append(str(error)))
        blocked_page.goto(base + "/academy?lang=en")
        expect(blocked_page.locator("#login-title")).to_have_text("Sign in to your account")
        switch(blocked_page, "fr")
        expect(blocked_page.locator("#login-title")).to_have_text("Connexion à votre compte")
        blocked.close()

        teacher_context.close()
        student_context.close()
        browser.close()
    assert not failures, failures
    return {"result": "passed", "languages": ["ar", "fr", "en"], "flows": ["login and errors", "lesson publication", "live class scheduling", "assignment submission", "marking", "unsaved drafts", "session preservation", "language persistence", "mobile layout", "storage fallback"], "dates": {"fr": french_time, "en": english_time}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    node = os.environ.get("REGAM_TEST_NODE") or shutil.which("node")
    chromium = os.environ.get("REGAM_TEST_CHROMIUM") or shutil.which("chromium") or shutil.which("google-chrome")
    if not node or not chromium:
        raise SystemExit("Node 24 and Chromium are required.")
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix="regam-language-browser-") as temporary:
        directory = Path(temporary)
        environment = dict(os.environ, REGAM_DB=str(directory / "academy.sqlite"), REGAM_PORT=str(port))
        environment.pop("REGAM_ORIGIN", None)
        for role, name in [("teacher", "Mernissi Test"), ("student", "Student Test")]:
            subprocess.run([node, "ops/academy-admin.cjs", "user", role, role + "@example.test", name], input=PASSWORD + "\n", text=True, cwd=ROOT, env=environment, check=True, capture_output=True)
        with (directory / "server.log").open("w+") as log:
            process = subprocess.Popen([node, "server.cjs"], cwd=ROOT, env=environment, stdout=log, stderr=log)
            base = "http://127.0.0.1:" + str(port)
            try:
                for _ in range(100):
                    try:
                        with urlopen(base + "/healthz", timeout=1) as response:
                            if response.read() == b"ok":
                                break
                    except OSError:
                        if process.poll() is not None:
                            log.seek(0)
                            raise RuntimeError(log.read())
                        time.sleep(0.05)
                else:
                    raise RuntimeError("Local fixture server did not start")
                print(json.dumps(run_browser(base, chromium, args.screenshots), ensure_ascii=False))
            finally:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    main()
