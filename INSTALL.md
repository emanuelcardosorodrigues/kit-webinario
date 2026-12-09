# INSTALL (para o agente de IA)

Você é o agente do dono deste repo. Siga na ordem. Cada passo tem comando e checagem: rode, compare com o esperado, se não bater faça o "senão". Não pule checagem.

Pré-requisitos: Node 22+, git. Para o backend: conta Google, conta Cloudflare, `wrangler` (`npx wrangler --version` deve imprimir versão).

## Você NUNCA

- Commita segredo (`SHEET_SECRET`, `TURNSTILE_SECRET`, `RESEND_API_KEY`, `WEBHOOK_SECRET`, URL `/exec`, token Cloudflare). Eles só entram por `wrangler secret put` e pela Script Property do Apps Script. `worker/wrangler.toml`, `.dev.vars` e `dist/` já estão no `.gitignore`; confira antes de todo commit com `git status`.
- Põe Turnstile no chat (`/api/comentario`). Token por mensagem é instável e perde comentário. Só em formulário de envio único (`/api/lead`, `/api/ficha`). Ver `docs/licoes.md`.
- Usa "Nova implantação" ao republicar o Apps Script. É sempre "Gerenciar implantações > editar > Nova versão"; senão a URL `/exec` muda e o Worker grava no vazio.
- Faz deploy de Worker, publica página ou envia mensagem a lead sem o dono mandar.
- Inventa dado do dono (checkout, ID de vídeo, domínio). Pergunte.

## 0. Perguntas que você faz ao dono antes de começar

Faça todas de uma vez, anote as respostas, só então comece.

1. **Marca**: nome, nome do apresentador, logo (URL, opcional), foto (opcional).
2. **Cores**: primária, fundo, texto (hex). Padrão: `#e8590c`, `#0f1115`, `#f2f2f2`.
3. **Evento**: título, horário (HH:MM), fuso (ex.: `America/Sao_Paulo`), dias da semana (0 = domingo a 6 = sábado), duração do vídeo em minutos.
4. **Player e ID**: `vturb` (conta + id), `youtube` (id) ou `mp4` (URL). Tem o ID agora?
5. **Oferta**: texto do botão, URL do checkout (ou da ficha), minuto do pitch (MM:SS) em que o botão libera.
6. **Domínio e slugs**: URL base das páginas (ex.: `https://meusite.com`), slug da captura, da sala, do obrigado e da ficha. Para onde vai após captura: `sala` ou `obrigado`.
7. **Chat**: já tem `chat.json` (`[{"t": segundos, "n": "nome", "m": "mensagem"}]`)? Se não, use um dos exemplos como ponto de partida e avise que o chat precisa ser escrito.
8. **Backend**: quer salvar leads em planilha? Quer e-mails automáticos (Resend, precisa de domínio verificado e remetente)? Quer Turnstile (anti-bot nos formulários)? Quer webhook para CRM (URL e segredo)?
9. **Tracking**: ID do GTM (opcional); parâmetros a repassar (padrão `utm_*`, `sck`, `xcod`, `fbclid`, `gclid`); `sck` em modo `repassar` (usa o que chegou, senão o valor padrão) ou `fixo`.
10. **Ficha**: título e perguntas (id, rótulo, tipo `curto`, `longo` ou `opcoes` com lista).
11. **Hospedagem das páginas**: Cloudflare (Pages ou Worker de assets), outra hospedagem estática? O Worker de backend precisa de uma rota/domínio (ex.: `api.meusite.com`).

## 1. Preparar

```bash
git clone <url-do-repo-do-dono> kit-webinario && cd kit-webinario
node --version
node --test
```
Esperado: `v22` ou maior; no final `# pass 35` e `# fail 0`. Senão: Node antigo (atualize) ou clone incompleto (reclone). Nunca use `npm test` nem `node --test test/`.

## 2. Preencher o config

Copie um exemplo e edite, ou edite o `webinario.config.json` da raiz com as respostas do passo 0. Referência de campos: `docs/contrato.md` e o próprio arquivo. Se o chat é novo, ponha o arquivo ao lado do config e aponte `evento.chat` (caminho relativo ao config).

