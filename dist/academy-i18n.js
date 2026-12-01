"use strict";

(() => {
  // Only interface copy belongs here. Lesson text, names and answers stay as written.
  const rows = [
    ["page.title", "REGAM Academy | فضاء التعليم", "REGAM Academy | Espace pédagogique", "REGAM Academy | Learning space"],
    ["skip", "انتقل إلى المحتوى", "Aller au contenu", "Skip to content"],
    ["brand.tagline", "فضاء التعليم عن بعد", "Votre espace d’enseignement à distance", "Your online learning space"],
    ["nav.label", "التنقل الرئيسي", "Navigation principale", "Main navigation"],
    ["nav.academy", "فضاء التعليم", "Espace pédagogique", "Learning space"],
    ["nav.library", "مكتبة الرياضيات", "Bibliothèque de mathématiques", "Maths library"],
    ["language.label", "اللغة", "Langue", "Language"],
    ["logout", "خروج", "Se déconnecter", "Sign out"],
    ["hero.context", "التعلّم عن بعد", "Apprendre à distance", "Learn online"],
    ["hero.teacher", "فضاء الأستاذ", "Espace professeur", "Teacher space"],
    ["hero.student", "فضاء التلميذ", "Espace élève", "Student space"],
    ["hero.title", "تعلّم اليوم. تقدّم كل يوم.", "Apprenez aujourd’hui. Progressez chaque jour.", "Learn today. Make progress every day."],
    ["hero.welcome", "مرحباً، {name}", "Bienvenue, {name}", "Welcome, {name}"],
    ["hero.description", "دروس الرياضيات، حصص مباشرة وواجبات مصحّحة. مسار تعلّم يجمعك بأستاذك.", "Des cours de mathématiques, des séances en direct et des devoirs corrigés. Apprenez avec l’accompagnement de votre professeur.", "Maths lessons, live classes and marked assignments. Learn with support from your teacher."],
    ["hero.teacherDescription", "انشر الدروس، برمج الحصص وتابع أجوبة المتعلمين.", "Publiez vos cours, programmez vos séances et suivez les réponses de vos élèves.", "Publish lessons, schedule classes and review your students’ answers."],
    ["hero.studentDescription", "دروسك، واجباتك وتقدّمك في فضاء واحد.", "Vos cours, vos devoirs et vos progrès réunis dans un même espace.", "Your lessons, assignments and progress in one place."],
    ["hero.login", "دخول إلى حسابي", "Accéder à mon compte", "Go to my account"],
    ["hero.dashboard", "فضاء التعلّم", "Accéder à mon espace", "Go to my learning space"],
    ["library.programme", "البكالوريا المغربية · العلوم الرياضية · العلوم الفيزيائية وعلوم الحياة والأرض", "Baccalauréat marocain · Sciences mathématiques · Sciences physiques et sciences de la vie et de la Terre", "Moroccan baccalaureate · Mathematical sciences · Physical sciences and life and earth sciences"],
    ["library.title", "مكتبة الرياضيات بين يديك", "Votre bibliothèque de mathématiques", "Your maths library"],
    ["library.description", "{lessons} درساً، {exercises} تمريناً مع الحلول، خلاصات ومقاطع فيديو.", "{lessons} cours, {exercises} exercices corrigés, des fiches de synthèse et des vidéos.", "{lessons} lessons, {exercises} worked exercises, revision notes and videos."],
    ["library.languageNote", "الشرح الموجود في المكتبة بالدارجة والمصطلحات بالفرنسية.", "Les explications de la bibliothèque sont en darija et les termes mathématiques en français.", "The library’s explanations are in Darija, with mathematical terms in French."],
    ["library.explore", "استكشاف المكتبة", "Explorer la bibliothèque", "Explore the library"],
    ["login.title", "دخول للحساب", "Connexion à votre compte", "Sign in to your account"],
    ["login.help", "استعمل الحساب الذي أنشأته لك إدارة المنصة.", "Utilisez le compte créé pour vous par l’administration de la plateforme.", "Use the account created for you by the platform administrator."],
    ["login.email", "البريد الإلكتروني", "Adresse e-mail", "Email address"],
    ["login.password", "كلمة السر", "Mot de passe", "Password"],
    ["login.showPassword", "إظهار كلمة السر", "Afficher le mot de passe", "Show password"],
    ["login.hidePassword", "إخفاء كلمة السر", "Masquer le mot de passe", "Hide password"],
    ["login.submit", "تسجيل الدخول", "Se connecter", "Sign in"],
    ["features.lessonsTitle", "دروس وفق وتيرتك", "Apprenez à votre rythme", "Learn at your own pace"],
    ["features.lessonsDescription", "اقرأ الدروس وارجع إلى الموارد في أي وقت.", "Consultez les cours et retrouvez les ressources à tout moment.", "Read lessons and revisit resources whenever you need them."],
    ["features.classesTitle", "حصص مباشرة", "Des séances en direct", "Live classes"],
    ["features.classesDescription", "تابع مواعيد الحصص وادخل عبر رابط الأستاذ.", "Consultez les horaires et rejoignez la séance avec le lien de votre professeur.", "Check the schedule and join using your teacher’s link."],
    ["features.progressTitle", "تقدّم محفوظ", "Vos progrès enregistrés", "Your progress, saved"],
    ["features.progressDescription", "حدّد الدروس المكتملة وتابع تقدّمك من أي جهاز.", "Marquez les cours terminés et retrouvez votre progression sur tous vos appareils.", "Mark lessons as complete and track your progress on any device."],
    ["dashboard.newAssignment", "+ واجب جديد", "+ Nouveau devoir", "+ New assignment"],
    ["dashboard.newLesson", "+ درس جديد", "+ Nouveau cours", "+ New lesson"],
    ["dashboard.assignments", "الواجبات والتصحيح", "Devoirs et corrections", "Assignments and marking"],
    ["dashboard.lessons", "الدروس", "Cours", "Lessons"],
    ["dashboard.classes", "الحصص المباشرة", "Séances en direct", "Live classes"],
    ["dashboard.localTime", "المواعيد حسب التوقيت المحلي لجهازك.", "Les horaires sont affichés dans le fuseau horaire de votre appareil.", "Times are shown in your device’s local time zone."],
    ["dashboard.teacherHelp", "واجباتك وأجوبة المتعلمين. النقطة من 0 إلى 20.", "Vos devoirs et les réponses de vos élèves. Les notes vont de 0 à 20.", "Your assignments and your students’ answers. Marks range from 0 to 20."],
    ["dashboard.studentHelp", "سلّم إجابتك وتابع تصحيح الأستاذ. يمكنك تعديلها خلال فترة استقبال الأجوبة.", "Envoyez votre réponse et consultez la correction du professeur. Vous pouvez la modifier tant que les remises sont ouvertes.", "Submit your answer and view your teacher’s feedback. You can edit your answer while submissions are open."],
    ["dashboard.loadingAssignments", "جار تحميل الواجبات…", "Chargement des devoirs…", "Loading assignments…"],
    ["dashboard.loadingLessons", "جار تحميل الدروس…", "Chargement des cours…", "Loading lessons…"],
    ["dashboard.loadingClasses", "جار تحميل المواعيد…", "Chargement des séances…", "Loading classes…"],
    ["dashboard.published", "الدروس المنشورة: {count}", "Cours publiés : {count}", "Published lessons: {count}"],
    ["dashboard.completed", "الدروس المكتملة: {completed} من {total}", "Cours terminés : {completed} sur {total}", "Completed lessons: {completed} of {total}"],
    ["dashboard.retry", "إعادة تحميل الفضاء", "Recharger mon espace", "Reload my learning space"],
    ["count", "{count}", "{count}", "{count}"],
    ["edit", "تعديل", "Modifier", "Edit"],
    ["close.window", "إغلاق النافذة", "Fermer la fenêtre", "Close window"],
    ["close.lesson", "إغلاق الدرس", "Fermer le cours", "Close lesson"],
    ["close.assignment", "إغلاق الواجب", "Fermer le devoir", "Close assignment"],
    ["lesson.published", "منشور", "Publié", "Published"],
    ["lesson.draft", "مسودّة", "Brouillon", "Draft"],
    ["lesson.completed", "مكتمل", "Terminé", "Completed"],
    ["lesson.open", "فتح الدرس", "Ouvrir le cours", "Open lesson"],
    ["lesson.emptyTeacher", "أضف أول درس عبر زر «درس جديد».", "Ajoutez votre premier cours avec le bouton « Nouveau cours ».", "Add your first lesson using the “New lesson” button."],
    ["lesson.emptyStudent", "ستظهر الدروس هنا عندما ينشرها الأستاذ.", "Les cours apparaîtront ici lorsque votre professeur les publiera.", "Lessons will appear here when your teacher publishes them."],
    ["lesson.alreadyCompleted", "هذا الدرس مسجّل كمكتمل.", "Ce cours est enregistré comme terminé.", "This lesson is marked as complete."],
    ["lesson.edit", "تعديل الدرس", "Modifier le cours", "Edit lesson"],
    ["lesson.new", "درس جديد", "Nouveau cours", "New lesson"],
    ["lesson.title", "عنوان الدرس", "Titre du cours", "Lesson title"],
    ["lesson.subject", "المادة", "Matière", "Subject"],
    ["lesson.subjectPlaceholder", "مثلاً الرياضيات", "Par exemple, mathématiques", "For example, mathematics"],
    ["lesson.summary", "ملخّص قصير", "Résumé", "Short summary"],
    ["lesson.body", "محتوى الدرس", "Contenu du cours", "Lesson content"],
    ["lesson.resource", "رابط مورد إضافي (اختياري)", "Lien vers une ressource complémentaire (facultatif)", "Additional resource link (optional)"],
    ["lesson.publish", "نشر الدرس للمتعلمين", "Publier le cours pour les élèves", "Publish the lesson for students"],
    ["lesson.save", "حفظ الدرس", "Enregistrer le cours", "Save lesson"],
    ["lesson.openResource", "فتح المورد ↗", "Ouvrir la ressource ↗", "Open resource ↗"],
    ["lesson.markComplete", "تحديد الدرس كمكتمل", "Marquer le cours comme terminé", "Mark lesson as complete"],
    ["lesson.publishedNotice", "تم نشر الدرس.", "Le cours a été publié.", "The lesson has been published."],
    ["lesson.draftSaved", "تم حفظ مسودّة الدرس.", "Le brouillon du cours a été enregistré.", "The lesson draft has been saved."],
    ["lesson.progressSaved", "تم حفظ تقدّمك.", "Votre progression a été enregistrée.", "Your progress has been saved."],
    ["class.schedule", "برمجة حصة", "Programmer une séance", "Schedule a class"],
    ["class.edit", "تعديل الحصة", "Modifier la séance", "Edit class"],
    ["class.title", "عنوان الحصة", "Titre de la séance", "Class title"],
    ["class.startsAt", "الموعد بتوقيت جهازك", "Date et heure locales de votre appareil", "Date and time in your device’s time zone"],
    ["class.duration", "المدة بالدقائق", "Durée en minutes", "Duration in minutes"],
    ["class.meetingUrl", "رابط Zoom أو Meet", "Lien Zoom ou Meet", "Zoom or Meet link"],
    ["class.save", "حفظ الحصة", "Enregistrer la séance", "Save class"],
    ["class.cancel", "إلغاء الحصة", "Annuler la séance", "Cancel class"],
    ["class.confirmCancel", "تأكيد إلغاء الحصة", "Confirmer l’annulation", "Confirm cancellation"],
    ["class.time", "{date} · {minutes} دقيقة", "{date} · {minutes} min", "{date} · {minutes} min"],
    ["class.link", "رابط الحصة ↗", "Rejoindre la séance ↗", "Join class ↗"],
    ["class.past", "فات موعد البداية", "Heure de début passée", "Start time has passed"],
    ["class.emptyTeacher", "برمج حصة ليظهر موعدها هنا.", "Programmez une séance pour l’afficher ici.", "Schedule a class to display it here."],
    ["class.emptyStudent", "لا توجد حصص مبرمجة حالياً.", "Aucune séance n’est programmée pour le moment.", "No classes are currently scheduled."],
    ["class.saved", "تم حفظ موعد الحصة.", "La séance a été enregistrée.", "The class has been saved."],
    ["class.cancelled", "تم إلغاء الحصة.", "La séance a été annulée.", "The class has been cancelled."],
    ["assignment.new", "واجب جديد", "Nouveau devoir", "New assignment"],
    ["assignment.title", "عنوان الواجب", "Titre du devoir", "Assignment title"],
    ["assignment.instructions", "التعليمات والأسئلة", "Consignes et questions", "Instructions and questions"],
    ["assignment.dueAt", "آخر أجل بتوقيت جهازك (اختياري)", "Date limite dans le fuseau horaire de votre appareil (facultatif)", "Deadline in your device’s time zone (optional)"],
    ["assignment.publish", "نشر الواجب", "Publier le devoir", "Publish assignment"],
    ["assignment.closed", "انتهى الاستقبال", "Remises closes", "Submissions closed"],
    ["assignment.open", "مفتوح", "Ouvert", "Open"],
    ["assignment.stats", "الأجوبة المسلّمة: {submitted} · المصحّحة: {graded}", "Réponses remises : {submitted} · Corrigées : {graded}", "Submitted: {submitted} · Marked: {graded}"],
    ["assignment.score", "نقطتك: {score} / {maximum}", "Votre note : {score} / {maximum}", "Your mark: {score} / {maximum}"],
    ["assignment.awaitingGrade", "تم التسليم · في انتظار التصحيح", "Réponse remise · En attente de correction", "Submitted · Awaiting marking"],
    ["assignment.awaitingAnswer", "في انتظار إجابتك", "En attente de votre réponse", "Awaiting your answer"],
    ["assignment.deadline", "آخر أجل: {date}", "Date limite : {date}", "Deadline: {date}"],
    ["assignment.noDeadline", "دون أجل محدد", "Sans date limite", "No deadline"],
    ["assignment.review", "الأجوبة والتصحيح", "Réponses et correction", "Answers and marking"],
    ["assignment.view", "فتح الواجب", "Ouvrir le devoir", "Open assignment"],
    ["assignment.emptyTeacher", "أنشئ أول واجب عبر زر «واجب جديد».", "Créez votre premier devoir avec le bouton « Nouveau devoir ».", "Create your first assignment using the “New assignment” button."],
    ["assignment.emptyStudent", "ستظهر الواجبات هنا عند نشرها من الأستاذ.", "Les devoirs apparaîtront ici lorsque votre professeur les publiera.", "Assignments will appear here when your teacher publishes them."],
    ["assignment.reopen", "فتح استقبال الأجوبة", "Ouvrir les remises", "Open submissions"],
    ["assignment.close", "إغلاق استقبال الأجوبة", "Fermer les remises", "Close submissions"],
    ["assignment.noSubmissions", "لم يتم تسليم أجوبة بعد.", "Aucune réponse n’a encore été remise.", "No answers have been submitted yet."],
    ["assignment.submittedAt", "تم التسليم: {date}", "Remise le {date}", "Submitted: {date}"],
    ["assignment.gradeLabel", "النقطة من 20", "Note sur 20", "Mark out of 20"],
    ["assignment.feedback", "ملاحظات التصحيح (اختيارية)", "Commentaire de correction (facultatif)", "Feedback (optional)"],
    ["assignment.saveGrade", "حفظ التصحيح", "Enregistrer la correction", "Save mark and feedback"],
    ["assignment.gradeSaved", "تم حفظ التصحيح.", "La correction a été enregistrée.", "The mark and feedback have been saved."],
    ["assignment.graded", "تم تصحيح الواجب.", "Votre devoir a été corrigé.", "Your assignment has been marked."],
    ["assignment.answer", "إجابتك", "Votre réponse", "Your answer"],
    ["assignment.closedNotice", "انتهى استقبال الأجوبة لهذا الواجب.", "Les remises sont closes pour ce devoir.", "Submissions are closed for this assignment."],
    ["assignment.editNotice", "تعديل الإجابة يعيدها إلى الأستاذ لتصحيح جديد.", "Si vous modifiez votre réponse, elle sera renvoyée au professeur pour une nouvelle correction.", "Editing your answer sends it back to your teacher to be marked again."],
    ["assignment.saveAnswer", "حفظ الإجابة المعدّلة", "Enregistrer la réponse modifiée", "Save updated answer"],
    ["assignment.submitAnswer", "تسليم الإجابة", "Remettre ma réponse", "Submit answer"],
    ["assignment.submitted", "تم تسليم إجابتك للأستاذ.", "Votre réponse a été remise au professeur.", "Your answer has been submitted to your teacher."],
    ["assignment.published", "تم نشر الواجب للمتعلمين.", "Le devoir a été publié pour les élèves.", "The assignment has been published for students."],
    ["discard.title", "إغلاق التعديلات؟", "Fermer sans enregistrer ?", "Close without saving?"],
    ["discard.description", "هناك نص لم يُحفظ. يمكنك العودة لإكماله أو إغلاق النافذة.", "Certaines modifications n’ont pas été enregistrées. Vous pouvez continuer à écrire ou fermer la fenêtre sans les enregistrer.", "You have unsaved changes. You can keep editing or close the window without saving them."],
    ["discard.keep", "متابعة الكتابة", "Continuer à écrire", "Keep editing"],
    ["discard.confirm", "إغلاق التعديلات", "Fermer sans enregistrer", "Close without saving"],
    ["validation.email", "أدخل بريداً إلكترونياً صالحاً.", "Saisissez une adresse e-mail valide.", "Enter a valid email address."],
    ["validation.password", "كلمة السر تحتاج إلى 12 حرفاً على الأقل.", "Le mot de passe doit comporter au moins 12 caractères.", "Your password must be at least 12 characters long."],
    ["validation.duration", "أدخل مدة صحيحة بين 15 و240 دقيقة.", "Saisissez une durée entière comprise entre 15 et 240 minutes.", "Enter a whole number of minutes between 15 and 240."],
    ["validation.field", "راجع هذه الخانة وأكمل المعلومات المطلوبة.", "Vérifiez ce champ et complétez les informations demandées.", "Check this field and complete the required information."],
    ["validation.date", "اختر تاريخاً وساعة صالحين.", "Choisissez une date et une heure valides.", "Choose a valid date and time."],
    ["error.network", "تعذر الاتصال. تحقق من الشبكة ثم حاول مجدداً.", "Connexion impossible. Vérifiez votre connexion internet, puis réessayez.", "Unable to connect. Check your internet connection and try again."],
    ["error.initialize", "تعذر الاتصال بالمنصة. حدّث الصفحة وحاول مجدداً.", "Impossible de joindre la plateforme. Actualisez la page et réessayez.", "Unable to reach the platform. Refresh the page and try again."],
    ["error.invalid_response", "تعذر قراءة جواب الخادم (HTTP {status}). احتفظ بعملك وحاول مجدداً.", "La réponse du serveur est illisible (HTTP {status}). Conservez votre travail et réessayez.", "The server response could not be read (HTTP {status}). Keep your work and try again."],
    ["error.session_notice", "انتهت الجلسة. انسخ النص الذي تعمل عليه ثم سجّل الدخول في نافذة أخرى.", "Votre session a expiré. Copiez votre travail, puis reconnectez-vous dans une autre fenêtre.", "Your session has expired. Copy your work, then sign in again in another window."],
    ["error.session_expired", "انتهت الجلسة. احتفظ بنسخة من النص وسجّل الدخول في نافذة أخرى ثم حاول مجدداً.", "Votre session a expiré. Conservez une copie de votre travail, reconnectez-vous dans une autre fenêtre, puis réessayez.", "Your session has expired. Keep a copy of your work, sign in again in another window, then try again."],
    ["error.unsupported_media_type", "صيغة الطلب غير مدعومة.", "Le format de la requête n’est pas pris en charge.", "This request format is not supported."],
    ["error.request_too_large", "النص يتجاوز الطول المسموح.", "Le texte dépasse la longueur autorisée.", "The text exceeds the allowed length."],
    ["error.invalid_request", "الطلب غير صالح.", "La requête est invalide.", "The request is invalid."],
    ["error.invalid_fields", "راجع الخانات وطول النص.", "Vérifiez les champs et la longueur du texte.", "Check the fields and text length."],
    ["error.invalid_https_url", "أدخل رابط HTTPS صالحاً.", "Saisissez un lien HTTPS valide.", "Enter a valid HTTPS link."],
    ["error.invalid_origin", "افتح المنصة من عنوانها الرسمي ثم حاول مجدداً.", "Ouvrez la plateforme à son adresse officielle, puis réessayez.", "Open the platform at its official address, then try again."],
    ["error.invalid_credentials", "تحقق من البريد الإلكتروني وكلمة السر.", "Vérifiez votre adresse e-mail et votre mot de passe.", "Check your email address and password."],
    ["error.too_many_attempts", "محاولات كثيرة. انتظر قليلاً ثم حاول مجدداً.", "Trop de tentatives. Patientez un moment, puis réessayez.", "Too many attempts. Wait a little, then try again."],
    ["error.login_again", "يرجى تسجيل الدخول مجدداً.", "Veuillez vous reconnecter.", "Please sign in again."],
    ["error.login_required", "يرجى تسجيل الدخول.", "Veuillez vous connecter.", "Please sign in."],
    ["error.assignment_teacher_only", "إنشاء الواجبات متاح للأستاذ.", "Seul un professeur peut créer des devoirs.", "Only teachers can create assignments."],
    ["error.invalid_request_id", "حدّث الصفحة ثم حاول مجدداً.", "Conservez votre travail, puis actualisez la page et réessayez.", "Keep a copy of your work, then refresh the page and try again."],
    ["error.assignment_already_saved", "سبق حفظ هذا الواجب. أعد تحميل القائمة قبل إنشاء واجب آخر.", "Ce devoir a déjà été enregistré. Rechargez la liste avant d’en créer un autre.", "This assignment has already been saved. Reload the list before creating another one."],
    ["error.invalid_deadline", "اختر أجلاً مستقبلياً أو اتركه فارغاً.", "Choisissez une date limite future ou laissez ce champ vide.", "Choose a future deadline or leave this field empty."],
    ["error.assignment_unavailable", "الواجب غير متاح.", "Ce devoir n’est pas disponible.", "This assignment is not available."],
    ["error.method_not_allowed", "العملية غير متاحة.", "Cette opération n’est pas disponible.", "This operation is not available."],
    ["error.invalid_assignment_status", "حدد حالة الواجب.", "Indiquez si les remises du devoir sont ouvertes ou fermées.", "Specify whether assignment submissions are open or closed."],
    ["error.answer_conflict", "تغيّرت الإجابة في جلسة أخرى. انسخ عملك ثم أعد فتح الواجب.", "La réponse a été modifiée dans une autre session. Copiez votre travail, puis rouvrez le devoir.", "The answer was changed in another session. Copy your work, then reopen the assignment."],
    ["error.submissions_closed", "انتهى استقبال الأجوبة لهذا الواجب. احتفظ بنسخة من عملك.", "Les remises sont closes pour ce devoir. Conservez une copie de votre travail.", "Submissions are closed for this assignment. Keep a copy of your work."],
    ["error.assignment_changed", "تغيّر الواجب أو الجواب. انسخ عملك ثم أعد فتح الواجب.", "Le devoir ou la réponse a été modifié. Copiez votre travail, puis rouvrez le devoir.", "The assignment or answer has changed. Copy your work, then reopen the assignment."],
    ["error.invalid_score", "أدخل نقطة صحيحة من 0 إلى 20.", "Saisissez une note entière comprise entre 0 et 20.", "Enter a whole-number mark between 0 and 20."],
    ["error.submission_unavailable", "لم يتم تسليم إجابة.", "Aucune réponse n’a été remise.", "No answer has been submitted."],
    ["error.grade_conflict", "تغيّرت الإجابة أو النقطة. أعد فتح الواجب للاطلاع على آخر نسخة.", "La réponse ou la note a été modifiée. Conservez vos modifications, puis rouvrez le devoir pour consulter la dernière version.", "The answer or mark has changed. Keep a copy of your changes, then reopen the assignment to see the latest version."],
    ["error.answer_changed", "تغيّرت الإجابة. أعد فتح الواجب قبل التصحيح.", "La réponse a été modifiée. Conservez vos commentaires, puis rouvrez le devoir avant de le corriger.", "The answer has changed. Keep a copy of your feedback, then reopen the assignment before marking it."],
    ["error.forbidden", "هذه العملية غير متاحة لحسابك.", "Votre compte n’a pas accès à cette opération.", "This operation is not available to your account."],
    ["error.lesson_unavailable", "الدرس غير متاح.", "Ce cours n’est pas disponible.", "This lesson is not available."],
    ["error.lesson_teacher_only", "النشر متاح للأستاذ.", "Seul un professeur peut publier des cours.", "Only teachers can publish lessons."],
    ["error.class_teacher_only", "برمجة الحصص متاحة للأستاذ.", "Seul un professeur peut programmer des séances.", "Only teachers can schedule classes."],
    ["error.class_unavailable", "الحصة غير متاحة.", "Cette séance n’est pas disponible.", "This class is not available."],
    ["error.invalid_class", "اختر موعداً مستقبلياً ومدة بين 15 و240 دقيقة.", "Choisissez une date future et une durée comprise entre 15 et 240 minutes.", "Choose a future date and a duration between 15 and 240 minutes."],
    ["error.page_unavailable", "الصفحة غير متاحة.", "Cette page n’est pas disponible.", "This page is not available."],
    ["error.internal_error", "حدث خطأ. حاول مجدداً بعد قليل.", "Une erreur est survenue. Réessayez dans quelques instants.", "An error occurred. Try again in a moment."],
    ["error.request_failed", "تعذر تنفيذ الطلب ({status}). {detail}", "La requête a échoué ({status}). {detail}", "The request failed ({status}). {detail}"],
  ];
  const languages = ["ar", "fr", "en"];
  const locales = { ar: "ar-MA", fr: "fr-FR", en: "en-GB" };
  const catalogs = Object.fromEntries(languages.map((lang, index) => [lang, Object.fromEntries(rows.map((row) => [row[0], row[index + 1]]))]));
  const valuesByNode = new WeakMap();
  const storageKey = "regam.academy.language";
  let language = "ar";

  function ref(key, values = {}) { return { key, values }; }
  function translate(key, values = {}, lang = language) {
    const params = typeof values === "function" ? values() : values;
    return (catalogs[lang]?.[key] ?? catalogs.ar[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ""));
  }
  function number(value) { return new Intl.NumberFormat(locales[language]).format(value); }
  function date(value) {
    return new Intl.DateTimeFormat(locales[language], { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
  }
  function setText(node, value) {
    if (value && typeof value === "object" && typeof value.key === "string") {
      node.dataset.i18n = value.key;
      valuesByNode.set(node, value.values);
      node.textContent = translate(value.key, value.values);
    } else {
      node.removeAttribute("data-i18n");
      valuesByNode.delete(node);
      node.textContent = value ?? "";
    }
    return node;
  }
  function render(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = translate(node.dataset.i18n, valuesByNode.get(node));
    });
    for (const attr of ["aria-label", "placeholder"]) {
      root.querySelectorAll(`[data-i18n-${attr}]`).forEach((node) => node.setAttribute(attr, translate(node.getAttribute(`data-i18n-${attr}`))));
    }
    root.querySelectorAll("[data-direction-arrow]").forEach((node) => { node.textContent = language === "ar" ? "←" : "→"; });
    root.querySelectorAll("[data-language-select]").forEach((select) => { select.value = language; });
  }
  function setLanguage(next, { updateUrl = true } = {}) {
    if (!languages.includes(next)) return false;
    language = next;
    try { localStorage.setItem(storageKey, next); } catch { /* The URL still keeps the choice if storage is unavailable. */ }
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
      document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
      if (updateUrl) {
        const url = new URL(location.href);
        url.searchParams.set("lang", next);
        try { history.replaceState(history.state, "", url); } catch { /* Translation also works without history access. */ }
      }
      render();
      document.querySelectorAll("[data-academy-link]").forEach((link) => {
        const url = new URL(link.getAttribute("href"), location.href);
        url.searchParams.set("lang", next);
        link.href = url.pathname + url.search + url.hash;
      });
    }
    return true;
  }
  function apiError(value, status) {
    const code = typeof value?.code === "string" ? "error." + value.code : "";
    if (Object.hasOwn(catalogs.ar, code)) return ref(code);
    // Older servers only returned Arabic text; keep the interface compatible during an update.
    const legacy = rows.find((row) => row[0].startsWith("error.") && row[1] === value?.error);
    if (legacy) return ref(legacy[0]);
    if (!value?.error) return ref("error.internal_error");
    return ref("error.request_failed", { status, detail: String(value.error) });
  }
  function initialize() {
    const original = document.querySelector(".language-control");
    document.querySelectorAll("dialog").forEach((dialog) => {
      const control = original.cloneNode(true);
      control.classList.add("dialog-language");
      const select = control.querySelector("select");
      select.id = "language-" + dialog.id;
      control.htmlFor = select.id;
      const head = dialog.querySelector(".dialog-head");
      if (head) head.insertBefore(control, head.querySelector("[data-close]"));
      else dialog.prepend(control);
    });
    document.querySelectorAll("[data-language-select]").forEach((select) => {
      select.addEventListener("change", () => setLanguage(select.value));
    });
    let saved;
    try { saved = localStorage.getItem(storageKey); } catch { /* Private browsing may disable storage. */ }
    const requested = new URL(location.href).searchParams.get("lang");
    setLanguage(languages.includes(requested) ? requested : languages.includes(saved) ? saved : "ar", { updateUrl: false });
  }
  const api = { catalogs, languages, storageKey, ref, translate, number, date, setText, render, setLanguage, apiError, initialize, get language() { return language; } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.AcademyI18n = api;
})();
