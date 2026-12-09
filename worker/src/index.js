// Worker do kit-webinario: /api/lead, /api/comentario, /api/evento, /api/ficha. Zero dependencia.
const MAX = { comentario: 500, minutagem: 12, pagina: 60, nome: 120, email: 200, telefone: 40 };
const RL_LIMIT = 30;
const RL_WINDOW = 60;
const EVENTOS = ['sala_entrou', 'pitch_presente', 'sala_tempo'];
const CTRL = /[\u0000-\u001F\u007F]/g;

const origins = (env) => String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

function cors(env, origin) {
  const list = origins(env);
  return {
    'Access-Control-Allow-Origin': list.includes(origin) ? origin : list[0] || 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export const sanitize = (v, max) => String(v == null ? '' : v).slice(0, max).replace(CTRL, ' ').trim();

// Anti formula-injection: planilha interpreta =,+,-,@,TAB,CR no inicio como formula.
export const cell = (s) => (typeof s === 'string' && /^[=+\-@\t\r]/.test(s) ? "'" + s : s);

// Aplica cell() em toda string de um valor (objetos e listas inclusive, chaves tambem).
export function safe(v) {
  if (typeof v === 'string') return cell(v);
  if (Array.isArray(v)) return v.map(safe);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [cell(k), safe(x)]));
  return v;
}

// BR (10/11 digitos, com ou sem 55) ou internacional com "+" (E.164). Invalido: devolve o texto limpo.
export function normalizePhone(raw) {
  const t = sanitize(raw, MAX.telefone);
  const d = t.replace(/\D/g, '');
  if (t.startsWith('+') && !d.startsWith('55')) return /^[1-9]\d{6,14}$/.test(d) ? '+' + d : t;
  let n = d.length >= 12 && d.startsWith('55') ? d.slice(2) : d;
  return /^[1-9][1-9]\d{8,9}$/.test(n) ? '+55' + n : t;
}

function dict(raw, maxKeys = 80) {
  const o = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return o;
  let n = 0;
  for (const k of Object.keys(raw)) {
    if (n++ >= maxKeys) break;
    o[sanitize(k, 60)] = sanitize(typeof raw[k] === 'object' ? JSON.stringify(raw[k]) : raw[k], 500);
  }
  return o;
}

async function verifyTurnstile(secret, token, ip) {
  if (!secret) return true;
  if (!token) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    return !!(await r.json()).success;
  } catch (_) {
    return false;
  }
}

async function sheet(env, payload) {
  const r = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({ ...safe(payload), secret: env.SHEET_SECRET }), // secret fora do safe(): "-abc" nao pode virar "'-abc"
  });
  if (!r.ok) throw new Error('sheet ' + r.status);
}

function webhook(env, ctx, tipo, pagina, lead, params, dados) {
  if (!env.WEBHOOK_URL) return;
  ctx.waitUntil(
    fetch(env.WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Webhook-Secret': env.WEBHOOK_SECRET || '' },
      body: JSON.stringify({ tipo, em: new Date().toISOString(), pagina, lead, params, dados }),
    }).catch(() => {}),
  );
}