```bash
node scripts/build.mjs
```
Esperado: `ok:` seguido de 4 URLs (captura, sala, obrigado, ficha). Avisos `aviso:` para player sem ID ou sem `turnstile_site_key` são aceitáveis agora. Se sair `erro: config invalido`, a lista diz o campo: corrija e rode de novo. Regras: horário `HH:MM`; `pitch` e `libera_em` `MM:SS`; `dias` de 0 a 6; fuso IANA válido; slugs distintos; `player.tipo` em `vturb|youtube|mp4`.

## 3. Caminho mínimo: só páginas estáticas, sem backend

```bash
node scripts/build.mjs
python3 -m http.server 8080 --directory dist
```
Abra `http://localhost:8080/<slug_sala>/?preview=3000`. Esperado: sala carrega, vídeo/placeholder, chat com mensagens até o segundo 3000, botão de oferta ativo (se `libera_em` ≤ 50:00). Senão: confira `dist/<slug_sala>/chat.json` existe e o console do navegador.

Sem backend, o build ainda exige `backend.api_base`, `worker.allowed_origins` e `worker.email_remetente`: deixe os placeholders do exemplo (`https://api.exemplo.com`, `Sua Marca <aula@exemplo.com>`), que nada envia e-mail sem o Worker. O build também gera `worker/wrangler.toml` (fica no `.gitignore`); ignore neste modo.

Neste modo, os formulários (captura, ficha) falham ao enviar, pois não há `/api/*`. Serve para validar visual, relógio e chat. Para publicar assim, ponha `dist/` em qualquer hospedagem estática e pare aqui.

## 4. Backend opcional

Ordem: planilha, Worker, Turnstile, Resend, webhook, republicar páginas.

### 4.1 Planilha e Apps Script
1. Crie uma planilha Google vazia (as abas são criadas sozinhas).
2. Extensões > Apps Script. Cole `apps-script/Code.gs`.
3. Configurações do projeto > Propriedades do script > adicionar `SHEET_SECRET` = string aleatória longa (gere com `openssl rand -hex 24`). Guarde para o passo 4.2.
4. Implantar > **Nova implantação** (só desta primeira vez) > App da Web > Executar como: eu; Acesso: Qualquer pessoa. Copie a URL `/exec`.
5. Checagem:
```bash
curl -s -X POST "<URL /exec>" -H 'Content-Type: application/json' -d '{"secret":"errado","action":"lead"}'
```
Esperado: `{"ok":false,"error":"auth"}`. Se vier HTML de login, o acesso não está "Qualquer pessoa". Se a URL mudou depois de editar o código, você usou "Nova implantação": volte à URL certa e republique só como "Nova versão".

### 4.2 Worker
```bash
node scripts/build.mjs          # gera worker/wrangler.toml
cd worker
npx wrangler kv namespace create RL
```
Cole o `id` impresso em `worker/wrangler.toml`, no bloco `[[kv_namespaces]]`, no lugar de `<preencha>`. Se for usar domínio próprio, descomente `routes` e ajuste. Segredos (um comando por vez, o valor é digitado no prompt):
```bash
npx wrangler secret put APPS_SCRIPT_URL     # URL /exec do 4.1
npx wrangler secret put SHEET_SECRET        # mesmo valor da Script Property
# opcionais: TURNSTILE_SECRET, RESEND_API_KEY, WEBHOOK_URL, WEBHOOK_SECRET
npx wrangler deploy
```
Checagem (troque a origem pela de `worker.allowed_origins`):
```bash
curl -s -X POST https://<api>/api/comentario -H 'Origin: https://<sua-origem>' -H 'Content-Type: application/json' -d '{"comentario":"teste","pagina":"teste"}'
```
Esperado: `{"ok":true}` e uma linha na aba Comentarios. `{"ok":false,"error":"origin"}` = origem fora de `allowed_origins`. `"upstream"` (502) = `APPS_SCRIPT_URL` ou `SHEET_SECRET` errados. Teste com origem inválida: deve dar 403.

`allowed_origins` precisa conter a origem exata das páginas (`https://dominio`, sem barra final). O Referer só vale se começar com `origem/`.

