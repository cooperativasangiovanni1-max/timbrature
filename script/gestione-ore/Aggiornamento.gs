/* ============================================================================
   AGGIORNA IL PROGRAMMA DA GITHUB

   Menu Gestione ore > Aggiorna il programma.
   Prende da GitHub (cartella script/gestione-ore del repository dell'app) gli
   script nuovi, li mette al posto di quelli vecchi, crea una versione nuova e
   la pubblica sull'app web di sempre (lo stesso link): e' quello che prima si
   faceva a mano con copia-incolla e Gestisci deployment > Nuova versione.

   - Gli altri file del progetto (pagine HTML vecchie, DatiImportazione) restano.
   - Le impostazioni dell'app web (Esegui come, Chi ha accesso) non cambiano mai.
   - Se il codice nuovo ha un errore, Google lo rifiuta e non si pubblica niente.
   - Menu Gestione ore > Torna alla versione di prima: rimette quella di prima.

   Serve (una volta sola):
   1. script.google.com/home/usersettings > "API Google Apps Script": On
   2. appsscript.json con i permessi script.projects e script.deployments
   Usa sempre lo stesso account Google con cui si e' sempre pubblicato.
   ============================================================================ */

var AGG_REPO = 'cooperativasangiovanni1-max/timbrature';
var AGG_RAMO = 'main';
var AGG_CARTELLA = 'script/gestione-ore/';
var AGG_API = 'https://script.googleapis.com/v1/projects/';

/* ------------------------------------------------------------- comandi */

/** Il menu del foglio, oppure null se si lancia dall'editor (Esegui): li' niente finestre, si scrive nel registro. */
function uiAggiornamento_() {
  try { return SpreadsheetApp.getUi(); } catch (e) { return null; }
}
var AGG_INIZIO = 0;
/** A che punto siamo: un avviso in basso nel foglio, o una riga nel registro dell'editor (con i secondi). */
function passoAggiornamento_(ui, testo) {
  if (!AGG_INIZIO) AGG_INIZIO = Date.now();
  if (ui) { try { SS.toast(testo, 'Aggiorna il programma', 60); } catch (e) { /* niente */ } }
  else console.log('[' + Math.round((Date.now() - AGG_INIZIO) / 1000) + ' s] ' + testo);
}

/**
 * CONTROLLO, SENZA CAMBIARE NIENTE: dall'editor scegli controllaAggiornamento > Esegui.
 * Scrive nel registro, con i secondi: cosa c'e' su GitHub, i file del progetto Google (anche quelli
 * vecchi), i nomi definiti in due file, le app web pubblicate e quale usa l'app dei dipendenti.
 */
function controllaAggiornamento() {
  AGG_INIZIO = Date.now();
  var ui = null, log = function (x) { passoAggiornamento_(ui, x); };
  log('Controllo, senza cambiare niente.');
  try {
    var s = sorgenteGithub_();
    log('GitHub: versione ' + s.elenco.versione + ', ' + s.elenco.file.length + ' file. App web del link (config.js): ' +
        (s.idApp ? s.idApp.slice(0, 14) + '…' : 'NON TROVATA'));
    var id = ScriptApp.getScriptId();
    var c = apiScript_('get', id + '/content').files || [];
    log('Google: il progetto ha ' + c.length + ' file: ' + c.map(function (f) {
      return f.name + ' (' + ({ SERVER_JS: 'script', HTML: 'pagina', JSON: 'manifest' }[f.type] || f.type) + ', ' +
             Math.max(1, Math.round(String(f.source || '').length / 1024)) + ' KB)';
    }).join(', '));
    var dove = {};
    c.filter(function (f) { return f.type === 'SERVER_JS'; }).forEach(function (f) {
      (String(f.source).match(/^(?:function\s+[A-Za-z0-9_$]+|var\s+[A-Za-z0-9_$]+)/gm) || []).forEach(function (m) {
        var n = m.replace(/^(?:function|var)\s+/, '');
        (dove[n] = dove[n] || []).push(f.name);
      });
    });
    var doppi = Object.keys(dove).filter(function (n) { return dove[n].length > 1; });
    log(doppi.length ? 'ATTENZIONE, nomi definiti in due file (vince l\'ultimo): ' +
                       doppi.slice(0, 20).map(function (n) { return n + ' (' + dove[n].join(' e ') + ')'; }).join('; ')
                     : 'Nessun nome definito in due file.');
    var dep = (apiScript_('get', id + '/deployments?pageSize=50').deployments) || [];
    log('Pubblicazioni: ' + dep.map(function (d) {
      var cfg = d.deploymentConfig || {};
      var web = (d.entryPoints || []).some(function (e) { return e.entryPointType === 'WEB_APP'; });
      return d.deploymentId.slice(0, 14) + '… ' + (cfg.versionNumber ? 'versione ' + cfg.versionNumber : 'prova (HEAD)') +
             (web ? ', app web' : '') + (cfg.description ? ' "' + cfg.description + '"' : '') +
             (s.idApp && d.deploymentId === s.idApp ? '  <- QUELLA DEI DIPENDENTI' : '');
    }).join(' | '));
    log('Fine del controllo: tutto raggiungibile. Ora puoi lanciare aggiornaProgramma (con Esegui, non Debug).');
  } catch (err) {
    log('ERRORE: ' + (err.message || err));
  }
}
function avvisoAggiornamento_(ui, titolo, testo) {
  if (ui) ui.alert(titolo, testo, ui.ButtonSet.OK);
  else console.log(titolo + ': ' + testo);
}

