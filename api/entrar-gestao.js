// Entrada direta a partir da app de gestão pedagógica da AMOA (sem nova palavra-passe).
//
// A outra app, no SEU SERVIDOR, cria um bilhete e envia o navegador para:
//   https://<calculadora>/api/entrar-gestao?t=<bilhete>
// bilhete = base64url(JSON) + "." + base64url(HMAC-SHA256(LIGACAO_GESTAO_SECRET, base64url(JSON)))
// JSON = { "email": "<email de quem tem sessão na app de gestão>",
//          "exp": <segundos Unix, no máximo 5 minutos à frente>,
//          "jti": "<identificador aleatório, 16 a 100 caracteres>",
//          "prof": "<opcional: email do professor a abrir, só para a direção>" }
//
// Aqui: confirma a assinatura, a validade e que o bilhete não foi usado; confirma que o email
// é da direção ou de um professor com ficha; gera um link de entrada Supabase de uso único e
// devolve o navegador à calculadora, que abre a sessão com ele.
const crypto = require('crypto');

const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const okEmail = e => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

module.exports = async (req, res) => {
  const volta = (frag) => { res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer'); res.writeHead(302, { Location: '/#' + frag }); res.end(); };
  const erro = c => volta('gestao_erro=' + c);
  if (req.method !== 'GET') return res.status(405).end();

  const SEGREDO = process.env.LIGACAO_GESTAO_SECRET, URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SEGREDO || !URL || !KEY) return erro('config');

  // 1. assinatura
  const t = String((req.query && req.query.t) || '');
  const [corpo, assin] = t.split('.');
  if (!corpo || !assin || t.length > 2000) return erro('bilhete');
  const certa = crypto.createHmac('sha256', SEGREDO).update(corpo).digest();
  const dada = fromB64u(assin);
  if (dada.length !== certa.length || !crypto.timingSafeEqual(dada, certa)) return erro('bilhete');

  // 2. conteúdo e validade
  let p; try { p = JSON.parse(fromB64u(corpo).toString('utf8')) } catch (e) { return erro('bilhete') }
  const agora = Math.floor(Date.now() / 1000);
  const email = String(p.email || '').trim().toLowerCase();
  const prof = p.prof ? String(p.prof).trim().toLowerCase() : '';
  if (!okEmail(email) || (prof && !okEmail(prof))) return erro('bilhete');
  if (typeof p.exp !== 'number' || p.exp < agora || p.exp > agora + 300) return erro('expirado');
  if (typeof p.jti !== 'string' || p.jti.length < 16 || p.jti.length > 100) return erro('bilhete');

  const H = { apikey: KEY, 'Content-Type': 'application/json' };
  if (!KEY.startsWith('sb_')) H.Authorization = 'Bearer ' + KEY; // chave antiga (JWT) também vai no Authorization

  try {
    // 3. uso único
    const u = await fetch(URL + '/rest/v1/ligacao_bilhetes', { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ jti: p.jti, email }) });
    if (u.status === 409) return erro('usado');
    if (!u.ok) return erro('servidor');

    // 4. só direção ou professores com ficha
    const [ra, rp] = await Promise.all([
      fetch(URL + '/rest/v1/admin_emails?select=email', { headers: H }),
      fetch(URL + '/rest/v1/professores?select=email:data->>email', { headers: H })
    ]);
    if (!ra.ok || !rp.ok) return erro('servidor');
    const adm = (await ra.json()).some(x => String(x.email || '').toLowerCase() === email);
    const temFicha = (await rp.json()).some(x => String(x.email || '').toLowerCase() === email);
    if (!adm && !temFicha) return erro('sem_acesso');

    // 5. link de entrada de uso único (cria a conta se ainda não existir)
    const gerar = () => fetch(URL + '/auth/v1/admin/generate_link', { method: 'POST', headers: H, body: JSON.stringify({ type: 'magiclink', email }) });
    let g = await gerar();
    if (!g.ok) {
      const c = await fetch(URL + '/auth/v1/admin/users', { method: 'POST', headers: H, body: JSON.stringify({ email, email_confirm: true }) });
      if (!c.ok && c.status !== 422) return erro('servidor');
      g = await gerar();
      if (!g.ok) return erro('servidor');
    }
    const j = await g.json();
    const th = j.hashed_token || (j.properties && j.properties.hashed_token);
    if (!th) return erro('servidor');
    return volta('gestao=' + encodeURIComponent(th) + (adm && prof ? '&abrir=' + encodeURIComponent(prof) : ''));
  } catch (e) { return erro('servidor') }
};
