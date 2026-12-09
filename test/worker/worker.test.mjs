import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { cell, normalizePhone } from '../../worker/src/index.js';

const ORIGIN = 'https://exemplo.com.br';
const isFormula = (s) => /^[=+\-@\t\r]/.test(s);

function setup(envExtra = {}, { sheetStatus = 200, sheetThrows = false, kvThrows = false } = {}) {
  const calls = [];
  const store = new Map();
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('script.test') && sheetThrows) throw new Error('down');
    if (String(url).includes('script.test')) return new Response('{"ok":true}', { status: sheetStatus });
    if (String(url).includes('turnstile')) return new Response(JSON.stringify({ success: init.body.get('response') === 'good' }));
    return new Response('{}', { status: 200 });
  };
  const env = {
    ALLOWED_ORIGINS: ORIGIN + ',https://www.exemplo.com.br',
    APPS_SCRIPT_URL: 'https://script.test/exec',
    SHEET_SECRET: 's3',
    EMAIL_GAP_MS: 0,
    RL: kvThrows
      ? { get: async () => { throw new Error('kv'); }, put: async () => { throw new Error('kv'); } }
      : { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) },
    ...envExtra,
  };
  const pending = [];
  const ctx = { waitUntil: (p) => pending.push(p) };
  const call = async (path, body, headers = { Origin: ORIGIN }, method = 'POST') => {
    const r = await worker.fetch(new Request('https://api.test' + path, { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined }), env, ctx);
    await Promise.all(pending);
    return r;
  };
  const sheetBody = () => JSON.parse(calls.find((c) => c.url.includes('script.test')).init.body);
  return { env, calls, call, store, sheetBody, done: () => (globalThis.fetch = real) };
}
const run = (name, opts, fn) => test(name, async () => { const s = setup(...opts); try { await fn(s); } finally { s.done(); } });
const lead = { nome: 'Ana', email: 'a@b.co', telefone: '(11) 98765-4321', pagina: 'sala', ts: 'good' };

