const PROVIDERS = {
  openai: { label: 'OpenAI', env: 'OPENAI_API_KEY', base: 'https://api.openai.com/v1', model: process.env.OPENAI_MODEL || 'gpt-4.1-mini' },
  gemini: { label: 'Google Gemini', env: 'GEMINI_API_KEY', altEnv: 'GOOGLE_API_KEY', model: process.env.GEMINI_MODEL || 'gemini-2.5-flash' },
  anthropic: { label: 'Anthropic Claude', env: 'ANTHROPIC_API_KEY', model: process.env.ANTHROPIC_MODEL || 'claude-3-7-sonnet-latest' },
  deepseek: { label: 'DeepSeek', env: 'DEEPSEEK_API_KEY', base: 'https://api.deepseek.com/v1', model: process.env.DEEPSEEK_MODEL || 'deepseek-chat' },
  perplexity: { label: 'Perplexity', env: 'PERPLEXITY_API_KEY', base: 'https://api.perplexity.ai', model: process.env.PERPLEXITY_MODEL || 'sonar' },
  mistral: { label: 'Mistral', env: 'MISTRAL_API_KEY', base: 'https://api.mistral.ai/v1', model: process.env.MISTRAL_MODEL || 'mistral-small-latest' },
  groq: { label: 'Groq', env: 'GROQ_API_KEY', base: 'https://api.groq.com/openai/v1', model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile' },
  xai: { label: 'xAI Grok', env: 'XAI_API_KEY', base: 'https://api.x.ai/v1', model: process.env.XAI_MODEL || 'grok-3-mini' },
  openrouter: { label: 'OpenRouter', env: 'OPENROUTER_API_KEY', base: 'https://openrouter.ai/api/v1', model: process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini' },
  together: { label: 'Together AI', env: 'TOGETHER_API_KEY', base: 'https://api.together.xyz/v1', model: process.env.TOGETHER_MODEL || 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  huggingface: { label: 'Hugging Face', env: 'HUGGINGFACE_API_KEY', base: 'https://router.huggingface.co/v1', model: process.env.HUGGINGFACE_MODEL || 'meta-llama/Llama-3.3-70B-Instruct' },
  cohere: { label: 'Cohere', env: 'COHERE_API_KEY', model: process.env.COHERE_MODEL || 'command-a-03-2025' },
  tavily: { label: 'Tavily Search', env: 'TAVILY_API_KEY', kind: 'search' },
  exa: { label: 'Exa Search', env: 'EXA_API_KEY', kind: 'search' },
  firecrawl: { label: 'Firecrawl', env: 'FIRECRAWL_API_KEY', kind: 'search' }
};
function keyFor(p) { return process.env[p.env] || (p.altEnv && process.env[p.altEnv]) || ''; }
function configuredProviders() {
  return Object.entries(PROVIDERS).map(([id, p]) => ({
    id, name: p.label, kind: p.kind || 'model', configured: Boolean(keyFor(p)),
    model: p.model || null
  }));
}
async function chat(providerId, messages, opts = {}) {
  const p = PROVIDERS[providerId];
  if (!p || p.kind) throw new Error('Unsupported AI model provider.');
  const key = keyFor(p);
  if (!key) throw new Error(p.label + ' is not configured by the ResearchMate administrator.');
  const maxTokens = Math.min(Number(opts.maxTokens) || 900, 1800);
  if (providerId === 'anthropic') {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens, system: messages.filter(m => m.role === 'system').map(m => m.content).join('\n'), messages: messages.filter(m => m.role !== 'system') })
    });
    const d = await r.json(); if (!r.ok) throw new Error('Claude request failed: ' + (d.error?.message || r.status));
    return (d.content || []).filter(x => x.type === 'text').map(x => x.text).join('\n');
  }
  if (providerId === 'gemini') {
    const contents = messages.filter(m => m.role !== 'system').map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(p.model) + ':generateContent?key=' + encodeURIComponent(key), {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: maxTokens, temperature: 0.2 } })
    });
    const d = await r.json(); if (!r.ok) throw new Error('Gemini request failed: ' + (d.error?.message || r.status));
    return (d.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('\n');
  }
  if (providerId === 'cohere') {
    const r = await fetch('https://api.cohere.com/v2/chat', {
      method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens, messages: messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user', content: m.content })) })
    });
    const d = await r.json(); if (!r.ok) throw new Error('Cohere request failed: ' + (d.message || r.status));
    return (d.message?.content || []).map(x => x.text || '').join('\n');
  }
  const r = await fetch(p.base + '/chat/completions', {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({ model: p.model, temperature: 0.2, max_tokens: maxTokens, messages })
  });
  const d = await r.json(); if (!r.ok) throw new Error(p.label + ' request failed: ' + (d.error?.message || r.status));
  return d.choices?.[0]?.message?.content || '';
}

async function chatWithFallback(preferredId, messages, opts = {}) {
  const available = configuredProviders().filter(p => p.kind === 'model' && p.configured);
  const preferred = available.find(p => p.id === preferredId);
  const ordered = [...(preferred ? [preferred] : []), ...available.filter(p => p.id !== preferredId)];
  const failures = [];
  for (const provider of ordered) {
    try {
      const output = await chat(provider.id, messages, opts);
      if (output && String(output).trim()) {
        if (failures.length) console.warn('[AI failover]', JSON.stringify({ failedProviders: failures, activeProvider: provider.id, reason: 'primary unavailable or quota limited' }));
        return { output: String(output), providerId: provider.id, fallbackUsed: failures.length > 0 };
      }
      failures.push(provider.id + ': empty response');
    } catch (error) {
      const message = String(error && error.message || error).slice(0, 240);
      failures.push(provider.id + ': ' + message);
      console.warn('[AI provider unavailable]', JSON.stringify({ provider: provider.id, reason: message }));
    }
  }
  throw new Error('All configured AI models are temporarily unavailable.');
}
module.exports = { PROVIDERS, configuredProviders, chat, chatWithFallback, keyFor };