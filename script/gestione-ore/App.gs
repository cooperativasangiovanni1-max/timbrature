/**
 * ============================================================================
 * GESTIONE ORE — l'app unica su GitHub (versione 16)
 * ============================================================================
 *
 * Questo file risponde alle pagine pubblicate su GitHub Pages:
 *   home, ore del mese, interventi, deposito e link master.
 * Le pagine non stanno piu' dentro Apps Script: fanno delle "domande"
 * (azioni) a questo programma e ricevono le risposte.
 *
 * I TRE CODICI DI OGNI PERSONA (foglio Dipendenti, una riga per persona)
 *   Codice              ore del mese, oppure interventi
 *   Codice timbrature   timbrature: e' lo stesso del foglio Timbrature
 *   Codice deposito     materiale preso dal deposito
 * La colonna Timbra (SI/NO) dice chi usa le timbrature.
 * Il link personale contiene tutti e tre i codici: per il dipendente e' un
 * link solo, ma ogni parte dell'app controlla il suo.
 *
 * UNA LISTA SOLA DI DIPENDENTI
 *   L'elenco vero e' Dipendenti, qui. Il foglio DIPENDENTI del file
 *   Timbrature diventa una copia: "Crea i link personali" lo aggiorna da solo
 *   (persone nuove, nomi cambiati, chi e' attivo). Non serve piu' toccarlo.
 *
 * IL LINK MASTER
 *   Codice lungo e segreto (menu: Crea il link master). Vede e corregge tutto:
 *   ore, prezzi, timbrature, deposito. Vale per te e per il titolare.
 *
 * Gli altri file del progetto:
 *   Codice.gs     il foglio: menu, Scheda, Paghe, Lavoro, Registro...
 *   Deposito.gs   il deposito: prodotti, prelievi, arrivi, giacenze
 * ============================================================================
 */

var FUSO = 'Europe/Rome';

/* Colonne aggiunte al foglio Dipendenti */
var COL_TIMBRA = 'Timbra';
var COL_COD_TIMB = 'Codice timbrature';
var COL_COD_DEP = 'Codice deposito';
/* Dipendenti: se scritto, "Bonifici dal PDF dei cedolini" usa questo importo invece del
   netto del cedolino (per esempio per chi ha le detrazioni e prende sempre la stessa cifra) */
var COL_BON_FISSO = 'Bonifico fisso';

/* Colonna aggiunta al foglio Commesse: il codice del QR del cantiere
   (es. CON043). Serve a sapere che le timbrature su quel QR sono quel lavoro.
   Piu' codici si separano con la virgola. */
var COL_COMMESSA_TIMB = 'Codice timbrature';

/* Quante ore dopo l'entrata una timbratura senza uscita conta come "in corso"
   invece che come "uscita mancante". */
var ORE_IN_CORSO = 16;


/* ============================================================================
   1. LE DOMANDE DELLE PAGINE
   ============================================================================ */

/** Le pagine mandano i dati con POST (il modo normale). */
function doPost(e) {
  var p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) {}
  return rispondi_(eseguiAzione_(p), null);
}

/** Riserva: la stessa domanda fatta con l'indirizzo (?azione=...&q=...). La chiama doGet. */
function apiDaGet_(e) {
  var par = (e && e.parameter) || {}, p = {};
  try { p = JSON.parse(par.q || '{}'); } catch (err) {}
  p.azione = par.azione;
  return rispondi_(eseguiAzione_(p), par.callback);
}

