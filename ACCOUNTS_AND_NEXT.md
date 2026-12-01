# الحسابات والربط الجاي

المطلوب هو تخدم بحساباتك، بلا ما تشارك الأسرار فالمحادثة. هادشي ممكن فبعض الأدوات الرسمية، ولكن **حساب GitHub أو VS Code بوحدو ما كيعطيش وصول للنماذج**. `.env` غير طريقة لتخزين متغيرات، يقدر يحتوي مفاتيح سرية، ماشي بديل للمفاتيح.

## الاختيار اللي ننصح به دابا

استعمل مسار ChatGPT وClaude وGemini فالنسخة اليدوية v0.3 وخلي حساباتك مفتوحة فالتطبيقات الرسمية. لربط Claude أوتوماتيكيا داخل تطبيق، وثائق Anthropic كتوجّه المطورين لـAPI أو مزود سحابي معتمد. تسجيل الدخول الشخصي فـClaude Code كيبقى داخل الأداة الرسمية. ما خاصنا لا password لا token منسوخ فالشات.

على جهازك، تقدر تركب الأدوات الرسمية فـVS Code أو Terminal وتدخل مباشرة عند المزوّد. هاد تسجيل دخول محلي، ماشي تسجيل دخول داخل REGAM Genius Room.

| الطرف       | طريقة الحساب الرسمية                             | الحدود المهمة                                                                                                                                         |
| ----------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex       | Sign in with ChatGPT فالأداة الرسمية             | النماذج المتاحة وحقوق الاستعمال حسب الحساب. Codex agent ماشي نسخة حرفية من تطبيق ChatGPT                                                              |
| Claude Code | تسجيل دخول claude.ai حسب الخطة والصلاحيات        | تفعيل ANTHROPIC_API_KEY يقدر يبدل طريقة الحساب والفوترة؛ راجع الاختيار داخل الأداة                                                                    |
| Gemini CLI  | Sign in with Google فالتشغيل المحلي التفاعلي     | الوثائق كتفرق بين هاد الوضع وheadless؛ صفحة المصادقة كتدرج API key أو Vertex AI للـheadless. ما نفترضوش أن Google login كافي للأوركسترا الأوتوماتيكية |
| GitHub      | تسجيل الدخول الرسمي أو GitHub App بصلاحيات محددة | GitHub App مستحب للتحكم فالمستودعات والصلاحيات. نبداو بالقراءة، وأي كتابة ففرع ومراجعة منفصلة                                                         |
| VS Code     | محرر فوق جهازك، يقدر يسجل الدخول فـGitHub        | ماشي حساب موحد كيمنح اشتراكات ChatGPT/Claude/Gemini                                                                                                   |

الحسابات عندها حدود استعمال وشروط كل مزود. تسجيل الدخول ما كيضمنش أن أي نموذج أو طريقة تشغيل متاحين. ما غاديش نستخرجو cookies أو auth.json أو نحولو tokens ديال الحسابات لـAPI keys. ملفات تسجيل الدخول تبقى فالجهاز أو credential store الرسمي.

## تصميم النسخة المرتبطة، ماشي ميزة مركبة دابا

1. خدمة محلية loopback فوق Mac، وجلسة مرتبطة بالمستخدم، بلا وصول عمومي.
2. محولات للأدوات الرسمية، كل واحدة بمصادقتها المسموحة ونوع تشغيل مؤكد. بالنسبة للمزوّد اللي ما كيدعمش هاد الطريق، نبقاو على تسليم يدوي أو API سيرفر إذا اخترتيه.
3. أوركسترا فالخدمة، ماشي prompts فقط: ترتيب الأدوار، سقف الجولات، إلغاء العملية، retry بإذن المستخدم، وهوية وموديل كل جواب.
4. قراءة انتقائية للكود من repo مصرح به. ما نرسلوش `.env`، credentials أو المشروع كامل تلقائيا.
5. الكتابة غير ففرع. عرض diff، اختبارات، PR. الـCEO بوحدو كيوافق على merge أو deploy.
6. مصادقة وصلاحيات وتخزين مشترك قبل نشر أي backend عام. المسار اليدوي يبقى متاح.

ما ركبناش خدمة CLI ولا OAuth GitHub App ولا extension VS Code فهاد النسخة. وما درنا حتى login أو تثبيت فوق جهاز المستخدم.

## مصادر رسمية، تفحصات يوم 10 نوفمبر 2026

- OpenAI, Codex authentication: https://learn.chatgpt.com/docs/auth?surface=cli
- Anthropic, Claude Code authentication: https://code.claude.com/docs/en/authentication
- Anthropic, Claude Code legal and compliance: https://code.claude.com/docs/en/legal-and-compliance
- Google, Gemini CLI authentication: https://geminicli.com/docs/get-started/authentication/
- GitHub Apps vs OAuth apps: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps
- GitHub in VS Code: https://code.visualstudio.com/docs/sourcecontrol/github
