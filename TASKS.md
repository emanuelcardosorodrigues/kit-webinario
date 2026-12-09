# TASKS

## Estado
- Código pronto: 4 páginas, simulive, Worker, Apps Script, build, 2 exemplos.
- `node --test`: 35 verdes. Build dos exemplos gera `dist/<slug>/` sem `{{` sobrando.
- Docs escritas: README, INSTALL, docs/arquitetura, licoes, apolo-crm, contrato.
- Ainda sem git remoto e sem teste ponta a ponta com Worker/Apps Script reais (só testes unitários e build).

## Próximos passos
1. Teste ponta a ponta num ambiente descartável: Apps Script + Worker + Turnstile + Resend.
2. Adaptador do webhook para o intake do CRM Apolo (formato diferente; ver docs/apolo-crm.md). Confirmar com o Apolo.
3. A sala não lê `?l=` (token do CRM). Hoje só `?lid=`. Decidir se entra no kit.
4. Gerador de `chat.json` a partir de transcrição (fora do escopo atual).
5. Publicar como template repo no GitHub (privado até revisão).

## Não fazer
- Commitar segredo, `worker/wrangler.toml`, `.dev.vars`, `dist/`.
