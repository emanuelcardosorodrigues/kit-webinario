/**
 * Planilha do kit-webinario. Um unico doPost, ramificado por body.action:
 * lead | comentario | evento | ficha.
 *
 * PUBLICAR: Extensoes > Apps Script, cole este arquivo. Configuracoes do projeto >
 * Propriedades do script: SHEET_SECRET = mesmo valor do segredo do Worker.
 * Implantar > Nova implantacao > App da Web > Executar como: eu; Acesso: Qualquer pessoa.
 * Copie a URL /exec para o segredo APPS_SCRIPT_URL do Worker.
 *
 * GOTCHA: para republicar apos editar, use SEMPRE Implantar > Gerenciar implantacoes >
 * (lapis) editar > Versao: "Nova versao". Se usar "Nova implantacao", a URL /exec MUDA
 * e o Worker passa a gravar no vazio.
 */
var ABAS = {
  lead: ['Leads', ['Data', 'Nome', 'Email', 'Telefone', 'Pagina', 'AulaAt', 'IP', 'Params']],
  comentario: ['Comentarios', ['Data', 'Pagina', 'Nome', 'Email', 'Telefone', 'Minutagem', 'Comentario', 'IP']],
  evento: ['Eventos', ['Data', 'Evento', 'Pagina', 'Email', 'Segundos', 'IP', 'Params']],
  ficha: ['Fichas', ['Data', 'Nome', 'Email', 'Telefone', 'Pagina', 'IP', 'Respostas', 'Params']]
};

// Anti formula-injection: prefixa ' se comecar com = + - @ TAB CR.
function cell(v) {
  var s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function linha(a, b) {
  var d = new Date();
  switch (a) {
    case 'lead': return [d, b.nome, b.email, b.telefone, b.pagina, b.aulaAt, b.ip, b.params];
    case 'comentario': return [d, b.pagina, b.nome, b.email, b.telefone, b.minutagem, b.comentario, b.ip];
    case 'evento': return [d, b.evento, b.pagina, b.email, b.segundos, b.ip, b.params];
    case 'ficha': return [d, b.nome, b.email, b.telefone, b.pagina, b.ip, b.respostas, b.params];
  }
}

function resp(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents);
    var segredo = PropertiesService.getScriptProperties().getProperty('SHEET_SECRET');
    if (!segredo || b.secret !== segredo) return resp({ ok: false, error: 'auth' });
    var def = ABAS[b.action];
    if (!def) return resp({ ok: false, error: 'action' });
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var aba = ss.getSheetByName(def[0]);
      if (!aba) {
        aba = ss.insertSheet(def[0]);
        aba.appendRow(def[1]);
        aba.setFrozenRows(1);
      }
      var l = linha(b.action, b);
      aba.appendRow(l.map(function (v, i) { return i === 0 ? v : cell(v); }));
    } finally {
      lock.releaseLock();
    }
    return resp({ ok: true });
  } catch (err) {
    return resp({ ok: false, error: String(err) });
  }
}
