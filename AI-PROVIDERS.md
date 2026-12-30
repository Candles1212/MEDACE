# ResearchMate AI — AI providers and agent configuration

## Provider credentials
Add only the provider keys you intend to use in Vercel → Project → Settings → Environment Variables, then redeploy. Never put keys in browser code, Git, chat messages, or client-side storage.

| Service | Environment variable |
|---|---|
| OpenAI | OPENAI_API_KEY |
| Google Gemini | GEMINI_API_KEY (or GOOGLE_API_KEY) |
| Anthropic Claude | ANTHROPIC_API_KEY |
| DeepSeek | DEEPSEEK_API_KEY |
| Perplexity | PERPLEXITY_API_KEY |
| Mistral | MISTRAL_API_KEY |
| Groq | GROQ_API_KEY |
| xAI Grok | XAI_API_KEY |
| OpenRouter | OPENROUTER_API_KEY |
| Together AI | TOGETHER_API_KEY |
| Hugging Face | HUGGINGFACE_API_KEY |
| Cohere | COHERE_API_KEY |
| Tavily | TAVILY_API_KEY |
| Exa | EXA_API_KEY |
| Firecrawl | FIRECRAWL_API_KEY |

Optional model overrides: OPENAI_MODEL, GEMINI_MODEL, ANTHROPIC_MODEL, DEEPSEEK_MODEL, PERPLEXITY_MODEL, MISTRAL_MODEL, GROQ_MODEL, XAI_MODEL, OPENROUTER_MODEL, TOGETHER_MODEL, HUGGINGFACE_MODEL, COHERE_MODEL.

## Endpoints
- GET /api/providers — returns provider names and configured/not-configured status only; never returns secrets.
- GET /api/agents — returns specialist agent catalog and provider status.
- POST /api/agents — body: { "task": "...", "context": "...", "agents": ["director", "fact", "writer"] }. Omit agents to run all 17 in sequence. Selects one configured model automatically for each run and silently fails over to the next configured model when the active provider is unavailable or rate-limited.

## Important limitations
- A configured status means an environment variable exists; it does not guarantee the key is valid or funded. A provider is validated only when a request is made.
- Tavily, Exa and Firecrawl are listed as search services, not language-model agents in the current orchestration endpoint. The existing research endpoint continues to use Tavily.
- Provider failover details are written to server-side Vercel function logs; the student-facing research response does not identify the fallback provider. Credentials are project-level Vercel environment variables, not per-student personal API keys. Per-user connections require authenticated accounts and secure user-scoped encrypted storage, which must be implemented before enabling that feature.
- Provider API access and billing are separate from ChatGPT subscriptions.