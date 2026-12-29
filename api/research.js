const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const { chat, configuredProviders, keyFor, PROVIDERS } = require('../lib/ai');

function reply(res, code, data) { return res.status(code).json(data); }
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}
async function extractDocuments(items) {
  const out = [];
  for (const item of (items || []).slice(0, 4)) {
    if (!item || typeof item.data !== 'string') continue;
    const buffer = Buffer.from(item.data, 'base64');
    if (buffer.length > 4 * 1024 * 1024) throw new Error('Each uploaded file must be 4 MB or smaller.');
    const name = String(item.name || 'document').slice(0, 150);
    const ext = name.toLowerCase().split('.').pop();
    let text = '';
    if (ext === 'pdf') text = (await pdfParse(buffer)).text || '';
    else if (ext === 'docx') text = (await mammoth.extractRawText({ buffer })).value || '';
    else if (ext === 'txt' || ext === 'md') text = buffer.toString('utf8');
    out.push({ name, text: text.slice(0, 16000) });
  }
  return out;
}
module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return reply(res, 405, { error: 'Method not allowed.' });
  try {
    const modelProviders = configuredProviders().filter(p => p.kind === 'model' && p.configured);
    const searchProviders = configuredProviders().filter(p => p.kind === 'search' && p.configured);
    if (!modelProviders.length) return reply(res, 503, { error: 'Configure at least one AI model provider in Vercel Environment Variables.' });
    if (!searchProviders.length) return reply(res, 503, { error: 'Configure at least one search provider: Tavily, Exa or Firecrawl.' });
    const topic = String(req.body?.topic || '').trim().slice(0, 1200);
    const docs = await extractDocuments(req.body?.documents);
    if (!topic && !docs.length) return reply(res, 400, { error: 'Provide a topic or a supported document.' });
    const query = topic || 'Analyse the uploaded document and provide reliable academic context';
    const rawResults = [];
    if (process.env.TAVILY_API_KEY) {
      const r = await fetch('https://api.tavily.com/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query, search_depth: 'advanced', max_results: 6, include_answer: false })
      });
      if (r.ok) { const d = await r.json(); rawResults.push(...(d.results || []).map(s => ({ title: s.title, url: s.url, content: s.content }))); }
    }
    if (process.env.EXA_API_KEY) {
      const r = await fetch('https://api.exa.ai/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.EXA_API_KEY },
        body: JSON.stringify({ query, type: 'auto', numResults: 5, contents: { text: { maxCharacters: 2500 } } })
      });
      if (r.ok) { const d = await r.json(); rawResults.push(...(d.results || []).map(s => ({ title: s.title, url: s.url, content: s.text || s.summary }))); }
    }
    if (process.env.FIRECRAWL_API_KEY) {
      const r = await fetch('https://api.firecrawl.dev/v1/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.FIRECRAWL_API_KEY },
        body: JSON.stringify({ query, limit: 5, scrapeOptions: { formats: ['markdown'] } })
      });
      if (r.ok) { const d = await r.json(); rawResults.push(...(d.data || []).map(s => ({ title: s.title, url: s.url, content: s.markdown || s.description }))); }
    }
    const seen = new Set();
    const sources = rawResults.filter(s => s.url && !seen.has(s.url) && seen.add(s.url)).slice(0, 14).map((s, i) => ({
      id: 'S' + (i + 1), title: s.title || ('Source ' + (i + 1)), url: s.url, content: String(s.content || '').slice(0, 3500)
    }));
    if (!sources.length) return reply(res, 502, { error: 'Search providers returned no usable sources. Check provider keys or try a different topic.' });
    const documentText = docs.map(d => '\nDOCUMENT: ' + d.name + '\n' + d.text).join('\n').slice(0, 36000);
    const sourceText = sources.map(s => '[' + s.id + '] ' + s.title + '\nURL: ' + s.url + '\n' + s.content).join('\n\n');
    const prompt = [
      'Write a detailed, balanced academic research report for ResearchMate AI.',
      'Use only the supplied document extracts and web search extracts. Never invent facts, statistics, quotations, or references.',
      'Cite factual claims with [S1], [S2] markers matching the supplied sources. State when evidence is insufficient.',
      'Structure: title, executive summary, background, key findings, detailed analysis, limitations and evidence gaps, conclusion, further reading.',
      'Separate source-supported facts from interpretation. Do not claim to have read full webpages.',
      'Topic: ' + query,
      'UPLOADED DOCUMENTS:\n' + (documentText || 'None'),
      'WEB SOURCES:\n' + (sourceText || 'No sources returned')
    ].join('\n\n');
    const requestedProvider = String(req.body?.provider || '').toLowerCase();
    const selectedProvider = modelProviders.find(p => p.id === requestedProvider) || modelProviders[0];
    const report = await chat(selectedProvider.id, [
      { role: 'system', content: 'You are a careful academic research assistant. Be precise and cite supplied source records.' },
      { role: 'user', content: prompt }
    ], { maxTokens: 1800 });
    if (!report) throw new Error('The AI service returned an empty report.');
    return reply(res, 200, { report, sources: sources.map(({ id, title, url, content }) => ({ id, title, url, content })) });
  } catch (e) {
    return reply(res, 500, { error: e.message || 'Unexpected research error.' });
  }
};