### 4.3 Turnstile (opcional, recomendado)
1. Painel Cloudflare > Turnstile > novo widget, hostnames = domínio das páginas.
2. Site key (pública) vai em `backend.turnstile_site_key` do config. Secret key: `npx wrangler secret put TURNSTILE_SECRET` dentro de `worker/`.
3. Rebuild e republique as páginas. Checagem: `grep -c "cf-turnstile" dist/<slug_captura>/index.html` deve dar 1 ou mais; `curl` em `/api/lead` sem `ts` deve dar `{"ok":false,"error":"turnstile"}` (403).

### 4.4 Resend (opcional)
Verifique o domínio no Resend, crie uma API key, `wrangler secret put RESEND_API_KEY`. O remetente vem de `worker.email_remetente` do config (formato `Nome <aula@dominio>`); rebuild e `wrangler deploy` de novo (o rebuild só atualiza as variáveis do `worker/wrangler.toml` gerado (gitignored); id do KV e rotas ficam). Os e-mails só saem com `RESEND_API_KEY` e `TURNSTILE_SECRET` configurados (sem Turnstile qualquer endereço dispararia 5 e-mails). A sequência: confirmação na hora e lembretes 60 min, 15 min, no início e 10 min depois (agendados via Resend). Checagem: cadastre um lead de teste e veja o e-mail com link da sala contendo `?lid=`.

### 4.5 Webhook (opcional)
`wrangler secret put WEBHOOK_URL` e `WEBHOOK_SECRET`. O Worker faz `POST` JSON com header `X-Webhook-Secret` em lead, ficha e eventos de sala. Formato em `docs/contrato.md`; para o CRM Apolo veja `docs/apolo-crm.md`. Checagem: aponte para um receptor de teste e cadastre um lead.

### 4.6 Republicar as páginas apontando para o Worker
Confirme `backend.api_base` no config com a URL real do Worker, rebuild, suba `dist/`. Teste ponta a ponta: preencher a captura, ver linha em Leads, entrar na sala, ver `sala_entrou` na aba Eventos após ~10 s de aba visível, comentar e ver em Comentarios.

## 5. Alternativa sem Cloudflare

- **Páginas**: `dist/` roda em qualquer hospedagem estática (Netlify, Vercel, S3, nginx). Cada slug é uma pasta com `index.html`.
- **Backend em outro serverless**: porte `worker/src/index.js`. É JS puro com `fetch`, `Request/Response` e `crypto`; troque o KV de rate limit (`env.RL`) pelo armazenamento do provedor (Redis, DynamoDB) e mantenha `cell()`, CORS por allowlist, rate limit e validação.
- **Apps Script direto, sem Worker**: aponte `backend.api_base` para a URL `/exec`. Risco: sem rate limit, sem Turnstile no servidor, sem allowlist de origem, sem e-mail, e o segredo `SHEET_SECRET` ficaria exposto no navegador. Só aceitável para teste; não use em produção com tráfego pago. Além disso as rotas `/api/*` do contrato não existem no Apps Script, então exige adaptar as páginas.

## 6. Checagem final

```bash
node --test
node scripts/build.mjs
grep -rc "{{" dist | grep -v ":0" ; echo fim
```
Esperado: `# pass 35`, `# fail 0`; build com `ok:`; o `grep` não lista arquivo nenhum antes de `fim`. (Para um total, `grep -rc "{{" dist` imprime `:0` em cada arquivo; qualquer número maior é marcador sem preencher.)

Abra a sala sem parâmetro (contagem ou ao vivo, conforme o relógio) e com `?preview=3000` (pitch liberado). No navegador, com `?preview=3000`, passe o mouse no botão da oferta: o link é a URL de checkout do dono com `sck` (o `sck` entra em tempo de execução, por isso não aparece num grep do HTML; a regra é coberta por `test/front/simulive.test.mjs`). Sem navegador gráfico: `chromium --headless --dump-dom "http://localhost:8080/<slug_sala>/?preview=3000" | grep -o 'href="[^"]*sck=[^"]*"'` deve imprimir o link.

Antes de entregar: `git status` sem segredo; `worker/wrangler.toml` não versionado; diga ao dono o que ficou pendente (segredo não configurado, ID do player vazio, Turnstile desligado).
