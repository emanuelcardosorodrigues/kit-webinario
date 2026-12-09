# Manual do kit-webinario

Índice do que existe e onde mexer. Detalhe em cada arquivo citado.

| Quero… | Onde |
|---|---|
| Entender o que é e ver a demo | `README.md` |
| Montar um webinário (passo a passo para agente) | `INSTALL.md` |
| Trocar marca, horário, player, oferta, slugs | `webinario.config.json` (único lugar) |
| Mudar o visual ou o texto fixo das páginas | `pages/{captura,sala,obrigado,ficha}/index.html`, `src/base.css` |
| Mudar regra de horário, chat ou oferta | `src/simulive.js` + `test/front/simulive.test.mjs` |
| Mudar o build | `scripts/build.mjs` |
| Mudar rotas, segurança, e-mail, webhook | `worker/src/index.js` + `test/worker/worker.test.mjs` |
| Mudar a planilha | `apps-script/Code.gs` (republicar como "Nova versão") |
| Payloads entre páginas e Worker | `docs/contrato.md` |
| Fluxo completo | `docs/arquitetura.md` |
| Por que as coisas são assim | `docs/licoes.md` |
| Plugar no CRM Apolo | `docs/apolo-crm.md` |

Rebuild preserva o id do KV e as rotas já colados em `worker/wrangler.toml` (só as 5 variáveis do config são reescritas). Com `tracking.gtm_id`, o `?lid=` sai da URL antes do GTM carregar (vai para `sessionStorage`).

Verificar sempre: `node --test` e o build de um exemplo sem `{{` no `dist/`.