function rispondi_(out, callback) {
  var json = JSON.stringify(out);
  if (callback && /^[A-Za-z0-9_]+$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

/* Elenco di tutte le domande possibili. Ognuna controlla da sola il codice. */
var AZIONI = {
  /* home */
  'chi':                function (p) { return chiSono_(p); },

  /* ore del mese */
  'ore.carica':         function (p) { return caricaOreApp_(p.o, p.mese); },
  'ore.salva':          function (p) {
    return salvaMese({ codice: p.o, mese: p.mese, righe: p.righe, invia: !!p.invia, nota: p.nota });
  },

  /* interventi (chi lavora a chiamata) */
  'interventi.carica':  function (p) {
    var r = caricaInterventi(p.o, p.mese);
    if (r && !r.errore && r.nome) r.servizi = facoltativo_(function () { return serviziOperatore_(r.nome, r.mese); }, null);
    return r;
  },
  'interventi.salva':   function (p) { p.codice = p.o; return salvaIntervento(p); },
  'interventi.elimina': function (p) { p.codice = p.o; return eliminaIntervento(p); },

  /* servizi a calendario: ricariche, giardini (Servizi.gs) */
  'servizi.fatto':      function (p) { return serviziFatto_(p); },
  'servizi.annulla':    function (p) { return serviziAnnulla_(p); },

  /* deposito (Deposito.gs) */
  'deposito.carica':    function (p) { return caricaDeposito_(p.m); },
  'deposito.preleva':   function (p) { return registraPrelievo_(p); },
  'deposito.annulla':   function (p) { return annullaPrelievo_(p); },

  /* link master */
  'master.mese':        function (p) { return masterMese_(p.k, p.mese); },
  'master.persona':     function (p) { return masterPersona_(p.k, p.mese, p.nome); },
  'master.voce':        function (p) { return masterScriviVoce_(p); },
  'master.voci':        function (p) { return masterScriviVoci_(p); },
  'master.fatturato':   function (p) {
    return segnaFatturato(p.k, p.mese, p.luogo, !!p.fatturato, p.altri, { numero: p.numero, documento: p.documento, importi: p.importi });
  },
  'master.fatture':     function (p) { return caricaFatture(p.k); },
  'master.tabellaFatture': function (p) { return caricaTabellaFatture(p.k, p.anno); },
  'master.fattura':     function (p) { return scriviFattura(p.k, p); },
  'master.cliente':     function (p) { return scriviCliente(p.k, p); },
  'master.calendario':  function (p) { return caricaCalendario(p.k); },
  'master.servizio':    function (p) { return scriviServizio(p.k, p.servizio); },
  'master.servizioFatto':   function (p) { return masterServizioFatto_(p); },
  'master.servizioAnnulla': function (p) { return masterServizioAnnulla_(p); },
  'master.pagato':      function (p) { return segnaPagato(p.k, p.mese, p.nome, !!p.pagato, p.importo); },
  'master.bonifici':    function (p) { return masterBonifici_(p); },
  'master.listaCanoni': function (p) { return listaCanoni(p.k, p.mese); },
  'master.canoni':      function (p) { return scriviCanoni(p.k, p.mese, p.canoni, p.categorie, p.vista, p.principali); },
  'master.margini':     function (p) { return caricaMargini(p.k, p.mese, p.n); },
  'master.conto':       function (p) { return scriviConto(p.k, p); },
  'master.timbrature':  function (p) { return masterTimbrature_(p.k, p.mese); },
  'master.timbra':      function (p) { return masterCorreggiTimbratura_(p); },
  'master.persone':     function (p) { return masterPersone_(p.k); },
  'master.deposito':    function (p) { return masterDeposito_(p.k, p.mesi); },
  'master.movimento':   function (p) { return masterMovimento_(p); },
  'master.togliMovimento': function (p) { return masterTogliMovimento_(p); },
  'master.prodotto':    function (p) { return masterProdotto_(p); }
};

function eseguiAzione_(p) {
  MEMO_ = {};     /* ogni foglio si legge una volta sola per domanda (Codice.gs, leggi) */
  try {
    var f = AZIONI[String(p.azione || '')];
    if (!f) return { ok: false, errore: 'Azione non riconosciuta.' };
    fissiAutomatici_();   /* a inizio mese scrive i fissi di tutti (Codice.gs); poi costa una lettura */
    var r = f(p);
    if (r && r.errore) return { ok: false, errore: r.errore };
    return { ok: true, dati: r };
  } catch (err) {
    var msg = String((err && err.message) || err);
    /* "... is not defined": nello script manca un file (o e' stato incollato a meta') */
    if (/is not defined|non è definit/i.test(msg)) {
      var mancano = fileMancanti_();
      if (mancano.length) msg = 'Nello script Google manca il file ' + mancano.join(', ') + ': aggiungilo e fai Nuova versione. (' + msg + ')';
    }
    return { ok: false, errore: msg };
  } finally {
    MEMO_ = null;
  }
}

/** Una parte in piu' della pagina (es. trappole e giardini): se si rompe, la pagina va lo stesso. */
function facoltativo_(f, altrimenti) {
  try { return f(); } catch (err) { return altrimenti; }
}

/** I file dello script che mancano (controllo da un nome che c'e' solo in quel file). */
function fileMancanti_() {
  var m = [];
  if (typeof caricaDeposito_ !== 'function') m.push('Deposito');
  if (typeof serviziOperatore_ !== 'function') m.push('Servizi');
  if (typeof caricaFatture !== 'function') m.push('Fatture');
  if (typeof disegnaTabellaFatture_ !== 'function') m.push('Prospetti');
  return m;
}

/** Menu: controlla che nello script ci siano tutti i file. */
function controllaInstallazione() {
  var m = fileMancanti_();
  SpreadsheetApp.getUi().alert('Controllo dello script',
    m.length ? 'Mancano questi file: ' + m.join(', ') + '.\n\nAggiungili dallo zip (+ > Script, con lo stesso nome), salva e fai ' +
               'Gestisci deployment > matita > Nuova versione.'
             : 'Ci sono tutti i file: Codice, App, Deposito, Servizi, Fatture, Prospetti.' +
               (typeof preparaImportazione === 'function' ? ' (E i due file dell\'importazione.)' : ''),
    SpreadsheetApp.getUi().ButtonSet.OK);
}


/* ============================================================================
   2. CHI E' LA PERSONA — i tre codici
   ============================================================================ */

function si_(v) { return String(v || '').trim().toUpperCase() === 'SI'; }

/*
 * Chi registra i lavori con la pagina a INTERVENTI (un lavoro alla volta:
 * tipo, data, luogo, informazioni, pagamento) invece di Ore del mese.
 * Decide la colonna Pagina del foglio Dipendenti: "interventi" (o "a chiamata")
 * = pagina a interventi, "ore" = ore del mese. Se la casella e' vuota vale
 * questo elenco: chi c'e' scritto usa gli interventi senza dover toccare il foglio.
 */
var PAGINA_INTERVENTI = [];   /* i nomi ora stanno nella colonna Pagina di Dipendenti (li ha spostati l'aggiornamento) */

function aInterventi_(d) {
  var p = semplifica(d && d['Pagina']);
  if (p) return p.indexOf('intervent') === 0 || p.indexOf('chiamata') >= 0;
  var nome = chiaveNome_(d && d['Nome']);
  return !!nome && PAGINA_INTERVENTI.some(function (n) { return chiaveNome_(n) === nome; });
}

/** Il link alla pagina degli interventi nell'app su GitHub, con i codici della persona. */
function linkInterventi_(d) {
  var base = baseLink_();
  if (!base || eExec_(base)) return '';
  var tutto = linkPersonale_(base, String(d['Codice'] || '').trim(),
                             timbra_(d[COL_TIMBRA]) ? String(d[COL_COD_TIMB] || '').trim() : '',
                             String(d[COL_COD_DEP] || '').trim());
  var q = tutto.indexOf('?');
  return base + 'ore/interventi.html' + (q >= 0 ? tutto.slice(q) : '');
}

/** Chi apre il link vecchio (/exec?id=...) viene mandato alla pagina nuova. */
function paginaPonte_(nome, url) {
  var u = JSON.stringify(url).replace(/</g, '\\u003c');
  var h = '<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_top">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
    '<body style="margin:0;background:#EEF2F5;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0E2038">' +
    '<div style="max-width:480px;margin:0 auto;padding:28px 18px">' +
    '<h2 style="margin:0 0 8px">Ciao ' + escHtml_(nome.split(' ')[0]) + '</h2>' +
    '<p style="font-size:17px;line-height:1.45">I tuoi interventi ora si segnano nell\'app della cooperativa.</p>' +
    '<a id="vai" href="' + escHtml_(url) + '" style="display:block;background:#0E2038;color:#fff;text-align:center;' +
    'padding:17px;border-radius:12px;text-decoration:none;font-size:18px;font-weight:600">Apri i tuoi interventi</a>' +
    '<p style="font-size:15px;color:#5A6B7D;line-height:1.45">Poi mettila sulla schermata Home: da li\' si apre sempre la pagina giusta.</p>' +
    '</div><script>try { window.top.location.href = ' + u + '; } catch (e) {}</script></body></html>';
  return HtmlService.createHtmlOutput(h).setTitle('Interventi')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function escHtml_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* La colonna Timbra: vuota o SI = puo' timbrare. Solo NO la toglie. */
function timbra_(v) { return String(v || '').trim().toUpperCase() !== 'NO'; }
function attivo_(d) {
  return String(d['Attivo'] === undefined ? 'SI' : d['Attivo']).toUpperCase().trim() !== 'NO';
}
function stessoCodice_(a, b) {
  a = String(a || '').trim().toUpperCase();
  return a !== '' && a === String(b || '').trim().toUpperCase();
}

/** Trova la persona da uno qualunque dei suoi codici. */
function personaDaCodice_(colonna, codice) {
  if (!String(codice || '').trim()) return null;
  var trovata = null;
  leggi('Dipendenti').forEach(function (d) {
    if (attivo_(d) && stessoCodice_(codice, d[colonna])) trovata = d;
  });
  return trovata;
}

/**
 * La home chiede: di chi sono questi codici e quali pagine puo' aprire?
 * Risponde con il nome e le parti dell'app valide per quei codici.
 */
function chiSono_(p) {
  var tutti = leggi('Dipendenti').filter(attivo_);
  function cerca(col, cod) {
    if (!String(cod || '').trim()) return null;
    for (var i = 0; i < tutti.length; i++) if (stessoCodice_(cod, tutti[i][col])) return tutti[i];
    return null;
  }
  var dOre = cerca('Codice', p.o), dTimb = cerca(COL_COD_TIMB, p.d), dDep = cerca(COL_COD_DEP, p.m);
  var chi = dOre || dTimb || dDep;
  if (!chi) return { nome: '', ore: '', timbra: false, deposito: false };

  var nome = String(chi['Nome']).trim();
  function sua(d) { return !!d && String(d['Nome']).trim() === nome; }
  return {
    nome: nome,
    ore: sua(dOre) ? (aInterventi_(chi) ? 'interventi' : 'ore') : '',
    timbra: sua(dTimb) && timbra_(chi[COL_TIMBRA]),
    deposito: sua(dDep)
  };
}


/* ============================================================================
   3. ORE DEL MESE CON LE ORE TIMBRATE
   ============================================================================ */

/**
 * Come caricaDati (Codice.gs), piu' le ore timbrate del mese, lavoro per lavoro.
 * Nella pagina le ore timbrate compaiono come proposta: il dipendente le
 * conferma o le corregge, e in busta vanno quelle confermate.
 */
function caricaOreApp_(codice, mese) {
  /* chi lavora a interventi non deve mai finire nella pagina delle ore:
     la pagina, se lo vede, lo manda da sola su quella giusta */
  var chi0 = trovaDipendente(codice);
  if (chi0 && aInterventi_(chi0.dip)) return { pagina: 'interventi', nome: String(chi0.dip['Nome']).trim() };

  var d = caricaDati(mese, codice);
  if (d.errore) return d;
  d.pagina = 'ore';
  d.timbrate = null;
  /* trappole e giardini da fare (Servizi.gs): se qualcosa non va, la pagina delle ore si apre lo stesso */
  d.servizi = facoltativo_(function () { return serviziOperatore_(d.nome, d.mese); }, null);
  try {
    var chi = trovaDipendente(codice);
    if (chi) d.timbrate = oreTimbrateDi_(membriDi(chi.dip, chi.tutti), d.mese);
  } catch (err) {
    /* se il file delle timbrature non risponde, la pagina delle ore funziona lo stesso */
    d.timbrate = null;
  }
  return d;
}

/**
 * Ore timbrate in un mese da una persona (o da una coppia), divise per lavoro.
 * Per le coppie vale il massimo fra le due: se timbra una sola, conta la sua.
 *   perLavoro   { "Compensati Sud": 42.5, ... }  (nomi come in Commesse)
 *   altrove     timbrature su lavori che non corrispondono a nessuna commessa
 *   segnalazioni  uscite mancanti, durate strane, timbrature fuori zona...
 */
function oreTimbrateDi_(persone, mese) {
  if (!fileTimbrature_()) return null;
  var p = daEtichettaMese(mese);
  if (!p) return null;
  var da = new Date(p.anno, p.mese, 1), a = new Date(p.anno, p.mese + 1, 1);

  var idDi = idTimbratureDi_();
  var ids = {};
  persone.forEach(function (n) { if (idDi[n]) ids[idDi[n]] = n; });
  if (!Object.keys(ids).length) return null;

  var lavori = mappaLavoriCommesse_();
  var perPersona = {}, altrove = {}, segnalazioni = [];

  sessioniTimbrate_(da, a).forEach(function (s) {
    if (!ids[s.idDip]) return;
    var nome = ids[s.idDip];
    var commessa = commessaDiSessione_(s, lavori);
    if (s.segnalazioni.length) {
      segnalazioni.push({ data: s.data, lavoro: commessa || s.lavoro,
                          testo: s.segnalazioni.join(', '), chi: nome });
    }
    if (!s.ore) return;
    if (commessa) {
      perPersona[nome] = perPersona[nome] || {};
      perPersona[nome][commessa] = (perPersona[nome][commessa] || 0) + s.ore;
    } else {
      altrove[s.lavoro] = (altrove[s.lavoro] || 0) + s.ore;
    }
  });

  var perLavoro = {};
  Object.keys(perPersona).forEach(function (n) {
    Object.keys(perPersona[n]).forEach(function (c) {
      perLavoro[c] = Math.max(perLavoro[c] || 0, arrot2_(perPersona[n][c]));
    });
  });
  return {
    perLavoro: perLavoro,
    altrove: Object.keys(altrove).map(function (l) { return { lavoro: l, ore: arrot2_(altrove[l]) }; }),
    segnalazioni: segnalazioni
  };
}

function arrot2_(n) { return Math.round((Number(n) || 0) * 100) / 100; }


/* ============================================================================
   4. IL FILE DELLE TIMBRATURE — letto e corretto da qui
   ============================================================================ */

var fileTimbCache_ = undefined;

/** Il file Timbrature, se e' stato collegato (menu: Collega le timbrature). */
function fileTimbrature_() {
  if (fileTimbCache_ !== undefined) return fileTimbCache_;
  var id = PropertiesService.getScriptProperties().getProperty('fileTimbratureId');
  fileTimbCache_ = null;
  if (id) {
    try { fileTimbCache_ = SpreadsheetApp.openById(id); } catch (err) { fileTimbCache_ = null; }
  }
  return fileTimbCache_;
}

/** Legge un foglio del file Timbrature come elenco di oggetti, con il numero di riga. */
function tabellaTimb_(nome) {
  var k = 'T|' + nome, v;
  if (MEMO_ && MEMO_.hasOwnProperty(k)) v = MEMO_[k];
  else {
    var f = fileTimbrature_();
    var sh = f ? f.getSheetByName(nome) : null;
    v = (sh && sh.getLastRow() >= 2) ? sh.getDataRange().getValues() : null;
    if (MEMO_) MEMO_[k] = v;
  }
  if (!v || v.length < 2) return [];
  var testa = v[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][0]).trim() === '') continue;
    var o = { _riga: i + 1 };
    testa.forEach(function (h, j) { o[h] = v[i][j]; });
    out.push(o);
  }
  return out;
}