export function encodeLid(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function emailCard(marca, titulo, corpo, link, cta) {
  return `<div style="background:#f4f4f5;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;"><div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;text-align:center;"><h1 style="font-size:22px;margin:0 0 12px;">${esc(titulo)}</h1><p style="font-size:15px;line-height:1.6;margin:0 0 24px;">${esc(corpo)}</p><a href="${esc(link)}" style="display:inline-block;background:#111;color:#fff;font-weight:bold;text-decoration:none;padding:14px 30px;border-radius:8px;">${esc(cta)}</a><p style="color:#888;font-size:12px;margin:24px 0 0;">${esc(marca)}</p></div></div>`;
}

export function sequencia(titulo) {
  return [
    { off: null, subject: `Inscricao confirmada: ${titulo}`, titulo: 'Sua vaga esta garantida', corpo: 'Salve este e-mail: o link abre a transmissao quando comecar. Separe um tempo sem interrupcao.', cta: 'Entrar na aula ao vivo' },
    { off: -60, subject: `Falta 1 hora: ${titulo}`, titulo: 'Falta 1 hora', corpo: 'Daqui a pouco a gente comeca. Deixe este link salvo e entre alguns minutos antes.', cta: 'Entrar na aula ao vivo' },
    { off: -15, subject: 'Faltam 15 minutos', titulo: 'Faltam 15 minutos', corpo: 'Entre agora e deixe a sala aberta para nao perder o comeco.', cta: 'Entrar na aula ao vivo' },
    { off: 0, subject: `Estamos ao vivo: ${titulo}`, titulo: 'Estamos ao vivo', corpo: 'A aula comecou. Clique e entre agora.', cta: 'Entrar ao vivo' },
    { off: 10, subject: 'Ja comecamos', titulo: 'Onde voce esta?', corpo: 'A aula ja comecou e o seu lugar esta esperando. Ainda da tempo de pegar o essencial.', cta: 'Entrar agora' },
  ];
}

async function enviarEmails(env, lead, aulaAt) {
  if (!env.RESEND_API_KEY || !lead.email || !env.SALA_URL) return;
  const marca = env.MARCA_NOME || '';
  const rem = env.EMAIL_REMETENTE;
  const from = rem ? (rem.includes('<') || !marca ? rem : `${marca} <${rem}>`) : null;
  if (!from) return;
  const link = env.SALA_URL + (env.SALA_URL.includes('?') ? '&' : '?') + 'lid=' + encodeLid(lead);
  const base = Date.parse(aulaAt || '');
  const now = Date.now();
  for (const e of sequencia(env.EVENTO_TITULO || marca)) {
    const payload = { from, to: [lead.email], subject: e.subject, html: emailCard(marca, e.titulo, e.corpo, link, e.cta) };
    if (e.off !== null) {
      if (!base) continue;
      const t = base + e.off * 6e4;
      if (t <= now + 2e4) continue;
      payload.scheduled_at = new Date(t).toISOString();
    }
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) console.log('resend falhou', r.status);
    } catch (_) {}
    await new Promise((r) => setTimeout(r, env.EMAIL_GAP_MS ?? 600)); // limite de taxa do Resend
  }
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const out = (obj, status) =>
      new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors(env, origin) } });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, origin) });
    if (request.method !== 'POST') return out({ ok: false, error: 'method' }, 405);

    const list = origins(env);
    const referer = request.headers.get('Referer') || '';
    if (!list.includes(origin) && !list.some((o) => referer.startsWith(o + '/') || referer === o)) {
      return out({ ok: false, error: 'origin' }, 403);
    }

    const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
    const rlKey = `rl:${ip}`;
    let count = 0;
    try { count = parseInt((await env.RL.get(rlKey)) || '0', 10) || 0; } catch (_) {} // fail-open
    if (count >= RL_LIMIT) return out({ ok: false, error: 'rate' }, 429);

    const path = new URL(request.url).pathname;
    if (!['/api/lead', '/api/comentario', '/api/evento', '/api/ficha'].includes(path)) return out({ ok: false, error: 'rota' }, 404);

    let body;
    try { body = await request.json(); } catch (_) { return out({ ok: false, error: 'json' }, 400); }
    if (!body || typeof body !== 'object') return out({ ok: false, error: 'json' }, 400);

    try { await env.RL.put(rlKey, String(count + 1), { expirationTtl: RL_WINDOW }); } catch (_) {} // conta antes do Turnstile: falhas tambem contam
    if (path === '/api/lead' || path === '/api/ficha') {
      if (!(await verifyTurnstile(env.TURNSTILE_SECRET, body.ts, ip))) return out({ ok: false, error: 'turnstile' }, 403);
    }

    const pagina = sanitize(body.pagina, MAX.pagina);
    const nome = sanitize(body.nome, MAX.nome);
    const email = sanitize(body.email, MAX.email);
    const telefone = normalizePhone(body.telefone);
    const lead = { nome, email, telefone };

    if (path === '/api/comentario') {
      const comentario = sanitize(body.comentario, MAX.comentario);
      if (!comentario) return out({ ok: false, error: 'vazio' }, 400);
      try {
        await sheet(env, { action: 'comentario', comentario, minutagem: sanitize(body.minutagem, MAX.minutagem), pagina, nome, email, telefone, ip });
      } catch (_) {
        return out({ ok: false, error: 'upstream' }, 502);
      }
      return out({ ok: true }, 200);
    }

    if (path === '/api/evento') {
      const evento = sanitize(body.evento, 40);
      if (!EVENTOS.includes(evento)) return out({ ok: false, error: 'evento' }, 400);
      const segundos = Math.max(0, Math.min(86400, Math.floor(Number(body.segundos)) || 0));
      const params = dict(body.params);
      try {
        await sheet(env, { action: 'evento', evento, pagina, email, segundos, params, ip });
      } catch (_) {
        return out({ ok: false, error: 'upstream' }, 502);
      }
      webhook(env, ctx, 'evento', pagina, { email }, params, { evento, segundos });
      return out({ ok: true }, 200);
    }

    // lead e ficha: exigem nome e e-mail; planilha/webhook/e-mail nunca derrubam a resposta
    if (!nome || !email) return out({ ok: false, error: 'campos' }, 400);
    const params = dict(body.params);
    if (path === '/api/ficha') {
      const respostas = dict(body.respostas, 60);
      try { await sheet(env, { action: 'ficha', ...lead, pagina, respostas, params, ip }); } catch (_) {}
      webhook(env, ctx, 'ficha', pagina, lead, params, { respostas });
      return out({ ok: true }, 200);
    }
    const aulaAt = sanitize(body.aulaAt, 40);
    try { await sheet(env, { action: 'lead', ...lead, pagina, params, aulaAt, ip }); } catch (_) {}
    webhook(env, ctx, 'lead', pagina, lead, params, { aulaAt });
    if (env.RESEND_API_KEY && env.TURNSTILE_SECRET) ctx.waitUntil(enviarEmails(env, lead, aulaAt).catch(() => {}));
    return out({ ok: true }, 200);
  },
};
