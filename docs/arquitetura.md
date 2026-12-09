# Arquitetura

## Fluxo

```
anúncio/link (utm_*, sck, xcod, fbclid, gclid)
        |
        v
  CAPTURA  /<slug_captura>/        formulário nome, e-mail, telefone (+ Turnstile)
        |  POST /api/lead   {nome,email,telefone,pagina,params,ts,aulaAt}
        v
  WORKER (origem permitida? rate limit? Turnstile?)
        |-- Apps Script -> planilha, aba Leads
        |-- webhook (opcional) tipo "lead"
        '-- Resend (opcional, exige Turnstile): confirmação + lembretes, link da sala com ?lid=
        |
        |  redirect para a sala (ou obrigado) com ?lid=<base64url>&<params>
        v
  SALA  /<slug_sala>/              lê ?lid=, grava localStorage["kw_lead"], tira ?lid= da URL (com GTM, um script antes dele já o move para sessionStorage)
        |-- relógio decide: contagem, ao vivo (entra na posição) ou encerrado
        |-- chat roteirizado (chat.json) até a posição atual
        |-- comentário do visitante: aparece só na tela dele
        |     POST /api/comentario -> planilha, aba Comentarios (sem Turnstile)
        |-- eventos: POST /api/evento sala_entrou | pitch_presente | sala_tempo
        |     -> planilha, aba Eventos; webhook tipo "evento"
        '-- na posição do pitch, o botão libera -> checkout (ou ficha) com params e sck
        v
  FICHA  /<slug_ficha>/            POST /api/ficha {respostas} -> aba Fichas; webhook "ficha"
```

O botão da oferta aponta para `oferta.url_checkout`. Para funil de aplicação, aponte-o para a URL da ficha.

## Regra simulive (`src/simulive.js`)

Sem DOM, testável em Node. Tudo parte de `evento.horario`, `evento.fuso`, `evento.dias` e `evento.duracao_min`.

- **Sessões**: de ontem a +8 dias, os dias da semana permitidos, no horário local do `fuso` (cobre horário de verão com duas passadas).
- **Próxima sessão**: a primeira cujo fim ainda não passou. A que está no ar conta.
- **Estados** (`estado()`):
  - `antes`: nenhuma sessão no ar, a de hoje ainda não aconteceu ou não houve hoje. Mostra contagem até a próxima.
  - `ao_vivo`: agora está entre início e fim. A **posição** é `agora - início` em segundos; o player entra nesse ponto (quem chega às 20:10 cai no minuto 10).
  - `encerrado`: a sessão de hoje já acabou. Mostra a próxima.
- **Chat**: `mensagensVisiveis(chat, posicao)` mostra as mensagens com `t <= posição`, em ordem. `t` em segundos.
- **Oferta**: `ofertaLiberada(posicao, oferta.libera_em)`. O `pitch` (evento) marca o instante para o evento `pitch_presente`.
- `?preview=<segundos>` força a posição e desliga eventos.

## Config único para build

`webinario.config.json` é a única fonte de marca, domínio e IDs. `scripts/build.mjs`:

1. valida o config (campos obrigatórios, formatos, fuso, slugs distintos, `chat` existente);
2. substitui `{{campo.caminho}}` nos templates de `pages/*/index.html` e injeta CSS, `simulive.js`, `common.js` e o config do cliente em JSON;
3. escreve `dist/<slug>/index.html` (e `chat.json` na sala) para os 4 slugs;
4. gera `worker/wrangler.toml` de `worker/wrangler.toml.example` (`ALLOWED_ORIGINS`, `SALA_URL`, `MARCA_NOME`, `EVENTO_TITULO`, `EMAIL_REMETENTE`);
5. falha se sobrar `{{` em qualquer arquivo de `dist/`.

Valores HTML são escapados; marcador sem valor derruba o build. Segredos nunca passam pelo config.

## Onde fica cada coisa

| Quero mudar | Mexo em |
|---|---|
| Marca, cores, horário, player, slugs, ficha, tracking | `webinario.config.json` |
| Mensagens do chat | arquivo apontado em `evento.chat` |
| Layout/HTML de uma página | `pages/<nome>/index.html` |
| Estilo comum | `src/base.css` |
| Relógio, `?lid=`, params, link do checkout | `src/simulive.js` (testes em `test/front`) |
| Identidade, envio de formulário, GA/GTM | `src/common.js` |
| Validação, CORS, rate limit, e-mails, webhook | `worker/src/index.js` |
| Colunas da planilha | `apps-script/Code.gs` (`ABAS` e `linha`) |
| Contrato de rotas e payloads | `docs/contrato.md` |