/** { "Mario Rossi": "D07", ... } passando dal codice timbrature di ognuno. */
function idTimbratureDi_() {
  var perToken = {};
  tabellaTimb_('DIPENDENTI').forEach(function (r) {
    var t = String(r.TOKEN || '').trim().toLowerCase();
    if (t) perToken[t] = String(r.ID).trim();
  });
  var out = {};
  leggi('Dipendenti').forEach(function (d) {
    var t = String(d[COL_COD_TIMB] || '').trim().toLowerCase();
    if (t && perToken[t]) out[String(d['Nome']).trim()] = perToken[t];
  });
  return out;
}

/** Il contrario: { "D07": "Mario Rossi" }. */
function nomiDaIdTimbrature_() {
  var idDi = idTimbratureDi_(), out = {};
  Object.keys(idDi).forEach(function (n) { out[idDi[n]] = n; });
  return out;
}

/**
 * Da codice del QR a nome della commessa:
 *   prima la colonna "Codice timbrature" di Commesse,
 *   poi, se manca, il nome uguale (a meno di maiuscole e spazi).
 */
function mappaLavoriCommesse_() {
  var perCodice = {}, perNome = {};
  leggi('Commesse').forEach(function (c) {
    var nome = String(c['Nome'] || '').trim();
    if (!nome) return;
    perNome[nomeLavoroSemplice_(nome)] = nome;
    String(c[COL_COMMESSA_TIMB] || '').split(/[,;]/).forEach(function (cod) {
      cod = cod.trim().toUpperCase();
      if (cod) perCodice[cod] = nome;
    });
  });
  return { perCodice: perCodice, perNome: perNome };
}

function commessaDiSessione_(s, mappa) {
  var cod = String(s.codice || '').trim().toUpperCase();
  if (cod && cod !== 'EXTRA' && mappa.perCodice[cod]) return mappa.perCodice[cod];
  return mappa.perNome[nomeLavoroSemplice_(s.lavoro)] || '';
}

