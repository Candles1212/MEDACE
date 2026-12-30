const { chatWithFallback, configuredProviders } = require('../lib/ai');
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const available = configuredProviders().filter(p => p.kind === 'model' && p.configured);
  if (!available.length) return res.status(503).json({ error: 'Configure at least one AI model provider in Vercel.' });
  try {
    const question = String(req.body?.question || '').slice(0, 2000);
    const report = String(req.body?.report || '').slice(0, 28000);
    const sources = JSON.stringify(req.body?.sources || []).slice(0, 5000);
    if (!question || !report) return res.status(400).json({ error: 'Question and report are required.' });
    const requested = String(req.body?.provider || '').toLowerCase();
    const provider = available.find(p => p.id === requested) || available[0];
    const result = await chatWithFallback(provider.id, [
      { role: 'system', content: 'Answer follow-up questions using only the supplied research report and sources. Do not invent evidence. Preserve citations when relevant.' },
      { role: 'user', content: 'REPORT:\\n' + report + '\\n\\nSOURCES:\\n' + sources + '\\n\\nQUESTION:\\n' + question }
    ], { maxTokens: 1200 });
    return res.status(200).json({ answer: result.output || 'No answer returned.' });
  } catch (e) {
    console.error('[ResearchMate follow-up failed]', e.message);
    return res.status(500).json({ error: 'The answer is temporarily unavailable. Please try again.' });
  }
};