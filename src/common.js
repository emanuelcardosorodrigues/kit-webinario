// Helpers de pagina (DOM). Inlinado pelo build depois de simulive.js, dentro do mesmo escopo; `C` = config do cliente.
const $ = (id) => document.getElementById(id);
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
const dl = (o) => { (window.dataLayer = window.dataLayer || []).push(o); };
const PARAMS = paramsDe(location.search, C.tracking.params);
const queryDe = (o) => new URLSearchParams(o).toString();

// ?lid= (ou kw_lid do sessionStorage, guardado pelo script do <head> antes do GTM) grava a identidade em localStorage["kw_lead"] e sai da URL
function carregarLead() {
  const q = new URLSearchParams(location.search);
  let lid = q.get('lid');
  try { lid = lid || sessionStorage.getItem('kw_lid'); sessionStorage.removeItem('kw_lid'); } catch (_) {}
  if (lid) {
    const l = decodeLid(lid);
    if (l && (l.email || l.nome)) lsSet('kw_lead', JSON.stringify(l));
  }
  if (q.has('lid')) {
    q.delete('lid');
    const s = q.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
  }
  try { return JSON.parse(lsGet('kw_lead') || 'null') || {}; } catch (_) { return {}; }
}
const LEAD = carregarLead();

function post(path, body, keep) {
  return fetch(C.backend.api_base + path, { method: 'POST', keepalive: !!keep, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json()).catch(() => ({ ok: false, error: 'rede' }));
}

// Envio de formulario com Turnstile (se houver) e mensagem de erro. `montar(form)` devolve o corpo; `ok(corpo)` roda no sucesso.
function enviarForm(form, rota, montar, ok) {
  const err = form.querySelector('.err'), btn = form.querySelector('button[type=submit]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (form.website && form.website.value) return; // honeypot
    const corpo = montar(form);
    if (!corpo) return;
    const t = form.querySelector('[name=cf-turnstile-response]');
    corpo.ts = t ? t.value : '';
    btn.disabled = true;
    const r = await post(rota, corpo);
    if (r.ok) return ok(corpo);
    btn.disabled = false;
    err.textContent = r.error === 'turnstile' ? 'Confirme a verificação e tente de novo.' : 'Não foi possível enviar. Tente de novo.';
  });
}