function nomeLavoroSemplice_(s) {
  return senzaAccenti_(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function senzaAccenti_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Le righe di TIMBRATURE fra due date. Le timbrature si scrivono in ordine,
 * quindi le leggo dal fondo a blocchi e mi fermo appena sono tutte piu'
 * vecchie: anche con anni di storico si legge solo quello che serve.
 */
function righeTimbrature_(da, a) {
  var k = 'R|' + da.getTime() + '|' + a.getTime();
  if (MEMO_ && MEMO_.hasOwnProperty(k)) return MEMO_[k].slice();
  var out = righeTimbratureDalFoglio_(da, a);
  if (MEMO_) MEMO_[k] = out.slice();
  return out;
}

function righeTimbratureDalFoglio_(da, a) {
  var f = fileTimbrature_();
  if (!f) return [];
  var sh = f.getSheetByName('TIMBRATURE');
  if (!sh) return [];
  var ultima = sh.getLastRow();
  if (ultima < 2) return [];
  var testa = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]
                .map(function (h) { return String(h).trim(); });
  var c = {};
  testa.forEach(function (h, i) { c[h] = i; });

  /* le timbrature prese senza campo possono arrivare fino a 3 giorni dopo */
  var margine = new Date(da.getTime() - 4 * 86400000);
  var out = [], fine = ultima, BLOCCO = 2000;

  while (fine >= 2) {
    var inizio = Math.max(2, fine - BLOCCO + 1);
    var v = sh.getRange(inizio, 1, fine - inizio + 1, testa.length).getValues();
    var tutteVecchie = true;
    for (var i = v.length - 1; i >= 0; i--) {
      var ts = v[i][c.TIMESTAMP];
      if (!(ts instanceof Date)) continue;
      if (ts >= margine) tutteVecchie = false;
      if (ts < da || ts >= a) continue;
      out.push({
        riga: inizio + i, ts: ts,
        idDip: String(v[i][c.ID_DIP]).trim(),
        nome: String(v[i][c.DIPENDENTE]).trim(),
        codice: String(v[i][c.CODICE_LAVORO]).trim(),
        lavoro: String(v[i][c.LAVORO]).trim(),
        tipo: String(v[i][c.TIPO]).trim().toUpperCase(),
        esito: String(v[i][c.ESITO] || '').trim(),
        differita: String(v[i][c.DIFFERITA] || '').trim() === 'SI',
        note: String(v[i][c.NOTE] || '').trim(),
        via: String(v[i][c.VIA] || '').trim()
      });
    }
    if (tutteVecchie) break;
    fine = inizio - 1;
  }
  return out;
}

/**
 * Accoppia entrate e uscite come fa il foglio Timbrature ("Ricalcola ore"),
 * ma al volo e solo per il periodo richiesto. Ogni turno appartiene al giorno
 * dell'entrata.
 */
function sessioniTimbrate_(da, a) {
  var righe = righeTimbrature_(new Date(da.getTime() - 86400000), new Date(a.getTime() + 86400000))
    .filter(function (r) { return r.tipo === 'ENTRATA' || r.tipo === 'USCITA'; });
  righe.sort(function (x, y) {
    if (x.idDip !== y.idDip) return x.idDip < y.idDip ? -1 : 1;
    return x.ts.getTime() - y.ts.getTime();
  });

  var out = [], aperte = {};
  righe.forEach(function (r) {
    if (r.tipo === 'ENTRATA') {
      if (aperte[r.idDip]) out.push(turno_(aperte[r.idDip], null, 'uscita mancante'));
      aperte[r.idDip] = r;
    } else {
      var e = aperte[r.idDip];
      if (!e) { out.push(turno_(null, r, 'entrata mancante')); return; }
      out.push(turno_(e, r, ''));
      delete aperte[r.idDip];
    }
  });
  var adesso = new Date().getTime();
  Object.keys(aperte).forEach(function (id) {
    var e = aperte[id];
    var inCorso = (adesso - e.ts.getTime()) < ORE_IN_CORSO * 3600000;
    out.push(turno_(e, null, inCorso ? 'in corso' : 'uscita mancante'));
  });

  return out.filter(function (s) {
    var t = (s.entrata || s.uscita).ts;
    return t >= da && t < a;
  });
}

function turno_(e, u, nota) {
  var base = e || u;
  var s = {
    idDip: base.idDip, nomeTimb: base.nome, codice: base.codice, lavoro: base.lavoro,
    data: Utilities.formatDate(base.ts, FUSO, 'dd/MM/yyyy'),
    giorno: Utilities.formatDate(base.ts, FUSO, 'yyyy-MM-dd'),
    entrata: e ? { riga: e.riga, ts: e.ts, ora: Utilities.formatDate(e.ts, FUSO, 'HH:mm') } : null,
    uscita: u ? { riga: u.riga, ts: u.ts, ora: Utilities.formatDate(u.ts, FUSO, 'HH:mm') } : null,
    ore: (e && u) ? arrot2_((u.ts.getTime() - e.ts.getTime()) / 3600000) : 0,
    segnalazioni: []
  };
  if (nota) s.segnalazioni.push(nota);
  if (s.ore > 12) s.segnalazioni.push('durata anomala');
  [e, u].forEach(function (x) {
    if (!x) return;
    var es = x.esito.toUpperCase();
    if (es && es !== 'OK' && es !== 'EXTRA' && es !== 'UFFICIO') {
      var t = x.esito.toLowerCase();
      if (s.segnalazioni.indexOf(t) < 0) s.segnalazioni.push(t);
    }
    if (x.differita && s.segnalazioni.indexOf('registrata offline') < 0) s.segnalazioni.push('registrata offline');
    if (es === 'UFFICIO' && s.segnalazioni.indexOf('corretta in ufficio') < 0) s.segnalazioni.push('corretta in ufficio');
  });
  return s;
}


/* ============================================================================
   5. CODICI, LINK UNICO E COPIA DEI DIPENDENTI NEL FILE TIMBRATURE
   ============================================================================ */

/** Codice per le timbrature, nello stesso stile del foglio Timbrature. */
function codiceTimbrature_(usati) {
  var alf = 'abcdefghijkmnopqrstuvwxyz23456789', t;
  do {
    t = '';
    for (var i = 0; i < 12; i++) t += alf.charAt(Math.floor(Math.random() * alf.length));
    t += Math.floor(Math.random() * 900 + 100);
  } while (usati[t]);
  usati[t] = true;
  return t;
}

/** Indirizzo di base dei link: la pagina su GitHub, con la barra finale. */
function baseLink_() {
  var u = String(PropertiesService.getDocumentProperties().getProperty('urlApp') || '').trim();
  if (!u) return '';
  if (!/\/exec$/.test(u) && u.slice(-1) !== '/' && u.indexOf('?') < 0) u += '/';
  return u;
}
function eExec_(u) { return /\/exec(\?|$)/.test(String(u)); }

/** Il link personale con i tre codici. Con il vecchio indirizzo /exec resta quello di prima. */
function linkPersonale_(base, ore, timb, dep) {
  if (!base) return '';
  if (eExec_(base)) return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'id=' + ore;
  var q = [];
  if (ore) q.push('o=' + encodeURIComponent(ore));
  if (timb) q.push('d=' + encodeURIComponent(timb));
  if (dep) q.push('m=' + encodeURIComponent(dep));
  return base + (q.length ? '?' + q.join('&') : '');
}

/**
 * Completa i codici che mancano e riscrive i link di tutti.
 *   Codice            sempre
 *   Codice deposito   sempre
 *   Codice timbrature per tutti, tranne chi ha NO nella colonna Timbra
 * Non cambia mai un codice gia' dato: i link vecchi continuano a valere.
 * Restituisce quanti codici nuovi ha creato.
 */
function completaCodici_(base) {
  var sh = SS.getSheetByName('Dipendenti');
  var col = colonneDipendenti(sh, ['Attivo', 'Codice', 'Link personale', COL_TIMBRA, COL_COD_TIMB, COL_COD_DEP]);
  var ultima = sh.getLastRow();
  if (ultima < 2) return { nuovi: 0 };
  var n = sh.getLastColumn();
  var v = sh.getRange(1, 1, ultima, n).getValues();

  var usatiO = {}, usatiT = {}, usatiD = {};
  for (var i = 1; i < v.length; i++) {
    if (v[i][col['Codice'] - 1]) usatiO[String(v[i][col['Codice'] - 1]).toUpperCase()] = true;
    if (v[i][col[COL_COD_TIMB] - 1]) usatiT[String(v[i][col[COL_COD_TIMB] - 1]).toLowerCase()] = true;
    if (v[i][col[COL_COD_DEP] - 1]) usatiD[String(v[i][col[COL_COD_DEP] - 1]).toUpperCase()] = true;
  }
  /* i codici ore e deposito non devono mai coincidere fra loro */
  Object.keys(usatiO).forEach(function (k) { usatiD[k] = true; });
  Object.keys(usatiD).forEach(function (k) { usatiO[k] = true; });

  /* chi e' gia' nel file Timbrature con il suo codice, ma qui non ce l'ha
     ancora: riprendo quello, cosi' non nasce un doppione la' */
  var liberi = [];
  tabellaTimb_('DIPENDENTI').forEach(function (r) {
    var tok = String(r.TOKEN || '').trim().toLowerCase();
    if (tok && !usatiT[tok]) liberi.push({ chiave: chiaveNome_(String(r.NOME || '') + ' ' + String(r.COGNOME || '')), token: tok });
  });
  function tokenGiaInTimbrature(nome) {
    var k = chiaveNome_(nome), i;
    for (i = 0; i < liberi.length; i++) if (liberi[i].chiave === k) return liberi.splice(i, 1)[0].token;
    for (i = 0; i < liberi.length; i++) if (similitudine(k, liberi[i].chiave) >= 0.85) return liberi.splice(i, 1)[0].token;
    return '';
  }

  var nuovi = 0;
  for (var r = 1; r < v.length; r++) {
    if (String(v[r][0]).trim() === '') continue;
    var riga = r + 1;
    var o = String(v[r][col['Codice'] - 1] || '').trim();
    var t = String(v[r][col[COL_COD_TIMB] - 1] || '').trim();
    var d = String(v[r][col[COL_COD_DEP] - 1] || '').trim();

    if (!o) { o = generaCodice(usatiO); usatiD[o] = true; sh.getRange(riga, col['Codice']).setValue(o); nuovi++; }
    if (!d) { d = generaCodice(usatiD); usatiO[d] = true; sh.getRange(riga, col[COL_COD_DEP]).setValue(d); nuovi++; }
    if (!t && timbra_(v[r][col[COL_TIMBRA] - 1])) {
      t = tokenGiaInTimbrature(v[r][0]);
      if (t) usatiT[t] = true; else { t = codiceTimbrature_(usatiT); nuovi++; }
      sh.getRange(riga, col[COL_COD_TIMB]).setValue(t);
    }
    if (!String(v[r][col['Attivo'] - 1]).trim()) sh.getRange(riga, col['Attivo']).setValue('SI');

    /* il codice timbrature finisce nel link solo per chi timbra davvero */
    var link = linkPersonale_(base, o, timbra_(v[r][col[COL_TIMBRA] - 1]) ? t : '', d);
    if (link) sh.getRange(riga, col['Link personale']).setValue(link);
  }
  return { nuovi: nuovi };
}

/**
 * Riporta i dipendenti nel foglio DIPENDENTI del file Timbrature.
 *   - chi puo' timbrare (Timbra vuota o SI) e non c'e' ancora, viene aggiunto con un ID nuovo
 *   - nomi cambiati qui vengono cambiati anche la'
 *   - ATTIVO la' = SI se qui e' attivo e non ha NO in Timbra
 *   - i suoi lavori (da Assegnazioni) gli diventano visibili nell'elenco
 *     della timbratura. Le assegnazioni gia' presenti la' non si tolgono mai.
 * Le righe del file Timbrature si riconoscono dal codice, non dal nome.
 */
function sincronizzaTimbrature_() {
  var f = fileTimbrature_();
  if (!f) return null;
  var shT = f.getSheetByName('DIPENDENTI');
  if (!shT) return null;

  var v = shT.getDataRange().getValues();
  var testa = v[0].map(function (h) { return String(h).trim(); });
  var c = {};
  testa.forEach(function (h, i) { c[h] = i; });
  if (c.TOKEN === undefined || c.ID === undefined) return null;

  var perToken = {}, maxId = 0;
  for (var i = 1; i < v.length; i++) {
    var t = String(v[i][c.TOKEN] || '').trim().toLowerCase();
    if (t) perToken[t] = i;
    var m = String(v[i][c.ID]).match(/(\d+)/);
    if (m) maxId = Math.max(maxId, Number(m[1]));
  }

  var esito = { aggiunti: [], aggiornati: 0, assegnazioni: 0 };
  var idDi = {};

  leggi('Dipendenti').forEach(function (d) {
    var nome = String(d['Nome']).trim();
    var tok = String(d[COL_COD_TIMB] || '').trim().toLowerCase();
    if (!nome || !tok) return;
    var vuole = attivo_(d) && timbra_(d[COL_TIMBRA]);
    var parti = nome.split(/\s+/);
    var i = perToken[tok];

    if (i === undefined) {
      if (!vuole) return;
      maxId++;
      var id = 'D' + (maxId < 10 ? '0' : '') + maxId;
      var riga = testa.map(function () { return ''; });
      riga[c.ID] = id;
      if (c.NOME !== undefined) riga[c.NOME] = parti[0];
      if (c.COGNOME !== undefined) riga[c.COGNOME] = parti.slice(1).join(' ');
      riga[c.TOKEN] = tok;
      if (c.ATTIVO !== undefined) riga[c.ATTIVO] = 'SI';
      shT.appendRow(riga);
      esito.aggiunti.push(nome);
      idDi[nome] = id;
      return;
    }

    var r = v[i];
    idDi[nome] = String(r[c.ID]).trim();
    if (c.ATTIVO !== undefined) {
      var att = vuole ? 'SI' : 'NO';
      if (String(r[c.ATTIVO]).trim().toUpperCase() !== att) {
        shT.getRange(i + 1, c.ATTIVO + 1).setValue(att);
        esito.aggiornati++;
      }
    }
    if (c.NOME !== undefined && c.COGNOME !== undefined) {
      var pieno = String(r[c.NOME] || '').trim() + ' ' + String(r[c.COGNOME] || '').trim();
      if (chiaveNome_(pieno) !== chiaveNome_(nome)) {
        shT.getRange(i + 1, c.NOME + 1).setValue(parti[0]);
        shT.getRange(i + 1, c.COGNOME + 1).setValue(parti.slice(1).join(' '));
        esito.aggiornati++;
      }
    }
  });

  esito.assegnazioni = aggiungiAssegnazioniTimbrature_(f, idDi);
  return esito;
}

/** Aggiunge gli ID nella colonna DIPENDENTI di LAVORI, senza mai toglierne. */
function aggiungiAssegnazioniTimbrature_(f, idDi) {
  var shL = f.getSheetByName('LAVORI');
  if (!shL || shL.getLastRow() < 2) return 0;
  var v = shL.getDataRange().getValues();
  var testa = v[0].map(function (h) { return String(h).trim(); });
  var iCod = testa.indexOf('CODICE'), iDip = testa.indexOf('DIPENDENTI');
  if (iCod < 0 || iDip < 0) return 0;

  var rigaDi = {};
  for (var i = 1; i < v.length; i++) rigaDi[String(v[i][iCod]).trim().toUpperCase()] = i;

  var codiciDi = {};
  leggi('Commesse').forEach(function (cm) {
    var nome = String(cm['Nome'] || '').trim();
    String(cm[COL_COMMESSA_TIMB] || '').split(/[,;]/).forEach(function (x) {
      x = x.trim().toUpperCase();
      if (nome && x) (codiciDi[nome] = codiciDi[nome] || []).push(x);
    });
  });

  var modificate = {};
  leggi('Assegnazioni').forEach(function (a) {
    var id = idDi[String(a['Dipendente']).trim()];
    var codici = codiciDi[String(a['Commessa']).trim()];
    if (!id || !codici) return;
    codici.forEach(function (cod) {
      var i = rigaDi[cod];
      if (i === undefined) return;
      var elenco = String(v[i][iDip] || '').split(/[,;]/).map(function (x) { return x.trim(); })
                     .filter(function (x) { return x; });
      if (!elenco.length) return;            /* vuoto = lo vedono gia' tutti */
      if (elenco.indexOf(id) >= 0) return;
      elenco.push(id);
      v[i][iDip] = elenco.join(',');
      modificate[i] = true;
    });
  });

  var n = 0;
  Object.keys(modificate).forEach(function (i) {
    shL.getRange(Number(i) + 1, iDip + 1).setValue(v[i][iDip]);
    n++;
  });
  return n;
}

/**
 * Nome ridotto all'osso per confrontare persone scritte in modi diversi:
 * "Rossi Mario", "Mario  Rossi", "Dì Rosa Anna" e
 * "Anna Di Rosa" diventano uguali.
 */
function chiaveNome_(s) {
  return senzaAccenti_(s).toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/)
    .filter(function (x) { return x; }).sort().join(' ');
}

