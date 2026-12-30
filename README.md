# ResearchMate AI

Cross-platform academic research assistant built with Flutter for Android and web.

## Included in this foundation
- Topic-based deep research
- PDF, DOCX, TXT and Markdown uploads
- Web research through Tavily
- Cited report generation, follow-up chat and report rewriting through an automatic multi-provider model router
- PDF and Word export
- Responsive Flutter interface

## Architecture
- Flutter client: Android + Web
- Vercel serverless API: \`api/research.js\` and \`api/chat.js\`
- Tavily Search API for web research
- Configurable OpenAI, Gemini, Claude, DeepSeek, Perplexity, Mistral, Groq, xAI, OpenRouter, Together AI, Hugging Face and Cohere model providers
- \`pdf-parse\` and \`mammoth\` for PDF/DOCX text extraction

API keys remain on the server. Never add them to Flutter source code or commit them.

## Vercel environment variables
- \`OPENAI_API_KEY\` — required
- \`TAVILY_API_KEY\` — required for web research
- \`OPENAI_MODEL\` — optional; defaults to \`gpt-4.1-mini\`

Deploy the repository to Vercel after adding the variables.

## Local setup
Install Flutter stable and Node.js 20+.

\`\`\`bash
flutter create --platforms=android,web --project-name researchmate_ai .
flutter pub get
flutter run -d chrome
\`\`\`

For Android, pass the deployed API URL:
\`\`\`bash
flutter run --dart-define=API_BASE_URL=https://YOUR-VERCEL-DOMAIN
\`\`\`

## Build
\`\`\`bash
flutter build web --dart-define=API_BASE_URL=https://YOUR-VERCEL-DOMAIN
flutter build apk --release --dart-define=API_BASE_URL=https://YOUR-VERCEL-DOMAIN
\`\`\`

## Automatic model failover

Each research run selects one configured model automatically (or uses the optional preferred model). If a provider is unavailable, rate-limited or out of quota, the server silently tries the next configured model. The student-facing response does not reveal which fallback was used. Failover diagnostics are written to server-side Vercel function logs. Provider keys remain server-only.

## Remaining production work
This is the first foundation, not a finished production service. Authentication, per-user saved projects, request quotas, abuse protection, privacy controls, richer source verification and automated tests still need implementation. Review all generated research and citations before academic submission.
