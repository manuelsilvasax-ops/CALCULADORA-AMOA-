// Lê declarações de tempo de serviço digitalizadas (imagens) com o Claude, através do Vercel AI Gateway.
// Só a direção pode usar: o pedido traz a sessão Supabase e confirmamos com a RPC sou_direcao().
const SB_URL = 'https://alnnjuseidqavtlnfolf.supabase.co';
const SB_KEY = 'sb_publishable_MOvX9YqFHWkJV-JT5zjBMQ_j9Z5n5uL';
const MODELO = 'anthropic/claude-sonnet-5.5';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ erro: 'método' });
  const jwt = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return res.status(401).json({ erro: 'sem_sessao' });
  try {
    const r = await fetch(SB_URL + '/rest/v1/rpc/sou_direcao', {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
      body: '{}'
    });
    if (!r.ok || (await r.json()) !== true) return res.status(403).json({ erro: 'sem_permissao' });
  } catch (e) { return res.status(502).json({ erro: 'supabase' }); }

  const { prompt, imagens } = req.body || {};
  if (typeof prompt !== 'string' || !Array.isArray(imagens) || !imagens.length || imagens.length > 4 ||
      !imagens.every(u => typeof u === 'string' && /^data:image\/(jpeg|png);base64,/.test(u)))
    return res.status(400).json({ erro: 'pedido' });

  const token = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
  if (!token) return res.status(500).json({ erro: 'sem_gateway' });
  try {
    const g = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODELO, max_tokens: 4000, temperature: 0,
        messages: [{ role: 'user', content: [
          ...imagens.map(u => ({ type: 'image_url', image_url: { url: u } })),
          { type: 'text', text: prompt }
        ] }]
      })
    });
    const j = await g.json().catch(() => null);
    if (!g.ok) return res.status(502).json({ erro: 'gateway', estado: g.status, detalhe: j && j.error && j.error.message });
    const txt = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    const m = String(txt).match(/\[[\s\S]*\]/);
    let linhas = [];
    try { linhas = m ? JSON.parse(m[0]) : []; } catch (e) { linhas = []; }
    return res.status(200).json({ linhas });
  } catch (e) { return res.status(502).json({ erro: 'gateway' }); }
};