/** Il nome di Dipendenti che corrisponde a un nome scritto a mano, oppure ''. */
function nomeDipendenteSimile_(testo, nomi) {
  var k = chiaveNome_(testo);
  if (!k) return '';
  for (var i = 0; i < nomi.length; i++) if (chiaveNome_(nomi[i]) === k) return nomi[i];
  var meglio = '', voto = 0;
  nomi.forEach(function (n) {
    var s = similitudine(k, chiaveNome_(n));
    if (s > voto) { voto = s; meglio = n; }
  });
  return voto >= 0.8 ? meglio : '';
}


/* ============================================================================
   6. MENU: COLLEGA LE TIMBRATURE (una volta sola)
   ============================================================================ */

/**
 * Collega questo file al file Timbrature:
 *   1. ricorda dov'e' il file
 *   2. copia qui il codice timbrature di ogni persona (riconosciuta dal nome)
 *   3. abbina i lavori: scrive in Commesse il codice del QR di ogni cantiere
 * Scrive tutto nel foglio "Collegamento timbrature", con quello che resta da
 * sistemare a mano. Si puo' rilanciare: non tocca quello che e' gia' collegato.
 */
function collegaTimbrature() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var attuale = props.getProperty('fileTimbratureId') || '';

  var r = ui.prompt('Collega le timbrature',
    'Apri il foglio Google delle Timbrature, copia l\'indirizzo dalla barra del browser ' +
    'e incollalo qui.' + (attuale ? '\n\nGia\' collegato. Premi OK senza scrivere niente per rifare solo gli abbinamenti.' : ''),
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var testo = r.getResponseText().trim();
  var id = attuale;
  if (testo) {
    var m = testo.match(/\/d\/([a-zA-Z0-9_-]{20,})/) || testo.match(/^([a-zA-Z0-9_-]{20,})$/);
    if (!m) { ui.alert('Non riconosco l\'indirizzo. Copialo intero dalla barra del browser.'); return; }
    id = m[1];
  }
  if (!id) return;

  var f;
  try { f = SpreadsheetApp.openById(id); } catch (err) {
    ui.alert('Non riesco ad aprire il file. Deve essere tuo, o condiviso con te come editor.');
    return;
  }
  if (!f.getSheetByName('DIPENDENTI') || !f.getSheetByName('TIMBRATURE')) {
    ui.alert('Questo file non ha i fogli DIPENDENTI e TIMBRATURE: non sembra quello delle timbrature.');
    return;
  }
  props.setProperty('fileTimbratureId', id);
  fileTimbCache_ = f;

  var rep = abbinaTimbrature_();
  scriviReportCollegamento_(rep);

  ui.alert('Timbrature collegate',
    'Persone: ' + rep.persone.filter(function (x) { return x.esito === 'collegata'; }).length +
    ' collegate, ' + rep.persone.filter(function (x) { return x.esito !== 'collegata' && x.esito !== 'gia\' collegata'; }).length +
    ' da controllare.\n' +
    'Lavori: ' + rep.lavori.filter(function (x) { return x.esito.indexOf('collegat') === 0; }).length +
    ' collegati, ' + rep.lavori.filter(function (x) { return x.esito.indexOf('collegat') !== 0; }).length +
    ' senza abbinamento.\n\n' +
    'Il dettaglio e\' nel foglio "Collegamento timbrature".\n\n' +
    'Poi lancia "Crea i link personali": crea i link nuovi e aggiorna il file delle timbrature.',
    ui.ButtonSet.OK);
}

