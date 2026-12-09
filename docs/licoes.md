# Lições

Decisões que custaram caro em produção e já estão no código. Não reverta sem entender o motivo.

## Turnstile só em formulário de envio único

O token do Turnstile é de uso único. Pedir um token novo a cada mensagem do chat (reset/execute repetido) devolvia token vazio de vez em quando: o comentário se perdia e a interface travava alguns segundos. Regra: Turnstile em `/api/lead` e `/api/ficha` (envio único), **nunca** em `/api/comentario`. O comentário é protegido por rate limit por IP (30 por minuto) e allowlist de origem. O Worker só verifica Turnstile nas duas rotas de formulário, e só se `TURNSTILE_SECRET` existir.

## Planilha: o risco é formula injection, não SQL injection

No Google Sheets não existe SQL. A ameaça é um comentário começando com `=`, `+`, `-` ou `@` (ou TAB/CR) virar fórmula quando alguém abre a planilha. Defesa: prefixar `'`. Ela está duplicada de propósito: `cell()`/`safe()` no Worker (inclusive em chaves e dentro de objetos e listas) e `cell()` no Apps Script, para que o script continue seguro mesmo se chamado sem o Worker. Se um dia trocar a planilha por banco SQL, aí sim use prepared statements.

**Controle negativo nos testes** (`test/worker/worker.test.mjs`): um valor como `=HYPERLINK(...)` deve sair com `'` na frente; um valor legítimo (nome comum, e-mail, número) deve sair **intacto**. Teste que só prova o caso ruim não pega a defesa que quebra o caso normal.

XSS: o chat renderiza texto, não HTML. Nunca insira comentário com `innerHTML`. O build escapa valores do config (`esc`) e serializa o config inline com `<` escapado.

## Republicar o Apps Script como "Nova versão"

Para editar o código depois de publicado: Implantar > Gerenciar implantações > lápis > Versão: **Nova versão**. "Nova implantação" cria outra URL `/exec`; o Worker continua apontando para a antiga e grava no vazio (ou em código velho), sem erro visível. Sintoma: leads somem da planilha enquanto o site "funciona". O Worker tolera falha da planilha em lead/ficha (nunca derruba o cadastro), então o erro fica silencioso. Confira a planilha após todo deploy.

## Identidade sem login, e o limite

Três camadas empilhadas, para saber quem comenta sem pedir cadastro de novo:

1. `localStorage["kw_lead"]`: mesmo aparelho, mesmo navegador.
2. `?lid=` (base64url de `{nome,email,telefone}`) no link: vai no redirect da captura e nos e-mails; a sala grava e tira da URL.
3. IP salvo na planilha: cruzamento aproximado depois.

**Limite**: link de broadcast fixo (mesma URL para todos, ex.: lista de transmissão de WhatsApp) não carrega identidade; sem `?lid=` e sem localStorage ninguém é identificado, e eventos de sala não são enviados (exigem e-mail). Sem login não há como resolver. Para identificar pelo broadcast, o link precisa ser por pessoa (o CRM ou a ferramenta de disparo gera o token). `?lid=` é só codificação, não é segredo nem assinatura: não use para autorização.

## Mensagem do visitante é só local

O comentário que o visitante digita aparece apenas na tela dele; os outros não veem. O chat visível é o roteiro. Isso elimina injeção cruzada entre visitantes e moderação, e é parte do desenho. O envio ao `/api/comentario` serve para colher perguntas e objeções reais na planilha.

## CORS, allowlist e Referer com `origem/`

`ALLOWED_ORIGINS` é lista exata de origens. A resposta devolve a origem se ela estiver na lista, senão a primeira. Requisições sem `Origin` (alguns navegadores em navegação) passam pelo `Referer`, mas só se ele começar com `origem/` (ou for igual à origem). Sem a barra, `https://exemplo.com.atacante.net` casaria com o prefixo `https://exemplo.com`. CORS não é autenticação: qualquer script fora do navegador forja o `Origin`; quem segura abuso é rate limit, validação e Turnstile.

## Rate limit fail-open

Contador por IP no KV (`RL`), 30 requisições por 60 s. Se o KV falhar, o Worker deixa passar (fail-open): lead real é mais valioso que bloquear por erro de infraestrutura. O custo é perder a proteção durante a falha. Limitação: o KV é eventualmente consistente, então o limite é aproximado; serve contra abuso casual, não contra ataque distribuído.
