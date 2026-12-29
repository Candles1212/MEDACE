module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'Configure OPENAI_API_KEY in Vercel.' });
  try {
    const question = String(req.body?.question || '').slice(0, 2000);
    const report = String(req.body?.report || '').slice(0, 28000);
    const sources = JSON.stringify(req.body?.sources || []).slice(0, 5000);
    if (!question || !report) return res.status(400).json({ error: 'Question and report are required.' });
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
      body: JSON.stringify({ model: process.env.OPENAI_MODEL || 'gpt-4.1-mini', temperature: 0.2, messages: [
        { role: 'system', content: 'Answer follow-up questions using only the supplied research report and sources. Do not invent evidence. Preserve citations when relevant.' },
        { role: 'user', content: 'REPORT:\n' + report + '\n\nSOURCES:\n' + sources + '\n\nQUESTION:\n' + question }
      ] })
    });
    if (!response.ok) throw new Error('AI chat request failed. Check OpenAI configuration.');
    const data = await response.json();
    return res.status(200).json({ answer: data.choices?.[0]?.message?.content || 'No answer returned.' });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Unexpected chat error.' });
  }
};