function abbinaTimbrature_() {
  var shD = SS.getSheetByName('Dipendenti');
  var col = colonneDipendenti(shD, [COL_TIMBRA, COL_COD_TIMB, COL_COD_DEP]);
  var dip = shD.getRange(1, 1, Math.max(shD.getLastRow(), 1), shD.getLastColumn()).getValues();
  var rep = { persone: [], lavori: [] };

  /* --- persone --- */
  var timb = tabellaTimb_('DIPENDENTI');
  var usate = {};
  timb.forEach(function (t) {
    var nomeT = (String(t.NOME || '').trim() + ' ' + String(t.COGNOME || '').trim()).trim();
    var tok = String(t.TOKEN || '').trim();
    var kT = chiaveNome_(nomeT), trovata = -1, voto = 0;

    for (var i = 1; i < dip.length; i++) {
      if (!String(dip[i][0]).trim() || usate[i]) continue;
      if (tok && String(dip[i][col[COL_COD_TIMB] - 1]).trim().toLowerCase() === tok.toLowerCase()) {
        trovata = i; voto = 2; break;
      }
      var s = (chiaveNome_(dip[i][0]) === kT) ? 1 : similitudine(kT, chiaveNome_(dip[i][0]));
      if (s > voto) { voto = s; trovata = i; }
    }

    if (trovata < 0 || voto < 0.85) {
      rep.persone.push({ qui: '', la: nomeT, esito: 'non trovata in Dipendenti: aggiungila o correggi il nome' });
      return;
    }
    usate[trovata] = true;
    var nomeQ = String(dip[trovata][0]).trim();
    var giaTok = String(dip[trovata][col[COL_COD_TIMB] - 1]).trim();
    if (voto === 2) { rep.persone.push({ qui: nomeQ, la: nomeT, esito: 'gia\' collegata' }); return; }
    if (giaTok && tok && giaTok.toLowerCase() !== tok.toLowerCase()) {
      /* se il codice di qui non e' mai arrivato nel file Timbrature, vale quello di la' */
      var esiste = timb.some(function (x) { return String(x.TOKEN || '').trim().toLowerCase() === giaTok.toLowerCase(); });
      if (esiste) {
        rep.persone.push({ qui: nomeQ, la: nomeT, esito: 'ha gia\' un altro codice timbrature: controlla' });
        return;
      }
    }
    if (!tok) {
      rep.persone.push({ qui: nomeQ, la: nomeT, esito: 'nel file timbrature non ha codice: lo crea "Crea i link personali"' });
      shD.getRange(trovata + 1, col[COL_TIMBRA]).setValue('SI');
      return;
    }
    shD.getRange(trovata + 1, col[COL_COD_TIMB]).setValue(tok);
    shD.getRange(trovata + 1, col[COL_TIMBRA]).setValue('SI');
    rep.persone.push({ qui: nomeQ, la: nomeT, esito: voto === 1 ? 'collegata' : 'collegata (nomi diversi: controlla)' });
  });
  for (var i = 1; i < dip.length; i++) {
    if (!String(dip[i][0]).trim() || usate[i]) continue;
    rep.persone.push({ qui: String(dip[i][0]).trim(), la: '', esito: 'non c\'e\' ancora nelle timbrature: la aggiunge "Crea i link personali"' });
  }

  /* --- lavori --- */
  var shC = SS.getSheetByName('Commesse');
  var testaC = shC.getRange(1, 1, 1, Math.max(shC.getLastColumn(), 1)).getValues()[0]
                 .map(function (x) { return String(x).trim(); });
  if (testaC.indexOf(COL_COMMESSA_TIMB) < 0) {
    testaC.push(COL_COMMESSA_TIMB);
    shC.getRange(1, testaC.length).setValue(COL_COMMESSA_TIMB).setFontWeight('bold');
  }
  var iNome = testaC.indexOf('Nome'), iCod = testaC.indexOf(COL_COMMESSA_TIMB);
  var com = shC.getRange(1, 1, Math.max(shC.getLastRow(), 1), testaC.length).getValues();

  var lavori = tabellaTimb_('LAVORI').map(function (l) {
    return { codice: String(l.CODICE).trim().toUpperCase(), nome: String(l.NOME_LAVORO).trim(),
             chiave: nomeLavoroSemplice_(l.NOME_LAVORO) };
  }).filter(function (l) { return l.codice; });
  var preso = {};
  for (var k = 1; k < com.length; k++) {
    String(com[k][iCod] || '').split(/[,;]/).forEach(function (x) { if (x.trim()) preso[x.trim().toUpperCase()] = true; });
  }

  for (var j = 1; j < com.length; j++) {
    var nomeC = String(com[j][iNome] || '').trim();
    if (!nomeC || nomeC.charAt(0) === '(') continue;
    if (String(com[j][iCod] || '').trim()) {
      rep.lavori.push({ commessa: nomeC, codice: String(com[j][iCod]).trim(), la: '', esito: 'collegato (gia\' prima)' });
      continue;
    }
    var kC = nomeLavoroSemplice_(nomeC), best = null, bestV = 0;
    lavori.forEach(function (l) {
      if (preso[l.codice]) return;
      var s = (l.chiave === kC) ? 1 : similitudine(nomeC, l.nome);
      if (s > bestV) { bestV = s; best = l; }
    });
    if (best && bestV >= 0.9) {
      shC.getRange(j + 1, iCod + 1).setValue(best.codice);
      preso[best.codice] = true;
      rep.lavori.push({ commessa: nomeC, codice: best.codice, la: best.nome,
                        esito: bestV === 1 ? 'collegato' : 'collegato (nomi un po\' diversi: controlla)' });
    } else {
      rep.lavori.push({ commessa: nomeC, codice: '', la: best ? best.nome + ' ?' : '',
                        esito: 'non abbinato: scrivi il codice del QR in Commesse, colonna ' + COL_COMMESSA_TIMB });
    }
  }
  lavori.forEach(function (l) {
    if (!preso[l.codice]) rep.lavori.push({ commessa: '', codice: l.codice, la: l.nome,
                                            esito: 'cantiere delle timbrature senza commessa' });
  });
  return rep;
}

function scriviReportCollegamento_(rep) {
  var nome = 'Collegamento timbrature';
  var sh = SS.getSheetByName(nome) || SS.insertSheet(nome);
  sh.clear();
  var righe = [['PERSONE', '', '', ''], ['In Gestione ore', 'Nel file Timbrature', 'Esito', '']];
  rep.persone.forEach(function (p) { righe.push([p.qui, p.la, p.esito, '']); });
  righe.push(['', '', '', '']);
  righe.push(['LAVORI', '', '', '']);
  righe.push(['Commessa', 'Codice del QR', 'Nome nelle timbrature', 'Esito']);
  rep.lavori.forEach(function (l) { righe.push([l.commessa, l.codice, l.la, l.esito]); });
  sh.getRange(1, 1, righe.length, 4).setValues(righe);
  [240, 200, 280, 460].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange(1, 1).setFontWeight('bold');
  sh.getRange(2, 1, 1, 3).setFontWeight('bold').setBackground('#eeeeea');
  var iLav = rep.persone.length + 4;
  sh.getRange(iLav, 1).setFontWeight('bold');
  sh.getRange(iLav + 1, 1, 1, 4).setFontWeight('bold').setBackground('#eeeeea');
}


/* ============================================================================
   7. LINK MASTER — vede tutto e corregge
   ============================================================================ */

/** Il mese intero: quello del cruscotto, piu' le ore timbrate di ognuno. */
function masterMese_(chiave, mese) {
  var d = caricaCruscotto(chiave, mese);   /* controlla anche la chiave */
  d.timbrature = !!fileTimbrature_();
  if (!d.timbrature) return d;

  var p = daEtichettaMese(d.mese);
  var sessioni = sessioniTimbrate_(new Date(p.anno, p.mese, 1), new Date(p.anno, p.mese + 1, 1));
  var nomeDi = nomiDaIdTimbrature_();
  var perNome = {};
  sessioni.forEach(function (s) {
    var n = nomeDi[s.idDip] || s.nomeTimb;
    perNome[n] = perNome[n] || { ore: 0, segnalazioni: 0 };
    perNome[n].ore += s.ore;
    if (s.segnalazioni.some(function (x) { return x !== 'in corso' && x !== 'corretta in ufficio' &&
                                                  x !== 'registrata offline'; })) perNome[n].segnalazioni++;
  });
  d.persone.forEach(function (x) {
    var t = perNome[x.nome];
    x.oreTimbrate = t ? arrot2_(t.ore) : 0;
    x.segnalazioniTimbrature = t ? t.segnalazioni : 0;
  });
  return d;
}

/**
 * Il dettaglio di una persona: le sue voci modificabili e le ore timbrate per lavoro.
 * Con senzaTimbrate le timbrature non si rileggono (dopo un salvataggio non cambiano:
 * la pagina tiene quelle che ha gia').
 */
function masterPersona_(chiave, mese, nome, senzaTimbrate) {
  controllaTitolare(chiave);
  mese = normalizzaMese(mese);
  nome = String(nome || '').trim();
  var voci = vociScheda(mese, nome).map(function (v) {
    return { sezione: v.sezione, commessa: v.commessa, voce: v.voce, unita: v.unita,
             q: v.q === '' ? '' : Number(v.q) || 0, prezzo: euro(v.tariffa), note: v.note || '' };
  });

  var timbrate = null;
  if (!senzaTimbrate) try {
    var dip = null, tutti = leggi('Dipendenti');
    tutti.forEach(function (x) { if (String(x['Nome']).trim() === nome) dip = x; });
    if (dip && fileTimbrature_()) timbrate = oreTimbrateDi_([nome], mese);
  } catch (err) { timbrate = null; }

  var stato = 'nessun dato', note = [];
  leggi('Registro').forEach(function (r) {
    if (normalizzaMese(r['Mese']) !== mese || String(r['Dipendente']).trim() !== nome) return;
    var s = String(r['Stato']).trim(), u = semplifica(r['Unità']);
    if (rigaDellUfficio(r)) { /* scritta dall'ufficio: non dice niente sull'invio */ }
    else if (s === 'Inviato' || s === 'Corretto' || u === 'invio') stato = 'inviato';
    else if (s === 'Bozza' && stato !== 'inviato') stato = 'in compilazione';
    if (u === 'nota' && String(r['Note'] || '').trim()) note.push(String(r['Note']).trim());
  });

  return { nome: nome, mese: mese, voci: voci, timbrate: timbrate, stato: stato, note: note,
           commesse: elencoCommesse(false), timbrateNonLette: !!senzaTimbrate };
}

/**
 * "Salva tutto" del link master: tutte le voci cambiate di una persona in un
 * colpo solo. Risponde con il dettaglio della persona e i numeri del mese gia'
 * aggiornati, cosi' la pagina non deve ricaricare niente.
 *   { k, mese, nome, voci: [ { commessa, voce, unita, q, prezzo }, ... ] }
 */
function masterScriviVoci_(p) {
  controllaTitolare(p.k);
  var mese = normalizzaMese(p.mese), nome = String(p.nome || '').trim();
  controllaPersonaMaster_(mese, nome);
  scriviVociRegistro_(mese, nome, p.voci);
  return { persona: masterPersona_(p.k, mese, nome, true), mese: caricaCruscotto(p.k, mese) };
}

/** Una voce sola (le pagine di prima della versione 16.1). */
function masterScriviVoce_(p) {
  controllaTitolare(p.k);
  var mese = normalizzaMese(p.mese), nome = String(p.nome || '').trim();
  controllaPersonaMaster_(mese, nome);
  scriviVociRegistro_(mese, nome, [{ commessa: p.commessa, voce: p.voce, unita: p.unita, q: p.q, prezzo: p.prezzo }]);
  return masterPersona_(p.k, mese, nome);
}