/** Menu Gestione ore > Aggiorna il programma. La prima volta si lancia dall'editor: scegli aggiornaProgramma > Esegui. */
function aggiornaProgramma() {
  AGG_INIZIO = Date.now();
  var ui = uiAggiornamento_();
  var p = PropertiesService.getScriptProperties();
  var sorgente;
  passoAggiornamento_(ui, 'Guardo su GitHub qual è la versione nuova…');
  try { sorgente = sorgenteGithub_(); } catch (e) { avvisoAggiornamento_(ui, 'Aggiorna il programma', String(e.message || e)); return; }
  var ora = p.getProperty('aggiornamento.versione');
  if (ui) {
    var testo = 'Su GitHub c\'è la versione ' + sorgente.elenco.versione + (sorgente.elenco.data ? ' del ' + sorgente.elenco.data : '') + '.' +
                (ora ? '\nQui c\'è la ' + ora + '.' : '') +
                (sorgente.elenco.novita ? '\n\nCosa cambia: ' + sorgente.elenco.novita : '') +
                '\n\nLa installo e la pubblico? I dipendenti non devono fare niente.';
    if (ui.alert('Aggiorna il programma', testo, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  try {
    var e = aggiornaProgramma_(sorgente, ui);
    avvisoAggiornamento_(ui, 'Fatto', 'Installata e pubblicata la versione ' + e.versione + ' (versione Google n. ' + e.numero + '). ' +
      e.file.length + ' file aggiornati' + (e.tenuti.length ? ', tenuti com\'erano: ' + e.tenuti.join(', ') : '') +
      (e.tolti.length ? ', tolti i doppioni: ' + e.tolti.join(', ') : '') + '.' +
      '\n\nRicarica il foglio per vedere i menu nuovi. Se hai aperto l\'editor degli script, ricaricalo prima di toccare qualsiasi cosa ' +
      '(altrimenti rischi di salvare sopra il codice vecchio). Se qualcosa non va: Gestione ore > Torna alla versione di prima.');
  } catch (err) {
    avvisoAggiornamento_(ui, 'Aggiornamento non fatto', String(err.message || err) + '\n\nIl programma è rimasto com\'era.');
  }
}

/** Rimette la versione di prima: il codice del foglio e l'app web dei dipendenti. */
function tornaVersionePrecedente() {
  var ui = uiAggiornamento_();
  var p = PropertiesService.getScriptProperties();
  var prima = Number(p.getProperty('aggiornamento.precedente'));
  if (!prima) { avvisoAggiornamento_(ui, 'Torna alla versione di prima', 'Non trovo una versione precedente pubblicata da questo menu.'); return; }
  if (ui && ui.alert('Torna alla versione di prima', 'Rimetto la versione Google n. ' + prima + ', nel foglio e nell\'app dei dipendenti?',
                     ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  try {
    var id = ScriptApp.getScriptId();
    var d = deploymentApp_(null);
    var vecchio = apiScript_('get', id + '/content?versionNumber=' + prima).files || [];
    if (!vecchio.length) throw new Error('Google non mi dà il codice della versione n. ' + prima + '.');
    apiScript_('put', id + '/content', { files: vecchio.map(function (f) { return { name: f.name, type: f.type, source: f.source }; }) });
    pubblicaVersione_(d, prima);
    p.setProperty('aggiornamento.precedente', String(d.versione));
    p.setProperty('aggiornamento.numero', String(prima));
    p.setProperty('aggiornamento.versione', 'n. ' + prima + ' (tornato indietro)');
    avvisoAggiornamento_(ui, 'Fatto', 'Ora c\'è di nuovo la versione n. ' + prima + ', nel foglio e per i dipendenti. Ricarica il foglio e avvisa Claude.');
  } catch (err) {
    avvisoAggiornamento_(ui, 'Non fatto', String(err.message || err));
  }
}

/* ------------------------------------------------------------- il lavoro */

/**
 * Installa e pubblica. sorgente: { sha, elenco, idApp } da sorgenteGithub_().
 * Torna { versione, numero, file: [nomi aggiornati], tenuti: [nomi rimasti] }.
 */
function aggiornaProgramma_(sorgente, ui) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    migraPaginaInterventi_();
    var id = ScriptApp.getScriptId();
    passoAggiornamento_(ui, 'Leggo i file del progetto Google…');
    var attuale = apiScript_('get', id + '/content').files || [];
    passoAggiornamento_(ui, 'Il progetto ha ' + attuale.length + ' file.');
    var manifestOra = attuale.filter(function (f) { return f.name === 'appsscript'; })[0];
    passoAggiornamento_(ui, '1/4 Scarico da GitHub i ' + sorgente.elenco.file.length + ' file della versione ' + sorgente.elenco.versione + '…');
    var percorsi = sorgente.elenco.file.map(function (f) {
      return AGG_CARTELLA + f.nome + (f.tipo === 'JSON' ? '.json' : (f.tipo === 'HTML' ? '.html' : '.gs'));
    });
    var testi = githubTesti_(percorsi, sorgente.sha);                 /* tutti insieme: piu' veloce */
    var nuovi = {};
    sorgente.elenco.file.forEach(function (f, i) {
      var testo = testi[i];
      if (f.tipo === 'JSON' && f.nome === 'appsscript') testo = manifestSicuro_(testo, manifestOra ? manifestOra.source : '');
      nuovi[f.nome] = { name: f.nome, type: f.tipo, source: testo };
    });
    /* "Servizi.gs", "servizi" o "Servizi (1)" nello script sono lo stesso file "Servizi": si sostituisce, niente doppioni */
    var norma = function (n) { return String(n).toLowerCase().replace(/\s*\(\d+\)$/, '').replace(/\.(gs|js|html|json)$/, '').trim(); };
    var perNorma = {};
    Object.keys(nuovi).forEach(function (n) { perNorma[norma(n)] = n; });
    var elimina = (sorgente.elenco.elimina || []).map(norma), usati = {}, tenuti = [], tolti = [];
    var finali = [];
    attuale.forEach(function (f) {
      var k = norma(f.name), suo = perNorma[k];
      if (elimina.indexOf(k) >= 0) { tolti.push(f.name); return; }
      if (suo && nuovi[suo].type === f.type) {
        if (usati[suo]) { tolti.push(f.name); return; }          /* una seconda copia dello stesso file: via */
        finali.push(nuovi[suo]); usati[suo] = true;
      } else { finali.push({ name: f.name, type: f.type, source: f.source }); if (f.name !== 'appsscript') tenuti.push(f.name); }
    });
    Object.keys(nuovi).forEach(function (n) { if (!usati[n]) finali.push(nuovi[n]); });

    passoAggiornamento_(ui, 'Cerco l\'app web dei dipendenti…');
    var d = deploymentApp_(sorgente.idApp);
    passoAggiornamento_(ui, 'Trovata (versione ' + d.versione + ').');
    passoAggiornamento_(ui, '2/4 Installo il codice nuovo (Google lo controlla)…');
    apiScript_('put', id + '/content', { files: finali });
    passoAggiornamento_(ui, '3/4 Creo la versione nuova…');
    var v = apiScript_('post', id + '/versions', { description: 'Versione ' + sorgente.elenco.versione + ' da GitHub (' + String(sorgente.sha).slice(0, 7) + ')' });
    passoAggiornamento_(ui, '4/4 La pubblico per i dipendenti (versione n. ' + v.versionNumber + ')…');
    pubblicaVersione_(d, v.versionNumber);

    var p = PropertiesService.getScriptProperties();
    p.setProperty('aggiornamento.precedente', String(d.versione || ''));
    p.setProperty('aggiornamento.numero', String(v.versionNumber));
    p.setProperty('aggiornamento.versione', String(sorgente.elenco.versione));
    p.setProperty('aggiornamento.data', new Date().toISOString());
    return { versione: sorgente.elenco.versione, numero: v.versionNumber, file: Object.keys(nuovi), tenuti: tenuti, tolti: tolti };
  } finally {
    lock.releaseLock();
  }
}

/** Da GitHub: il commit di oggi, l'elenco dei file e l'app web che usa l'app (config.js). */
function sorgenteGithub_() {
  var sha = AGG_RAMO;
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + AGG_REPO + '/commits/' + AGG_RAMO,
                            { headers: intestazioniGithub_({ Accept: 'application/vnd.github.sha' }), muteHttpExceptions: true });
  if (r.getResponseCode() === 200) sha = String(r.getContentText()).trim();
  var elenco;
  try { elenco = JSON.parse(githubTesto_(AGG_CARTELLA + 'elenco.json', sha)); }
  catch (e) { throw new Error('Non riesco a leggere l\'elenco dei file su GitHub (' + (e.message || e) + ').'); }
  if (!elenco || !elenco.file || !elenco.file.length) throw new Error('Su GitHub l\'elenco dei file è vuoto.');
  var idApp = null;
  try {
    var m = githubTesto_('config.js', sha).match(/GESTIONE\s*:\s*'https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec'/);
    if (m) idApp = m[1];
  } catch (e) { /* si cerca fra i deployment */ }
  return { sha: sha, elenco: elenco, idApp: idApp };
}

function intestazioniGithub_(altre) {
  var h = altre || {};
  var t = PropertiesService.getScriptProperties().getProperty('aggiornamento.tokenGithub');   /* solo se il repository diventa privato */
  if (t) h.Authorization = 'token ' + t;
  return h;
}

/** Piu' file in una volta sola (UrlFetchApp.fetchAll), nello stesso ordine. */
function githubTesti_(percorsi, sha) {
  var richieste = percorsi.map(function (p) {
    return { url: 'https://raw.githubusercontent.com/' + AGG_REPO + '/' + (sha || AGG_RAMO) + '/' + p + (sha === AGG_RAMO ? '?t=' + Date.now() : ''),
             headers: intestazioniGithub_(), muteHttpExceptions: true };
  });
  return UrlFetchApp.fetchAll(richieste).map(function (r, i) {
    if (r.getResponseCode() !== 200) throw new Error('GitHub: non trovo ' + percorsi[i] + ' (errore ' + r.getResponseCode() + ').');
    return r.getContentText();
  });
}

function githubTesto_(percorso, sha) {
  var url = 'https://raw.githubusercontent.com/' + AGG_REPO + '/' + (sha || AGG_RAMO) + '/' + percorso +
            (sha === AGG_RAMO ? '?t=' + Date.now() : '');
  var r = UrlFetchApp.fetch(url, { headers: intestazioniGithub_(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('GitHub: non trovo ' + percorso + ' (errore ' + r.getResponseCode() + ').');
  return r.getContentText();
}

/** Il manifest nuovo, ma con le impostazioni dell'app web e il fuso orario di quello che c'e' adesso. */
function manifestSicuro_(nuovo, attuale) {
  var n = JSON.parse(nuovo), a = {};
  try { a = attuale ? JSON.parse(attuale) : {}; } catch (e) { a = {}; }
  if (a.webapp) n.webapp = a.webapp;
  if (a.timeZone) n.timeZone = a.timeZone;
  return JSON.stringify(n, null, 2);
}

/** La chiamata all'API di Apps Script, con messaggi chiari. */
function apiScript_(metodo, percorso, corpo) {
  var o = { method: metodo, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  if (corpo) { o.contentType = 'application/json'; o.payload = JSON.stringify(corpo); }
  var r = UrlFetchApp.fetch(AGG_API + percorso, o);
  var c = r.getResponseCode(), t = r.getContentText(), j = {};
  try { j = t ? JSON.parse(t) : {}; } catch (e) { j = {}; }
  if (c >= 200 && c < 300) return j;
  var msg = (j.error && j.error.message) || t || ('errore ' + c);
  if (/has not been used|is disabled|not enabled|User has not enabled/i.test(msg)) {
    throw new Error('Prima va acceso un interruttore (una volta sola): apri script.google.com/home/usersettings e metti su On ' +
                    '"API Google Apps Script", aspetta un paio di minuti e riprova. (Google dice: ' + msg + ')');
  }
  if (/insufficient authentication scopes|insufficient permission/i.test(msg)) {
    throw new Error('Mancano i permessi nel file appsscript.json (script.projects e script.deployments): rimettilo come da istruzioni e riprova.');
  }
  if (c === 400 && /syntax|sintassi|SyntaxError/i.test(msg)) {
    throw new Error('Il codice nuovo su GitHub ha un errore, quindi non l\'ho installato. Avvisa Claude. (' + msg + ')');
  }
  throw new Error('Google ha risposto: ' + msg + ' (' + c + ')');
}

/** L'app web da aggiornare: quella del link in config.js, o l'unica pubblicata. { id, versione, config } */
function deploymentApp_(idApp) {
  var p = PropertiesService.getScriptProperties();
  var id = ScriptApp.getScriptId();
  var lista = (apiScript_('get', id + '/deployments?pageSize=50').deployments) || [];
  var web = lista.filter(function (d) {
    return d.deploymentConfig && d.deploymentConfig.versionNumber &&
           (d.entryPoints || []).some(function (e) { return e.entryPointType === 'WEB_APP'; });
  });
  var scelta = null;
  var noto = idApp || p.getProperty('aggiornamento.deployment');
  if (noto) scelta = web.filter(function (d) { return d.deploymentId === noto; })[0] || null;
  if (!scelta && web.length === 1) scelta = web[0];
  if (!scelta) {
    throw new Error(web.length ? 'Ci sono ' + web.length + ' app web pubblicate e non so quale usa l\'app: avvisa Claude.'
                               : 'Non trovo l\'app web pubblicata (Gestisci deployment).');
  }
  p.setProperty('aggiornamento.deployment', scelta.deploymentId);
  return { id: scelta.deploymentId, versione: scelta.deploymentConfig.versionNumber, config: scelta.deploymentConfig };
}

function pubblicaVersione_(d, numero) {
  var id = ScriptApp.getScriptId();
  apiScript_('put', id + '/deployments/' + d.id, { deploymentConfig: {
    scriptId: id, versionNumber: numero, manifestFileName: 'appsscript',
    description: d.config && d.config.description ? d.config.description : 'App dei dipendenti'
  } });
}

/**
 * Una volta: chi era nell'elenco PAGINA_INTERVENTI scritto nel codice ha "interventi" nella colonna
 * Pagina di Dipendenti, cosi' il codice (che ora sta su GitHub) non contiene piu' nomi di persone.
 */
function migraPaginaInterventi_() {
  if (typeof PAGINA_INTERVENTI === 'undefined' || !PAGINA_INTERVENTI || !PAGINA_INTERVENTI.length) return;
  var sh = SS.getSheetByName('Dipendenti');
  if (!sh || sh.getLastRow() < 2) return;
  var testa = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var cp = testa.indexOf('Pagina'), cn = testa.indexOf('Nome');
  if (cn < 0) return;
  if (cp < 0) { cp = testa.length; sh.getRange(1, cp + 1).setValue('Pagina'); }
  var valori = sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(cp + 1, testa.length)).getValues();
  var chiavi = PAGINA_INTERVENTI.map(function (n) { return chiaveNome_(n); });
  valori.forEach(function (r, i) {
    if (chiavi.indexOf(chiaveNome_(r[cn])) >= 0 && !String(r[cp] || '').trim()) sh.getRange(i + 2, cp + 1).setValue('interventi');
  });
}
