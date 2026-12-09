// Regra do simulive. ESM puro, sem DOM. O build inlina este arquivo nas paginas (remove `export `).
// Tempos em ms (epoch) e posicoes em segundos. `cfg` = bloco `evento` do config.

const dtf = {};
function partes(ts, tz) {
  const f = dtf[tz] || (dtf[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
  const o = {};
  for (const p of f.formatToParts(new Date(ts))) if (p.type !== 'literal') o[p.type] = parseInt(p.value, 10);
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second };
}
// diferenca (ms) entre o relogio de parede em `tz` lido como UTC e o UTC real
function deslocamento(ts, tz) {
  const p = partes(ts, tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ts / 1000) * 1000;
}
// instante UTC em que o relogio de `tz` marca y-m-d hh:mm (duas passadas cobrem a virada de horario de verao)
function inicioLocal(y, m, d, hh, mm, tz) {
  const g = Date.UTC(y, m - 1, d, hh, mm);
  const t = g - deslocamento(g, tz);
  return g - deslocamento(t, tz);
}

export function mmss(s) {
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(String(s).trim());
  if (!m) throw new Error('tempo invalido (use MM:SS): ' + s);
  return +m[1] * 60 + +m[2];
}
export function fmtMmss(seg) {
  seg = Math.max(0, Math.floor(seg));
  return String(Math.floor(seg / 60)).padStart(2, '0') + ':' + String(seg % 60).padStart(2, '0');
}

// Sessoes de ontem a +8 dias, em ordem: [{inicio, fim}]
export function sessoes(agora, cfg) {
  const [hh, mm] = cfg.horario.split(':').map(Number);
  const p = partes(agora, cfg.fuso);
  const out = [];
  for (let k = -1; k <= 8; k++) {
    const dia = new Date(Date.UTC(p.y, p.m - 1, p.d + k));
    if (!cfg.dias.includes(dia.getUTCDay())) continue;
    const inicio = inicioLocal(dia.getUTCFullYear(), dia.getUTCMonth() + 1, dia.getUTCDate(), hh, mm, cfg.fuso);
    out.push({ inicio, fim: inicio + cfg.duracao_min * 60000 });
  }
  return out;
}

// Proxima sessao a partir de agora (a que esta no ar conta).
export function proximaSessao(agora, cfg) {
  return sessoes(agora, cfg).find((s) => s.fim > agora) || null;
}

// Posicao atual em segundos dentro da sessao (0..duracao).
export function posicao(agora, sessao) {
  return Math.max(0, Math.min((agora - sessao.inicio) / 1000, (sessao.fim - sessao.inicio) / 1000));
}

const chaveDia = (ts, tz) => { const p = partes(ts, tz); return p.y + '-' + p.m + '-' + p.d; };

// estado: 'antes' (contagem), 'ao_vivo' (com posicao) ou 'encerrado' (a de hoje ja acabou; proxima = a seguinte)
export function estado(agora, cfg) {
  const lista = sessoes(agora, cfg);
  const atual = lista.find((s) => s.inicio <= agora && agora < s.fim);
  if (atual) return { estado: 'ao_vivo', inicio: atual.inicio, fim: atual.fim, posicao: posicao(agora, atual), proxima: lista.find((s) => s.inicio > agora) || null };
  const prox = lista.find((s) => s.inicio > agora) || null;
  const ant = [...lista].reverse().find((s) => s.fim <= agora);
  const hoje = ant && chaveDia(ant.inicio, cfg.fuso) === chaveDia(agora, cfg.fuso);
  return { estado: hoje ? 'encerrado' : 'antes', inicio: prox && prox.inicio, fim: prox && prox.fim, posicao: 0, proxima: prox };
}

// Mensagens do chat com t <= posicao, em ordem de t.
export function mensagensVisiveis(chat, pos) {
  return chat.filter((c) => c.t <= pos).sort((a, b) => a.t - b.t);
}

// Oferta liberada quando a posicao alcanca `liberaEm` ("MM:SS").
export function ofertaLiberada(pos, liberaEm) {
  return pos >= mmss(liberaEm);
}

// ?lid= : base64url de JSON.stringify({nome, email, telefone}), com UTF-8.
export function encodeLid(lead) {
  const bin = String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ nome: lead.nome || '', email: lead.email || '', telefone: lead.telefone || '' })));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeLid(lid) {
  try {
    const b = String(lid).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return o && typeof o === 'object' ? { nome: String(o.nome || ''), email: String(o.email || ''), telefone: String(o.telefone || '') } : null;
  } catch (_) { return null; }
}

// Params a repassar (utm_*, sck, xcod, fbclid, gclid...) de uma query string. `passar` aceita o curinga "utm_*".
export function paramsDe(search, passar) {
  const q = new URLSearchParams(search), o = {};
  for (const [k, v] of q) {
    if (v && passar.some((p) => (p.endsWith('*') ? k.startsWith(p.slice(0, -1)) : k === p))) o[k] = v.slice(0, 200);
  }
  return o;
}

// Link do checkout com os params e o sck. sck: {modo:'fixo'|'repassar', valor}.
// fixo = sempre `valor`; repassar = o sck que chegou, ou `valor` se nao veio. O que ja esta na URL do checkout nao e sobrescrito (exceto sck).
export function linkCheckout(url, params, sck) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params || {})) if (k !== 'sck' && !u.searchParams.has(k)) u.searchParams.set(k, v);
  const valor = sck && sck.modo === 'repassar' && params && params.sck ? params.sck : sck && sck.valor;
  if (valor) u.searchParams.set('sck', valor);
  return u.toString();
}

export function rotuloData(ts, tz) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}