/**
 * I bonifici di tutti in un colpo solo: li manda il master dopo aver letto
 * il PDF dei cedolini (il PDF resta sul telefono o computer di chi lo carica,
 * qui arrivano solo nomi e importi).
 *   { k, mese, righe: [ { nome, importo }, ... ] }
 * Ogni importo sostituisce il bonifico gia' scritto per quel mese, nella sua
 * riga riservata: il dipendente non lo vede.
 */
function masterBonifici_(p) {
  controllaTitolare(p.k);
  var mese = normalizzaMese(p.mese);
  if (!mese) throw new Error('Manca il mese.');
  var nomi = leggi('Dipendenti').map(function (d) { return String(d['Nome']).trim(); });

  var perNome = {};
  (p.righe || []).forEach(function (r) {
    var nome = String(r.nome || '').trim(), imp = euro(numeroDa_(r.importo));
    if (!nome || !(imp > 0)) return;
    if (nomi.indexOf(nome) < 0) throw new Error(nome + ' non e\' nel foglio Dipendenti.');
    perNome[nome] = imp;
  });
  var elenco = Object.keys(perNome);
  if (!elenco.length) throw new Error('Nessun bonifico da scrivere.');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = SS.getSheetByName('Registro');
    var dati = sh.getDataRange().getValues();
    var riga = {};
    for (var i = 1; i < dati.length; i++) {
      if (normalizzaMese(dati[i][1]) !== mese || semplifica(dati[i][6]) !== 'bonifico') continue;
      var n = String(dati[i][2]).trim();
      if (!riga[n]) riga[n] = i + 1;
    }
    var nuove = [], ora = new Date();
    elenco.forEach(function (nome) {
      var r = riga[nome], imp = perNome[nome];
      if (r) {
        var v = dati[r - 1];
        sh.getRange(r, 6, 1, 7).setValues([[1, v[6], imp, '=F' + r + '*H' + r, v[9], v[10], v[11]]]);
      } else {
        nuove.push([ora, mese, nome, '(bonifico)', 'Bonifico', 1, 'bonifico', imp, '', 'No',
                    'Riservato', 'dal cedolino', 'inserito da te']);
      }
    });
    if (nuove.length) {
      var prima = sh.getLastRow() + 1;
      nuove.forEach(function (x, j) { x[8] = '=F' + (prima + j) + '*H' + (prima + j); });
      sh.getRange(prima, 2, nuove.length, 1).setNumberFormat('@');
      sh.getRange(prima, 1, nuove.length, 13).setValues(nuove);
    }
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return { scritti: elenco.length, mese: caricaCruscotto(p.k, mese) };
}

function controllaPersonaMaster_(mese, nome) {
  if (!mese || !nome) throw new Error('Manca il mese o la persona.');
  if (leggi('Dipendenti').map(function (d) { return String(d['Nome']).trim(); }).indexOf(nome) < 0) {
    throw new Error(nome + ' non e\' nel foglio Dipendenti.');
  }
}

function numeroDa_(x) { return Number(String(x == null ? 0 : x).replace(',', '.')) || 0; }

/**
 * Scrive nel Registro piu' voci della stessa persona e dello stesso mese.
 * Come una correzione dalla Scheda: la riga diventa "Corretto" e l'app del
 * dipendente non la sovrascrive piu' (le righe Automatico e Riservato restano tali).
 * Quantita' 0 = voce a zero. Bonifico e trattenuta vanno nella loro riga
 * riservata, che sparisce se l'importo e' 0.
 * Il Registro si legge una volta, ogni riga si scrive con un'operazione sola
 * e le righe nuove tutte insieme in fondo.
 */
function scriviVociRegistro_(mese, nome, voci) {
  var lista = (voci || []).map(function (v) {
    var unita = String(v.unita || 'ore').trim();
    var u = semplifica(unita);
    return { commessa: String(v.commessa || '').trim(), voce: String(v.voce || '').trim(),
             unita: unita, tecnica: (u === 'bonifico' || u === 'trattenuta') ? u : '',
             q: numeroDa_(v.q), prezzo: numeroDa_(v.prezzo) };
  });
  lista.forEach(function (v) {
    if (!v.tecnica && (!v.commessa || !v.voce)) throw new Error('Scrivi il luogo di lavoro e la voce.');
  });
  if (!lista.length) return 0;

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = SS.getSheetByName('Registro');
    var dati = sh.getDataRange().getValues();

    /* le righe di questa persona in questo mese */
    var riga = {};
    for (var i = 1; i < dati.length; i++) {
      if (normalizzaMese(dati[i][1]) !== mese || String(dati[i][2]).trim() !== nome) continue;
      var u = semplifica(dati[i][6]);
      var k = (u === 'bonifico' || u === 'trattenuta') ? '#' + u
            : String(dati[i][3]).trim() + '|' + String(dati[i][4]).trim();
      if (!riga[k]) riga[k] = i + 1;
    }

    var cambia = {}, nuove = [], nuovaDi = {}, ora = new Date();
    lista.forEach(function (v) {
      var k = v.tecnica ? '#' + v.tecnica : v.commessa + '|' + v.voce;
      var r = riga[k];
      if (v.tecnica) {
        var importo = euro(v.q * v.prezzo);
        if (r) {
          var vt = dati[r - 1];
          cambia[r] = importo ? [1, vt[6], importo, '=F' + r + '*H' + r, vt[9], vt[10], vt[11]] : 'togli';
        } else if (nuovaDi[k] !== undefined) {
          nuove[nuovaDi[k]][7] = importo;
        } else if (importo) {
          nuovaDi[k] = nuove.length;
          nuove.push([ora, mese, nome, '(' + v.tecnica + ')',
                      v.tecnica.charAt(0).toUpperCase() + v.tecnica.slice(1),
                      1, v.tecnica, importo, '', 'No', 'Riservato', '', 'inserito da te']);
        }
        return;
      }
      if (r) {
        var vr = dati[r - 1], stato = String(vr[10]).trim();
        if (stato !== 'Automatico' && stato !== 'Riservato') stato = 'Corretto';
        cambia[r] = [v.q, vr[6], v.prezzo, '=F' + r + '*H' + r, vr[9], stato, vr[11]];
      } else if (nuovaDi[k] !== undefined) {
        nuove[nuovaDi[k]][5] = v.q; nuove[nuovaDi[k]][7] = v.prezzo;
      } else if (v.q) {
        nuovaDi[k] = nuove.length;
        nuove.push([ora, mese, nome, v.commessa, v.voce, v.q, v.unita, v.prezzo, '',
                    'No', 'Corretto', '', 'correzione manuale']);
      }
    });

    /* 1. le righe che ci sono gia' (colonne da Quantita' a Note, F:L) */
    var togli = [];
    Object.keys(cambia).forEach(function (r) {
      if (cambia[r] === 'togli') togli.push(Number(r));
      else sh.getRange(Number(r), 6, 1, 7).setValues([cambia[r]]);
    });
    /* 2. bonifici o trattenute azzerati, dal basso per non spostare le altre */
    togli.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    /* 3. le righe nuove, in fondo e tutte insieme */
    if (nuove.length) {
      var n = sh.getLastRow() + 1;
      nuove.forEach(function (x, j) { x[8] = '=F' + (n + j) + '*H' + (n + j); });
      sh.getRange(n, 2, nuove.length, 1).setNumberFormat('@');
      sh.getRange(n, 1, nuove.length, 13).setValues(nuove);
    }
    return Object.keys(cambia).length + nuove.length;
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}