run('origem fora da allowlist -> 403; Referer valido passa', [], async ({ call }) => {
  assert.equal((await call('/api/lead', lead, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('/api/lead', lead, {})).status, 403);
  assert.equal((await call('/api/lead', lead, { Referer: ORIGIN + '/p/x' })).status, 200);
  assert.equal((await call('/api/lead', lead, { Referer: ORIGIN + '.evil.test/' })).status, 403);
});

run('OPTIONS 204 com CORS; GET 405', [], async ({ call }) => {
  const o = await call('/api/lead', null, { Origin: ORIGIN }, 'OPTIONS');
  assert.equal(o.status, 204);
  assert.equal(o.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.equal((await call('/api/lead', null, { Origin: ORIGIN }, 'GET')).status, 405);
});

run('rate limit 429 apos 30; KV quebrado e fail-open', [], async ({ call, store }) => {
  store.set('rl:0.0.0.0', '30');
  assert.equal((await call('/api/comentario', { comentario: 'oi' })).status, 429);
});
run('KV falhando nao bloqueia', [{}, { kvThrows: true }], async ({ call }) => {
  assert.equal((await call('/api/comentario', { comentario: 'oi' })).status, 200);
});

run('comentario nunca exige Turnstile', [{ TURNSTILE_SECRET: 'x' }], async ({ call, calls, sheetBody }) => {
  const r = await call('/api/comentario', { comentario: 'oi', minutagem: '01:00', pagina: 'sala', nome: 'Ana' });
  assert.equal(r.status, 200);
  assert.equal(calls.some((c) => c.url.includes('turnstile')), false);
  assert.equal(sheetBody().action, 'comentario');
  assert.equal(sheetBody().secret, 's3');
});

run('comentario vazio 400; planilha caiu 502', [{}, { sheetStatus: 500 }], async ({ call }) => {
  assert.equal((await call('/api/comentario', { comentario: '  ' })).status, 400);
  assert.equal((await call('/api/comentario', { comentario: 'oi' })).status, 502);
});
run('comentario com fetch lancando -> 502', [{}, { sheetThrows: true }], async ({ call }) => {
  assert.equal((await call('/api/comentario', { comentario: 'oi' })).status, 502);
});

run('lead exige Turnstile quando ha secret', [{ TURNSTILE_SECRET: 'x' }], async ({ call }) => {
  assert.equal((await call('/api/lead', { ...lead, ts: '' })).status, 403);
  assert.equal((await call('/api/lead', { ...lead, ts: 'bad' })).status, 403);
  assert.equal((await call('/api/lead', lead)).status, 200);
  assert.equal((await call('/api/ficha', { ...lead, ts: 'bad' })).status, 403);
});
run('sem secret, Turnstile pulado', [], async ({ call }) => {
  assert.equal((await call('/api/lead', { ...lead, ts: '' })).status, 200);
});

run('lead chega na planilha com action e telefone normalizado; campos 400', [], async ({ call, sheetBody }) => {
  assert.equal((await call('/api/lead', { nome: '', email: '' })).status, 400);
  assert.equal((await call('/api/lead', lead)).status, 200);
  const b = sheetBody();
  assert.equal(b.action, 'lead');
  assert.equal(b.telefone, "'+5511987654321"); // '+' inicial e prefixado por cell(), a planilha mostra +55...
});

run('lead nao perde resposta se planilha/webhook falham', [{ WEBHOOK_URL: 'https://hook.test/x' }, { sheetThrows: true }], async ({ call }) => {
  assert.equal((await call('/api/lead', lead)).status, 200);
});

run('webhook recebe header e tipo (lead, ficha, evento)', [{ WEBHOOK_URL: 'https://hook.test/x', WEBHOOK_SECRET: 'hs' }], async ({ call, calls }) => {
  await call('/api/lead', lead);
  await call('/api/ficha', { ...lead, respostas: { q: 'a' } });
  await call('/api/evento', { evento: 'sala_tempo', pagina: 'sala', email: 'a@b.co', segundos: 60 });
  const hooks = calls.filter((c) => c.url === 'https://hook.test/x');
  assert.deepEqual(hooks.map((h) => JSON.parse(h.init.body).tipo), ['lead', 'ficha', 'evento']);
  assert.equal(hooks[0].init.headers['X-Webhook-Secret'], 'hs');
  assert.equal(JSON.parse(hooks[0].init.body).lead.email, 'a@b.co');
});

run('evento valida nome e chega com action evento', [], async ({ call, sheetBody }) => {
  assert.equal((await call('/api/evento', { evento: 'hack' })).status, 400);
  assert.equal((await call('/api/evento', { evento: 'sala_entrou', pagina: 'sala', email: 'a@b.co', segundos: 5 })).status, 200);
  assert.equal(sheetBody().action, 'evento');
  assert.equal(sheetBody().segundos, 5);
});

run('ficha chega com action ficha', [], async ({ call, sheetBody }) => {
  assert.equal((await call('/api/ficha', { ...lead, respostas: { faturamento: '10k' } })).status, 200);
  assert.equal(sheetBody().action, 'ficha');
  assert.equal(sheetBody().respostas.faturamento, '10k');
});

run('e-mails Resend: confirmacao + lembretes agendados com lid', [{ RESEND_API_KEY: 'k', TURNSTILE_SECRET: 't', SALA_URL: 'https://exemplo.com.br/sala/', MARCA_NOME: 'Marca', EVENTO_TITULO: 'Aula', EMAIL_REMETENTE: 'no-reply@exemplo.com.br' }], async ({ call, calls }) => {
  const aulaAt = new Date(Date.now() + 3 * 3600e3).toISOString();
  await call('/api/lead', { ...lead, aulaAt });
  const mails = calls.filter((c) => c.url.includes('resend')).map((c) => JSON.parse(c.init.body));
  assert.equal(mails.length, 5);
  assert.equal(mails[0].scheduled_at, undefined);
  assert.ok(mails.slice(1).every((m) => m.scheduled_at));
  assert.match(mails[0].html, /sala\/\?lid=/);
  assert.equal(mails[0].from, 'Marca <no-reply@exemplo.com.br>');
});

test('cell(): payloads perigosos saem prefixados (a)', () => {
  for (const p of ['=HYPERLINK("http://x.test","a")', '+1', '-2+3', '@SOMA(A1)', '\t=1', '\r=1']) {
    assert.equal(isFormula(p), true, 'detector pega o cru: ' + JSON.stringify(p));
    const s = cell(p);
    assert.equal(s, "'" + p);
    assert.equal(isFormula(s), false);
  }
});
test('cell(): textos legitimos intactos (b)', () => {
  for (const t of ['Olá, tudo bem?', 'R$ 50', 'a-b', 'a@b.co', '']) assert.equal(cell(t), t);
});

run('anti-injection ponta a ponta na planilha (comentario, lead, ficha, evento)', [], async ({ call, calls }) => {
  const evil = '=HYPERLINK("http://x.test")';
  await call('/api/comentario', { comentario: evil, nome: '+1', pagina: 'p' });
  await call('/api/lead', { ...lead, nome: '-2+3', params: { '@k': '\t=1' } });
  await call('/api/ficha', { ...lead, nome: '@SOMA', respostas: { q: evil } });
  await call('/api/evento', { evento: 'sala_entrou', email: '=a@b.co', params: { x: evil } });
  const bodies = calls.filter((c) => c.url.includes('script.test')).map((c) => JSON.parse(c.init.body));
  assert.equal(bodies.length, 4);
  const walk = (v, f) => { if (typeof v === 'string') f(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { f(k); walk(x, f); } };
  for (const b of bodies) walk(b, (s) => assert.equal(isFormula(s), false, 'string crua perigosa: ' + JSON.stringify(s)));
  assert.equal(bodies[0].comentario, "'" + evil);
  assert.equal(bodies[1].nome, "'-2+3");
});
run('legitimos intactos ponta a ponta', [], async ({ call, sheetBody }) => {
  await call('/api/comentario', { comentario: 'Olá, tudo bem?', nome: 'a-b', email: 'a@b.co', minutagem: '', pagina: 'R$ 50' });
  const b = sheetBody();
  assert.deepEqual([b.comentario, b.nome, b.email, b.minutagem, b.pagina], ['Olá, tudo bem?', 'a-b', 'a@b.co', '', 'R$ 50']);
});

test('normalizePhone: BR, com 55, internacional, invalido', () => {
  assert.equal(normalizePhone('11987654321'), '+5511987654321');
  assert.equal(normalizePhone('+55 11 98765-4321'), '+5511987654321');
  assert.equal(normalizePhone('+1 415 555 0101'), '+14155550101');
  assert.equal(normalizePhone('123'), '123');
});

const mailEnv = { RESEND_API_KEY: 'k', TURNSTILE_SECRET: 't', SALA_URL: 'https://exemplo.com.br/sala/', MARCA_NOME: 'Marca' };
run('from do Resend: remetente ja com nome fica como esta', [{ ...mailEnv, EMAIL_REMETENTE: 'Marca <aula@exemplo.com>' }], async ({ call, calls }) => {
  await call('/api/lead', lead);
  assert.equal(JSON.parse(calls.find((c) => c.url.includes('resend')).init.body).from, 'Marca <aula@exemplo.com>');
});
run('from do Resend: endereco puro ganha o nome da marca', [{ ...mailEnv, EMAIL_REMETENTE: 'aula@exemplo.com' }], async ({ call, calls }) => {
  await call('/api/lead', lead);
  assert.equal(JSON.parse(calls.find((c) => c.url.includes('resend')).init.body).from, 'Marca <aula@exemplo.com>');
});
run('sem TURNSTILE_SECRET nao envia e-mail', [{ ...mailEnv, EMAIL_REMETENTE: 'aula@exemplo.com', TURNSTILE_SECRET: undefined }], async ({ call, calls }) => {
  assert.equal((await call('/api/lead', lead)).status, 200);
  assert.equal(calls.some((c) => c.url.includes('resend')), false);
});
run('SHEET_SECRET com "-" inicial chega intacto', [{ SHEET_SECRET: '-abc' }], async ({ call, sheetBody }) => {
  await call('/api/comentario', { comentario: 'oi' });
  assert.equal(sheetBody().secret, '-abc');
});
run('falhas de Turnstile contam no rate limit', [{ TURNSTILE_SECRET: 'x' }], async ({ call }) => {
  for (let i = 0; i < 30; i++) assert.equal((await call('/api/lead', { ...lead, ts: 'bad' })).status, 403);
  assert.equal((await call('/api/lead', { ...lead, ts: 'bad' })).status, 429);
});
