const { chat, configuredProviders } = require('../lib/ai');
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const available = configuredProviders().filter(p => p.kind === 'model' && p.configured);
  if (!available.length) return res.status(503).json({ error: 'Rewrite is temporarily unavailable. Please try again later.' });
  const report = String(req.body?.report || '').slice(0, 28000);
  const instruction = String(req.body?.instruction || '').trim().slice(0, 1500);
  const sources = (Array.isArray(req.body?.sources) ? req.body.sources : []).slice(0, 25);
  if (!report || !instruction) return res.status(400).json({ error: 'A report and rewrite instruction are required.' });
  const preferred = String(req.body?.provider || '').toLowerCase();
  const ordered = [...available].sort((a, b) => (a.id === preferred ? -1 : b.id === preferred ? 1 : 0));
  for (const provider of ordered) {
    try {
      const result = await chat(provider.id, [
        { role: 'system', content: 'You are an academic editor. Rewrite the supplied report according to the requested changes. Preserve accurate facts, source IDs, citations, important caveats and the overall academic integrity. Do not invent sources or claims. Return the complete revised report in polished Markdown only.' },
        { role: 'user', content: 'REWRITE INSTRUCTION:\n' + instruction + '\n\nCURRENT REPORT:\n' + report + '\n\nSOURCE RECORDS:\n' + JSON.stringify(sources).slice(0, 7000) }
      ], { maxTokens: 1800 });
      if (result && result.trim()) return res.status(200).json({ report: result });
    } catch (_) { /* Silently try the next configured model. */ }
  }
  return res.status(502).json({ error: 'The report could not be rewritten right now. Please try again.' });
};