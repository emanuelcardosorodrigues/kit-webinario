#!/usr/bin/env node
// node scripts/build.mjs [--config caminho]  ->  dist/<slug>/index.html (+ chat.json) e worker/wrangler.toml
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.indexOf('--config');
const CONFIG = resolve(arg > 0 ? process.argv[arg + 1] : join(RAIZ, 'webinario.config.json'));
const DIST = join(RAIZ, 'dist');
const aviso = (m) => console.warn('aviso: ' + m);
const falha = (m) => { console.error('erro: ' + m); process.exit(1); };

const cfg = JSON.parse(readFileSync(CONFIG, 'utf8'));
const get = (o, caminho) => caminho.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);

/* ===== validacao ===== */
const obrigatorios = ['marca.nome', 'marca.apresentador', 'marca.cor_primaria', 'evento.titulo', 'evento.horario', 'evento.fuso', 'evento.dias', 'evento.duracao_min', 'evento.pitch', 'player.tipo', 'oferta.texto_botao', 'oferta.libera_em', 'paginas.base_url', 'paginas.slug_captura', 'paginas.slug_sala', 'paginas.slug_obrigado', 'paginas.slug_ficha', 'backend.api_base', 'tracking.params', 'tracking.sck.modo', 'worker.allowed_origins', 'worker.email_remetente'];
const erros = obrigatorios.filter((k) => { const v = get(cfg, k); return v == null || v === '' || (Array.isArray(v) && !v.length); }).map((k) => `campo obrigatorio ausente: ${k}`);
if (!/^\d{1,2}:\d{2}$/.test(cfg.evento?.horario || '')) erros.push('evento.horario deve ser HH:MM');
for (const k of ['evento.pitch', 'oferta.libera_em']) if (!/^\d{1,3}:[0-5]\d$/.test(get(cfg, k) || '')) erros.push(`${k} deve ser MM:SS`);
if (!Array.isArray(cfg.evento?.dias) || cfg.evento.dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) erros.push('evento.dias deve ser lista de 0 (domingo) a 6 (sabado)');
try { new Intl.DateTimeFormat('en', { timeZone: cfg.evento?.fuso }); } catch (_) { erros.push('evento.fuso invalido: ' + cfg.evento?.fuso); }
if (!['vturb', 'youtube', 'mp4'].includes(cfg.player?.tipo)) erros.push('player.tipo deve ser vturb, youtube ou mp4');
if (!['sala', 'obrigado'].includes(cfg.paginas?.apos_captura || 'sala')) erros.push('paginas.apos_captura deve ser sala ou obrigado');
if (!['fixo', 'repassar'].includes(cfg.tracking?.sck?.modo)) erros.push('tracking.sck.modo deve ser fixo ou repassar');
const slugs = ['captura', 'sala', 'obrigado', 'ficha'].map((n) => cfg.paginas?.['slug_' + n]);
if (new Set(slugs).size !== slugs.length) erros.push('paginas.slug_* devem ser distintos');
const chatArq = resolve(dirname(CONFIG), cfg.evento?.chat || 'chat.json');
if (!existsSync(chatArq)) erros.push('evento.chat nao encontrado: ' + chatArq);
if (erros.length) falha('config invalido (' + CONFIG + ')\n - ' + erros.join('\n - '));
const p = cfg.player;
if (p.tipo === 'vturb' && !(p.conta && p.id)) aviso('player vturb sem conta/id: a sala mostrara um placeholder');
if (p.tipo === 'youtube' && !p.id) aviso('player youtube sem id: a sala mostrara um placeholder');
if (p.tipo === 'mp4' && !p.src) aviso('player mp4 sem src: a sala mostrara um placeholder');
if (!cfg.oferta.url_checkout) falha('oferta.url_checkout obrigatorio');
if (!cfg.backend.turnstile_site_key) aviso('sem turnstile_site_key: formularios sem verificacao anti-bot');

