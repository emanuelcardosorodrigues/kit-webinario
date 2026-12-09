# kit-webinario

Template de **webinário simulado** (simulive): captura, sala com vídeo na posição do relógio e chat roteirizado, obrigado, ficha de aplicação, Worker de backend, planilha e webhook. Uma config (`webinario.config.json`) gera tudo.

Isto é um **repositório template, não um plugin**. O dono clona (ou usa "Use this template") e manda o agente de IA dele ler o [`INSTALL.md`](INSTALL.md). O agente faz as perguntas, preenche o config, builda e publica.

## O que vem

| Peça | Onde | Função |
|---|---|---|
| Captura | `pages/captura` | Formulário nome/e-mail/telefone, Turnstile opcional, repassa UTMs, manda para sala ou obrigado com `?lid=` |
| Sala simulive | `pages/sala` | Contagem regressiva, player (vturb, YouTube ou mp4), entra na posição do relógio, chat roteirizado, botão de oferta liberado no minuto do pitch, eventos de presença |
| Obrigado | `pages/obrigado` | Confirma a inscrição e leva à sala |
| Ficha | `pages/ficha` | Perguntas definidas no config (texto longo, curto ou opções) |
| Worker | `worker/src/index.js` | `/api/lead`, `/api/comentario`, `/api/evento`, `/api/ficha`: CORS, rate limit, Turnstile, planilha, e-mail Resend, webhook. Zero dependência |
| Apps Script | `apps-script/Code.gs` | Grava as 4 abas da planilha (Leads, Comentarios, Eventos, Fichas) |
| Webhook | `WEBHOOK_URL` (opcional) | Lead, ficha e eventos de sala em JSON para CRM ou automação |

Contrato entre páginas e backend: [`docs/contrato.md`](docs/contrato.md).

## Demo local (sem backend)

```bash
cd kit-webinario
node scripts/build.mjs --config examples/exemplo-a/webinario.config.json
python3 -m http.server 8080 --directory dist     # ou: npx serve dist
```

Abra `http://localhost:8080/aula-ao-vivo/?preview=3000`. `?preview=<segundos>` entra na sala nessa posição do vídeo e **não envia eventos**. Com `?preview=3000` (50 min) a oferta já está liberada (pitch em 47:00). Sem backend, o formulário de captura falha ao enviar; para ver a captura use a página como layout.

Há dois exemplos (`examples/exemplo-a`, `examples/exemplo-b`) com marca, player, dias e chat diferentes.

## Estrutura

```
webinario.config.json      fonte única de marca, evento, player, oferta, slugs, tracking, ficha
pages/{captura,sala,obrigado,ficha}/index.html   templates com marcadores {{...}}
src/                       base.css, common.js, simulive.js (regra do relógio, sem DOM)
scripts/build.mjs          config -> dist/<slug>/ e worker/wrangler.toml
worker/                    Worker Cloudflare (src/index.js, wrangler.toml.example, .dev.vars.example)
apps-script/Code.gs        planilha
examples/                  dois configs completos com chat.json
test/                      front (build, simulive) e worker; rode `node --test`
docs/                      contrato, arquitetura, lições, CRM
```

`dist/` e `worker/wrangler.toml` são gerados e ficam fora do git.

## Testes

```bash
node --test
```

35 testes. Não use `npm test` nem `node --test test/` (Node 22 não aceita diretório como argumento).

## Fora do escopo

- Gerador de `chat.json` a partir de transcrição da aula. O kit lê um `chat.json` pronto (`[{t, n, m}]`, `t` em segundos).
- Roteiro, copy, criativos e a configuração do player/checkout na plataforma do dono.
- Painel de leitura da planilha.

## Documentação

[`INSTALL.md`](INSTALL.md) (para o agente) · [`docs/arquitetura.md`](docs/arquitetura.md) · [`docs/licoes.md`](docs/licoes.md) · [`docs/apolo-crm.md`](docs/apolo-crm.md) · [`docs/contrato.md`](docs/contrato.md)
