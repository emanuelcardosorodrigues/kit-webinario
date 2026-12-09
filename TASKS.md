# TASKS — kit-webinario

Atualizado: 2026-12-09 16:45 · Sessão/WP: WP1 construção do kit · Branch/commit: main
Progresso: 100% · 1/1 WPs · próximo: teste ponta a ponta com backend real (Pendente 1)
Verificar: node --test && node scripts/build.mjs --config examples/exemplo-a/webinario.config.json

## Objetivo
Template repo público (Chefe, 09/12): o dono manda o agente dele ler `INSTALL.md` e montar o próprio webinário simulado
(captura, sala simulive com chat roteirizado, obrigado, ficha, Worker de comentários/leads, webhook).
Pronto = testes verdes, build sem `{{`, repo sem nome/ID real, INSTALL seguido do zero por um agente gera sala que builda.

## Estado agora
WP1 fechado. Auditoria: LIMPO (reauditoria do delta em 932a423; 41 testes). Próximo: Pendente 1.

## Decisões
- Sala/captura/obrigado partem do funil de origem B (HTML puro, idêntico à produção); o fonte React do funil A nunca foi versionado, só o bundle minificado — dele vieram só conceitos (`.mostrar`/`.botao-cta`, `?lid=`). (09/12)
- Backend parte do Worker do funil A baixado da produção; anti formula-injection agora no Worker e no Apps Script (antes só no Apps Script). (09/12)
- Teste com `node --test` (auto-descoberta): o Node 22 não aceita diretório como argumento. (09/12)

## Feito
- Páginas, simulive, build por config único, 2 exemplos — `node --test` 35/35.
- Controle negativo do anti-injection: `cell()` inócuo → 3 testes falham; restaurado → 20/20.
- Smoke headless da sala com `?preview=3000`: 25 mensagens, oferta aberta com `sck` no link.

## Em andamento
- Nada.

## Pendente (em ordem)
1. Teste ponta a ponta com Apps Script + Worker + Turnstile + Resend reais num ambiente descartável — Claude, precisa de conta de teste.
2. Adaptador do webhook para o intake do CRM Apolo (formatos diferem; ver `docs/apolo-crm.md`) — confirmar com o Apolo.
3. Sala ler também `?l=` (token do CRM) — decisão do Chefe.

## Bloqueios
- Nenhum.

## Referências
- Contrato: `docs/contrato.md`. Manual: `docs/MANUAL.md`. Build: `node scripts/build.mjs [--config caminho]`.

## Não fazer
- Commitar segredo, `worker/wrangler.toml`, `.dev.vars`, `dist/`.
- Turnstile no chat (token por mensagem é instável).
- `npm test` / `node --test test/` (falha no Node 22).
