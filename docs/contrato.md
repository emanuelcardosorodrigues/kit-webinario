# Contrato entre páginas e backend

Fonte única de marca: `webinario.config.json` (raiz). Nada de marca, domínio ou ID fica fora dele.
`scripts/build.mjs` lê o config e gera `dist/<slug>/` (páginas estáticas) e `worker/wrangler.toml`
(a partir de `worker/wrangler.toml.example`, preenchendo `[vars]`). Segredos nunca entram no config.

## Endpoints do Worker (todos `POST`, JSON, CORS só para `ALLOWED_ORIGINS`)

| Rota | Corpo | Turnstile | Grava | Webhook `tipo` |
|---|---|---|---|---|
| `/api/lead` | `{nome, email, telefone, pagina, params:{}, ts, aulaAt}` | sim, se `TURNSTILE_SECRET` | Sheets `action:"lead"` | `lead` |
| `/api/comentario` | `{comentario, minutagem, pagina, nome, email, telefone}` | **nunca** | Sheets `action:"comentario"` | — |
| `/api/evento` | `{evento, pagina, email, segundos, params:{}}`, `evento` ∈ `sala_entrou`, `pitch_presente`, `sala_tempo` | não | Sheets `action:"evento"` | `evento` |
| `/api/ficha` | `{nome, email, telefone, pagina, respostas:{}, params:{}, ts}` | sim, se `TURNSTILE_SECRET` | Sheets `action:"ficha"` | `ficha` |

Resposta: `{ok:true}` ou `{ok:false, error:"<código>"}` com status 400/403/405/429/502.

Webhook (opcional, `WEBHOOK_URL`): `POST` JSON com header `X-Webhook-Secret: <WEBHOOK_SECRET>`:
`{tipo, em:"<ISO>", pagina, lead:{nome,email,telefone}, params:{}, dados:{}}`.

Toda string que vai para planilha passa por `cell()` (anti formula-injection: prefixa `'` se começa com
`= + - @`, TAB ou CR). O Apps Script repete a mesma defesa.

## Variáveis do Worker
`[vars]` (geradas do config): `ALLOWED_ORIGINS` (vírgula), `SALA_URL`, `MARCA_NOME`, `EVENTO_TITULO`,
`EMAIL_REMETENTE`. Segredos (`wrangler secret put`): `APPS_SCRIPT_URL`, `SHEET_SECRET`,
`TURNSTILE_SECRET`, `RESEND_API_KEY`, `WEBHOOK_URL`, `WEBHOOK_SECRET`. KV: binding `RL` (rate limit).

## Token de identidade `?lid=`
base64url de `JSON.stringify({nome, email, telefone})`. A sala lê `?lid=` e grava em
`localStorage["kw_lead"]`; comentários e eventos levam essa identidade.
