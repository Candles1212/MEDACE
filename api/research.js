const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');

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
    if (!process.env.OPENAI_API_KEY || !process.env.TAVILY_API_KEY)
      return reply(res, 503, { error: 'Configure OPENAI_API_KEY and TAVILY_API_KEY in Vercel environment variables.' });
    const topic = String(req.body?.topic || '').trim().slice(0, 1200);
    const docs = await extractDocuments(req.body?.documents);
    if (!topic && !docs.length) return reply(res, 400, { error: 'Provide a topic or a supported document.' });
    const query = topic || 'Analyse the uploaded document and provide reliable academic context';
    const search = await fetch('https://api.tavily.com/search', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query, search_depth: 'advanced', max_results: 8, include_answer: false })
    });
    if (!search.ok) throw new Error('Web search provider returned an error.');
    const searchData = await search.json();
    const sources = (searchData.results || []).map((s, i) => ({
      id: 'S' + (i + 1), title: s.title || ('Source ' + (i + 1)), url: s.url || '', content: String(s.content || '').slice(0, 4000)
    })).filter(s => s.url);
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
    const ai = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4.1-mini', temperature: 0.2, messages: [
        { role: 'system', content: 'You are a careful academic research assistant. Be precise and cite sources.' },
        { role: 'user', content: prompt }
      ] })
    });
    if (!ai.ok) throw new Error('AI report generation failed. Check the OpenAI API configuration.');
    const data = await ai.json();
    const report = data.choices?.[0]?.message?.content || '';
    if (!report) throw new Error('The AI service returned an empty report.');
    return reply(res, 200, { report, sources: sources.map(({ id, title, url, content }) => ({ id, title, url, content })) });
  } catch (e) {
    return reply(res, 500, { error: e.message || 'Unexpected research error.' });
  }
};