/** Tutte le timbrature del mese, persona per persona, con i cantieri per aggiungerne. */
function masterTimbrature_(chiave, mese) {
  controllaTitolare(chiave);
  if (!fileTimbrature_()) {
    return { collegato: false, mese: normalizzaMese(mese) || mesiDisponibili()[0], mesi: mesiConosciuti() };
  }
  mese = normalizzaMese(mese) || mesiDisponibili()[0];
  var p = daEtichettaMese(mese);
  var sessioni = sessioniTimbrate_(new Date(p.anno, p.mese, 1), new Date(p.anno, p.mese + 1, 1));
  var nomeDi = nomiDaIdTimbrature_();
  var mappa = mappaLavoriCommesse_();

  var persone = {};
  sessioni.forEach(function (s) {
    var n = nomeDi[s.idDip] || s.nomeTimb;
    if (!persone[n]) persone[n] = { nome: n, idDip: s.idDip, ore: 0, segnalazioni: 0, turni: [] };
    var x = persone[n];
    x.ore += s.ore;
    var grave = s.segnalazioni.filter(function (t) {
      return t !== 'in corso' && t !== 'corretta in ufficio' && t !== 'registrata offline';
    });
    if (grave.length) x.segnalazioni++;
    x.turni.push({
      data: s.data, giorno: s.giorno, lavoro: s.lavoro, codice: s.codice,
      commessa: commessaDiSessione_(s, mappa),
      entrata: s.entrata ? s.entrata.ora : '', uscita: s.uscita ? s.uscita.ora : '',
      righe: [s.entrata ? s.entrata.riga : 0, s.uscita ? s.uscita.riga : 0],
      ore: s.ore, segnalazioni: s.segnalazioni, grave: grave.length > 0
    });
  });

  var elenco = Object.keys(persone).map(function (n) {
    var x = persone[n];
    x.ore = arrot2_(x.ore);
    x.turni.sort(function (a, b) { return a.giorno < b.giorno ? -1 : (a.giorno > b.giorno ? 1 : (a.entrata < b.entrata ? -1 : 1)); });
    return x;
  }).sort(function (a, b) { return a.nome < b.nome ? -1 : 1; });

  /* chi timbra ma questo mese non ha timbrature: serve per aggiungergli un turno */
  var idDi = idTimbratureDi_();
  var tutti = Object.keys(idDi).sort().map(function (n) { return { nome: n, idDip: idDi[n] }; });

  var lavori = tabellaTimb_('LAVORI').filter(function (l) {
    return String(l.ATTIVO).trim().toUpperCase() !== 'NO';
  }).map(function (l) { return { codice: String(l.CODICE).trim(), nome: String(l.NOME_LAVORO).trim() }; })
    .sort(function (a, b) { return a.nome.toUpperCase() < b.nome.toUpperCase() ? -1 : 1; });

  return { collegato: true, mese: mese, mesi: mesiConosciuti(), persone: elenco,
           tutti: tutti, lavori: lavori };
}

/**
 * Corregge le timbrature dal link master. Non cancella mai niente:
 *   annulla   la timbratura resta nel foglio, con TIPO = ANNULLATA
 *   correggi  annulla l'entrata o l'uscita sbagliata e scrive quella giusta
 *   nuovo     aggiunge un turno intero (entrata e uscita)
 * Le righe scritte dall'ufficio hanno ESITO = UFFICIO e una nota.
 */
function masterCorreggiTimbratura_(p) {
  controllaTitolare(p.k);
  var f = fileTimbrature_();
  if (!f) throw new Error('Le timbrature non sono collegate. Menu: Collega le timbrature.');
  var sh = f.getSheetByName('TIMBRATURE');
  var testa = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]
                .map(function (h) { return String(h).trim(); });
  var c = {};
  testa.forEach(function (h, i) { c[h] = i; });
  var oggi = Utilities.formatDate(new Date(), FUSO, 'dd/MM/yyyy');

  function annulla(riga) {
    riga = Number(riga);
    if (!(riga >= 2)) return;
    var tipo = String(sh.getRange(riga, c.TIPO + 1).getValue()).trim().toUpperCase();
    if (tipo !== 'ENTRATA' && tipo !== 'USCITA') return;
    sh.getRange(riga, c.TIPO + 1).setValue('ANNULLATA');
    var nota = String(sh.getRange(riga, c.NOTE + 1).getValue() || '').trim();
    sh.getRange(riga, c.NOTE + 1).setValue((nota ? nota + ' — ' : '') + 'annullata dall\'ufficio il ' + oggi);
  }

  function quando(giorno, ora) {
    var m = String(giorno || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var h = String(ora || '').match(/^(\d{1,2})[:.](\d{2})$/);
    if (!m || !h) throw new Error('Scrivi data e ora, per esempio 08:30.');
    return Utilities.parseDate(m[1] + '-' + m[2] + '-' + m[3] + ' ' + ('0' + h[1]).slice(-2) + ':' + h[2],
                               FUSO, 'yyyy-MM-dd HH:mm');
  }

  function scrivi(ts, tipo, idDip, codice, lavoro) {
    var nomeT = '';
    tabellaTimb_('DIPENDENTI').forEach(function (d) {
      if (String(d.ID).trim() === idDip) nomeT = (String(d.NOME || '').trim() + ' ' + String(d.COGNOME || '').trim()).trim();
    });
    if (!nomeT) throw new Error('Persona non trovata nel file delle timbrature.');
    var riga = testa.map(function () { return ''; });
    riga[c.TIMESTAMP] = ts;
    riga[c.DATA] = Utilities.formatDate(ts, FUSO, 'dd/MM/yyyy');
    riga[c.ORA] = Utilities.formatDate(ts, FUSO, 'HH:mm:ss');
    riga[c.ID_DIP] = idDip;
    riga[c.DIPENDENTE] = nomeT;
    riga[c.CODICE_LAVORO] = codice;
    riga[c.LAVORO] = lavoro;
    riga[c.TIPO] = tipo;
    riga[c.ESITO] = 'UFFICIO';
    riga[c.NOTE] = 'inserita dall\'ufficio il ' + oggi;
    if (c.UID !== undefined) riga[c.UID] = 'uff-' + new Date().getTime().toString(36) + '-' + Math.floor(Math.random() * 1e6);
    sh.appendRow(riga);
  }

  function lavoroDa(codice, testoLibero) {
    codice = String(codice || '').trim().toUpperCase();
    if (codice && codice !== 'EXTRA') {
      var l = null;
      tabellaTimb_('LAVORI').forEach(function (x) { if (String(x.CODICE).trim().toUpperCase() === codice) l = x; });
      if (!l) throw new Error('Cantiere ' + codice + ' non trovato.');
      return { codice: codice, nome: String(l.NOME_LAVORO).trim() };
    }
    var t = String(testoLibero || '').trim();
    if (t.length < 3) throw new Error('Scegli il cantiere.');
    return { codice: 'EXTRA', nome: t };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (p.op === 'annulla') {
      (p.righe || []).forEach(annulla);
    } else if (p.op === 'correggi' || p.op === 'nuovo') {
      var idDip = String(p.idDip || '').trim();
      if (!idDip) throw new Error('Manca la persona.');
      var lav = lavoroDa(p.codice, p.lavoro);
      var e = quando(p.giorno, p.entrata);
      var u = p.uscita ? quando(p.giorno, p.uscita) : null;
      if (u && u <= e) u = new Date(u.getTime() + 86400000);   /* turno a cavallo della mezzanotte */
      if (u && (u.getTime() - e.getTime()) > 16 * 3600000) throw new Error('Il turno supera le 16 ore: controlla gli orari.');

      if (p.op === 'correggi') {
        var vecchie = (p.righe || []).map(Number);
        /* tengo le righe che non cambiano, cosi' resta la posizione GPS originale */
        var tieniE = false, tieniU = false;
        if (vecchie[0] >= 2) {
          var tsE = sh.getRange(vecchie[0], c.TIMESTAMP + 1).getValue();
          tieniE = tsE instanceof Date && Math.abs(tsE.getTime() - e.getTime()) < 60000 &&
                   String(sh.getRange(vecchie[0], c.CODICE_LAVORO + 1).getValue()).trim().toUpperCase() === lav.codice;
          if (!tieniE) annulla(vecchie[0]);
        }
        if (vecchie[1] >= 2) {
          var tsU = sh.getRange(vecchie[1], c.TIMESTAMP + 1).getValue();
          tieniU = !!u && tsU instanceof Date && Math.abs(tsU.getTime() - u.getTime()) < 60000;
          if (!tieniU) annulla(vecchie[1]);
        }
        if (!tieniE) scrivi(e, 'ENTRATA', idDip, lav.codice, lav.nome);
        if (u && !tieniU) scrivi(u, 'USCITA', idDip, lav.codice, lav.nome);
      } else {
        scrivi(e, 'ENTRATA', idDip, lav.codice, lav.nome);
        if (u) scrivi(u, 'USCITA', idDip, lav.codice, lav.nome);
      }
    } else {
      throw new Error('Operazione non riconosciuta.');
    }
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return masterTimbrature_(p.k, p.mese);
}

/** Elenco delle persone con i loro link, da copiare e mandare su WhatsApp. */
function masterPersone_(chiave) {
  controllaTitolare(chiave);
  var base = baseLink_();
  return {
    base: base,
    persone: leggi('Dipendenti').filter(function (d) { return String(d['Nome']).trim(); }).map(function (d) {
      var o = String(d['Codice'] || '').trim(), t = String(d[COL_COD_TIMB] || '').trim();
      var dep = String(d[COL_COD_DEP] || '').trim(), timbra = timbra_(d[COL_TIMBRA]);
      return {
        nome: String(d['Nome']).trim(), attivo: attivo_(d), timbra: timbra,
        pagina: aInterventi_(d) ? 'interventi' : 'ore',
        gruppo: String(d['Gruppo'] || '').trim(),
        bonificoFisso: euro(numeroDa_(d[COL_BON_FISSO])) || null,
        link: String(d['Link personale'] || '').trim() || linkPersonale_(base, o, timbra ? t : '', dep),
        manca: [!o ? 'ore' : '', timbra && !t ? 'timbrature' : '', !dep ? 'deposito' : '']
                 .filter(function (x) { return x; })
      };
    }).sort(function (a, b) { return a.nome < b.nome ? -1 : 1; })
  };
}
