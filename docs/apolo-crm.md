# Plugar no CRM Apolo

Estado: este documento descreve como o CRM Apolo consome um funil de webinário em produção (captura, sala, ficha) e como mapear o webhook do kit para ele. O que não está confirmado nas fontes está marcado **a confirmar com o Apolo**.

## Ponto de atenção: o webhook do kit não é o formato do intake do Apolo

O kit envia `{tipo, em, pagina, lead:{nome,email,telefone}, params, dados}` com header `X-Webhook-Secret`. O intake do Apolo usado no funil de referência recebe outro corpo (chaves como `event`, `origem`, `whatsapp`, `tags`, `utms`, e `mode:"sala_event"` para a sala) e autentica com o header `X-QUIZ-SECRET`. Portanto **não basta apontar `WEBHOOK_URL` para o CRM**. Duas saídas:

1. Um adaptador pequeno (Worker ou função) entre o kit e o CRM que traduz o payload (tabela abaixo). Recomendado: é o que o funil de referência faz, com o adaptador no próprio backend.
2. Pedir ao Apolo um endpoint genérico que aceite o formato do kit. **A confirmar com o Apolo** se existe.

URLs, tokens e segredos do CRM ficam só em segredo do adaptador, nunca no repo nem no log. URL do intake: `https://<seu-crm>/<caminho-do-intake>` (**a confirmar com o Apolo**, é por workspace e por token).

## Mapeamento: captura (`tipo: "lead"`)

| Kit (webhook) | Intake do Apolo |
|---|---|
| `lead.nome` | `nome` (e `name`) |
| `lead.email` | `email` |
| `lead.telefone` | `whatsapp` (e `phone`), em E.164 (`+55...`) |
| `params` (`utm_*`, `sck`, `xcod`, `fbclid`, `gclid`) | `utms` (só chaves conhecidas, valores curtos) |
| `pagina` | `utms.page_url` e `qualificacao.pagina` |
| (fixo no adaptador) | `event: "web_lead"`, `origem: "<nome do funil>"`, `quiz_slug: "<slug da captura>"` |
| (gerado) | `id` determinístico, ex.: `<prefixo>-<telefone>-<8 hex do evento>`; `event_id` UUID |
| (fixo) | `tag_only: true`, `skip_group_alert: true` para inscrição de webinário |

Telefone: o CRM exige WhatsApp BR válido (DDD + 9 + 8 dígitos) ou internacional com `+`. O Worker do kit já normaliza (`normalizePhone`).

## Tags e etapas do negócio

No funil de referência (nomes são exemplos, definidos no CRM do dono):

| Momento | Tags | Negócio |
|---|---|---|
| Captura | tag do produto + `Inscrito no Webinário` | funil "Webinário", etapa "Se cadastrou" (criado/movido/mantido, decidido no CRM) |
| Entrou na sala | `Entrou na Sala` | sem mudança de etapa |
| Presente no pitch | `Presente no Pitch` | sem mudança de etapa |
| Ficha | tag do produto, `webinario`, `Aplicou Webinário` | etapa "Aplicou", subdividida por faixa (Frio/Morno/Quente) conforme as respostas; só sobe de etapa, nunca desce |

Passe `deal_stage_id` (id da etapa) no corpo da captura; o CRM valida etapa, funil e workspace contra o segredo. Os ids são do CRM do dono: **a confirmar com o Apolo** como obter. Há índice único de um negócio aberto por funil, então reenvio do mesmo lead não duplica.

## Eventos de sala

Kit: `POST /api/evento` com `evento` ∈ `sala_entrou`, `pitch_presente`, `sala_tempo`; webhook `tipo:"evento"`, `dados:{evento, segundos}`, `lead:{email}`.

| Evento | Quando o kit envia | Efeito no Apolo (referência) |
|---|---|---|
| `sala_entrou` | 1x por sessão e aparelho, após 10 s de aba visível | tag `Entrou na Sala` |
| `pitch_presente` | 1x, quando o visitante estava na sala ao passar o minuto do pitch | tag `Presente no Pitch` |
| `sala_tempo` | a cada 5 min e ao sair, só se o total cresceu | campo personalizado com os minutos máximos assistidos (`webinario_minutos_max` no funil de referência) |

Corpo do intake para sala (referência): `{mode:"sala_event", workspace_id, type, link_token?, phone?, email?, name?, sessao:"AAAA-MM-DD", video_t, entrada_t, segundos_assistidos, event_id (UUID), skip_group_alert:true, utms}`. Regras do lado do Apolo: o CRM resolve o contato por `link_token`, depois telefone, depois e-mail, sempre no workspace do segredo, e **nunca cria contato** pela sala. Sem identidade, o evento é descartado. O adaptador deve: gerar `event_id` (UUID), calcular `sessao` (data da aula no fuso do evento, aceita de 8 dias atrás a 1 à frente), manter dedupe (entrou/pitch 1x por identidade e sessão; tempo só se maior) e tratar respostas: 2xx ok, 5xx/rede reenviar com backoff, 4xx (inclui 401) não reenviar.

Hoje o kit manda `segundos` (tempo visível), não `video_t` nem `entrada_t`; o adaptador pode omiti-los. **A confirmar com o Apolo** se `video_t`/`entrada_t` são obrigatórios.

## Token `?l=`

No funil de referência o CRM gera, por contato, um link com `?l=<token>` (22 caracteres `A-Za-z0-9_-`) enviado por WhatsApp. A sala lê `l`, tira da URL antes do GTM, e manda como `link_token` nos eventos; é assim que um link por pessoa identifica o contato sem e-mail no navegador. O token nunca é repassado adiante (nem em `page_url`).

**O kit hoje não lê `?l=`**: só `?lid=` (identidade em base64, gerada pela própria captura). Para usar o token do CRM é preciso um pequeno acréscimo na sala (ler `l`, guardar, enviar nos eventos) e no `/api/evento`. Está em `TASKS.md`. Enquanto isso, a identificação é por e-mail (`?lid=`).

## Outras notas

- Segredo do workspace no header, nunca no corpo, banco ou log.
- O CRM não deve atrasar nem derrubar o funil: o envio ao CRM roda em segundo plano, com fila e reenvio, e a resposta ao visitante não espera por ele.
- Ficha com nota por faixa (Frio/Morno/Quente) depende de regra de pontuação no CRM: **a confirmar com o Apolo** como configurar.
- Fluxo de WhatsApp disparado pelas tags (lembretes de aula): configurado no CRM, fora deste kit.