/* ===== marcadores ===== */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const base = cfg.paginas.base_url.replace(/\/+$/, '');
const urls = { captura: 0, sala: 0, obrigado: 0, ficha: 0 };
for (const k of Object.keys(urls)) urls[k] = `${base}/${cfg.paginas['slug_' + k]}/`;
const jsonInline = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const clienteCfg = (slug) => ({ slug, marca: { nome: cfg.marca.nome }, evento: cfg.evento, player: cfg.player, oferta: cfg.oferta, paginas: { apos_captura: cfg.paginas.apos_captura || 'sala' }, urls, backend: { api_base: cfg.backend.api_base.replace(/\/+$/, '') }, tracking: { params: cfg.tracking.params, sck: cfg.tracking.sck } });
const m = cfg.marca;
const cssVars = `:root{--pr:${m.cor_primaria};--bg:${m.cor_fundo || '#0f1115'};--tx:${m.cor_texto || '#f2f2f2'}}`;
const key = cfg.backend.turnstile_site_key;
const gtm = cfg.tracking.gtm_id;
const simulive = readFileSync(join(RAIZ, 'src/simulive.js'), 'utf8').replace(/^export /gm, '');
const brutos = {
  __css: cssVars + readFileSync(join(RAIZ, 'src/base.css'), 'utf8'),
  __simulive: simulive,
  __common: readFileSync(join(RAIZ, 'src/common.js'), 'utf8'),
  __marca_html: m.logo ? `<img src="${esc(m.logo)}" alt="${esc(m.nome)}">` : esc(m.nome),
  __gtm: gtm ? `<script>(function(){try{var q=new URLSearchParams(location.search),l=q.get('lid');if(l){sessionStorage.setItem('kw_lid',l);q.delete('lid');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash)}}catch(e){}})()</script><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(gtm)});</script>` : '',
  __turnstile: key ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : '',
  __turnstile_widget: key ? `<div class="cf-turnstile" data-sitekey="${esc(key)}"></div>` : '',
  __ficha_campos: (cfg.ficha?.perguntas || []).map((q, i) => {
    const id = `q${i}`, r = esc(q.rotulo), d = `data-q="${esc(q.id)}"`;
    const campo = q.tipo === 'opcoes' ? `<select id="${id}" ${d}><option value="">Escolha...</option>${(q.opcoes || []).map((o) => `<option>${esc(o)}</option>`).join('')}</select>`
      : q.tipo === 'longo' ? `<textarea id="${id}" ${d}></textarea>` : `<input id="${id}" ${d}>`;
    return `<div class="fld"><label for="${id}">${r}</label>${campo}</div>`;
  }).join('\n'),
};
const extras = { _sala_url: urls.sala };
function preencher(txt, cfgCliente, onde, escapa = esc) {
  const dados = { ...brutos, __cfg: jsonInline(cfgCliente) };
  const v = (k) => (k.startsWith('__') ? dados[k] : k.startsWith('_') ? extras[k] : get(cfg, k));
  return txt.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
    const val = v(k);
    if (val === undefined || val === null) falha(`marcador {{${k}}} sem valor em ${onde}`);
    const s = Array.isArray(val) ? val.join(',') : typeof val === 'object' ? JSON.stringify(val) : String(val);
    return k.startsWith('__') ? s : escapa(s);
  });
}

/* ===== saida ===== */
rmSync(DIST, { recursive: true, force: true });
const chat = readFileSync(chatArq, 'utf8');
JSON.parse(chat);
for (const nome of ['captura', 'sala', 'obrigado', 'ficha']) {
  const slug = cfg.paginas['slug_' + nome];
  const html = preencher(readFileSync(join(RAIZ, 'pages', nome, 'index.html'), 'utf8'), clienteCfg(slug), `pages/${nome}`);
  mkdirSync(join(DIST, slug), { recursive: true });
  writeFileSync(join(DIST, slug, 'index.html'), html);
  if (nome === 'sala') writeFileSync(join(DIST, slug, 'chat.json'), chat);
}

const ex = join(RAIZ, 'worker/wrangler.toml.example');
if (existsSync(ex)) {
  const toml = preencher(readFileSync(ex, 'utf8'), {}, 'worker/wrangler.toml.example', (t) => t.replace(/\\/g, '\\\\').replace(/"/g, '\\"'));
  const alvo = join(RAIZ, 'worker/wrangler.toml');
  if (!existsSync(alvo)) writeFileSync(alvo, toml);
  else {
    // ja existe (id do KV, rotas colados pelo dono): so atualiza as variaveis vindas do config
    const novo = Object.fromEntries(toml.split('\n').map((l) => l.match(/^(ALLOWED_ORIGINS|SALA_URL|MARCA_NOME|EVENTO_TITULO|EMAIL_REMETENTE) = .*$/)).filter(Boolean).map((m) => [m[1], m[0]]));
    writeFileSync(alvo, readFileSync(alvo, 'utf8').replace(/^(ALLOWED_ORIGINS|SALA_URL|MARCA_NOME|EVENTO_TITULO|EMAIL_REMETENTE) = .*$/gm, (_, k) => novo[k]));
  }
} else aviso('worker/wrangler.toml.example nao existe: wrangler.toml nao gerado');

/* ===== nada de marcador sobrando ===== */
const sobras = [];
(function varrer(d) {
  for (const f of readdirSync(d)) {
    const c = join(d, f);
    if (statSync(c).isDirectory()) varrer(c);
    else if (/\{\{/.test(readFileSync(c, 'utf8'))) sobras.push(c);
  }
})(DIST);
if (sobras.length) falha('marcador {{ nao resolvido em: ' + sobras.join(', '));
console.log('ok: ' + Object.values(urls).join('\n    '));
