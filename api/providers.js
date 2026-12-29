const { configuredProviders } = require('../lib/ai');
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  return res.status(200).json({ providers: configuredProviders(), credentialMode: 'server-environment', note: 'API keys are never returned to the browser.' });
};