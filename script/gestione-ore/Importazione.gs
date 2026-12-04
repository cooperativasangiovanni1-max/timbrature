/* ============================================================================
   IMPORTAZIONE DAI FILE DELLA COOPERATIVA (una volta sola)

   I dati letti dai file Condomini, Derattizzazione e Giardini sono nel file
   DatiImportazione.gs. Si importano in due passi, dal menu Gestione ore:

   1. "Importa dai file: 1. prepara gli abbinamenti"
      Crea il foglio "Importazione": una riga per ogni nome dei file, con il
      lavoro del programma a cui l'ho abbinato. Controlla la colonna
      "Lavoro nel programma":
        - un nome di Commesse     -> i dati vanno su quel lavoro
        - "(nuovo) Nome"          -> si crea il lavoro in Commesse con quel nome
        - "NO" o vuoto            -> quella riga non si importa
      Piu' righe possono andare sullo stesso lavoro (es. le sedi di Parco
      Bellaria su "Parco Bellaria"): canoni e fatture si sommano.

   2. "Importa dai file: 2. importa"
      Scrive scheda cliente (solo le caselle vuote), canoni da gennaio 2026
      (solo per i lavori che non ne hanno), fatture 2026 con lo stato pagata o
      da incassare (dai colori del file), servizi a calendario (derattizzazione
      e giardini) con gli interventi gia' fatti nel 2026.
      Non tocca quello che c'e' gia': si puo' rilanciare senza fare doppioni.
      Non scrive paghe nel Registro: gli interventi passati sono gia' pagati.

   Finita l'importazione si possono cancellare Importazione.gs e
   DatiImportazione.gs: i due comandi spariscono dal menu.
   ============================================================================ */

var FOGLIO_IMPORTAZIONE = 'Importazione';
var TESTA_IMPORTAZIONE = ['Fonte', 'Nome nel file', 'Lavoro nel programma', 'Come l\'ho abbinato', 'Cosa si importa', 'Esito'];

/* I dati dei file, con le fatture scritte per intero. */
var VOCI_IMPORTAZIONE_ = null;
function vociImportazione_() {
  if (VOCI_IMPORTAZIONE_) return VOCI_IMPORTAZIONE_;
  var note = DATI_IMPORTAZIONE.note || {};
  VOCI_IMPORTAZIONE_ = DATI_IMPORTAZIONE.voci.map(function (v) {
    var w = {};
    Object.keys(v).forEach(function (k) { w[k] = v[k]; });
    w.fatture = (v.fatture || []).map(function (f) {
      if (!Array.isArray(f)) return f;
      var n = String(f[6] || '');
      Object.keys(note).forEach(function (k) { n = n.split(k).join(note[k]); });
      return { mese: f[0], numero: f[1], documento: f[2], importo: f[3], pagata: !!f[4], emessa: f[5], note: n, servizio: f[7] || '' };
    });
    return w;
  });
  return VOCI_IMPORTAZIONE_;
}

/* ------------------------------------------------------- abbinare i nomi */
/* ATTENZIONE: tutti i file .gs condividono gli stessi nomi. Qui si usa chiaveLavoro_:
   chiaveNome_ c'e' gia' in App.gs e serve a riconoscere i dipendenti. */

function chiaveLavoro_(s, senzaParentesi) {
  s = String(s || '').toLowerCase();
  try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* vecchio motore: va bene lo stesso */ }
  if (senzaParentesi) s = s.replace(/\([^)]*\)/g, ' ');
  s = s.replace(/&/g, ' e ').replace(/[’'`]/g, ' ');
  s = s.replace(/\b(cond|condominio|uff|ufficio|giard|giardino|giardini)\b\.?/g, ' ');
  return s.replace(/[^a-z0-9]+/g, ' ').trim();
}

function paroleNome_(s) {
  return chiaveLavoro_(s, true).split(' ').filter(function (p) { return p.length >= 3 && !/^\d+$/.test(p); });
}
/* i numeri del nome ("Acquamela 1" e "Acquamela 2" sono lavori diversi) */
function numeriNome_(s) { return chiaveLavoro_(s).split(' ').filter(function (p) { return /^\d+$/.test(p); }).join(' '); }

/** Il lavoro del programma piu' simile a un nome del file: { lavoro, come } */
function proponiLavoro_(nome, commesse) {
  var k = chiaveLavoro_(nome), k2 = chiaveLavoro_(nome, true);
  var uguali = commesse.filter(function (c) { return chiaveLavoro_(c) === k; });
  if (uguali.length === 1) return { lavoro: uguali[0], come: 'uguale' };
  var simili = commesse.filter(function (c) { return chiaveLavoro_(c, true) === k2 && k2; });
  if (simili.length === 1) return { lavoro: simili[0], come: 'simile: controlla' };
  var p = paroleNome_(nome);
  if (p.length) {
    var nn = numeriNome_(nome);
    var dentro = commesse.filter(function (c) {
      var q = paroleNome_(c), nc = numeriNome_(c);
      if (!q.length || (nn && nc && nn !== nc)) return false;
      var tutte = function (a, b) { return a.every(function (x) { return b.indexOf(x) >= 0; }); };
      return tutte(p, q) || tutte(q, p);
    });
    if (dentro.length === 1) return { lavoro: dentro[0], come: 'simile: controlla' };
    if (dentro.length > 1) {
      return { lavoro: '(nuovo) ' + nome, come: 'piu\' lavori possibili: ' + dentro.slice(0, 4).join(', ') };
    }
  }
  return { lavoro: '(nuovo) ' + nome, come: 'non trovato: si crea' };
}

/** "Cosa si importa", in parole. */
function riassuntoVoce_(v) {
  var x = [];
  var c = v.cliente || {};
  if (c.amministratore || c.indirizzo || c.fatturazione) x.push('scheda cliente');
  if (v.canone !== null && v.canone !== undefined) x.push('canone ' + numeroItaliano_(v.canone) + ' €');
  var fat = {}, aperte = {};
  (v.fatture || []).forEach(function (f) {
    var k = (f.servizio || '') + '|' + (f.numero || f.mese);
    fat[k] = true;
    if (!f.pagata) aperte[k] = true;
  });
  var nf = Object.keys(fat).length, na = Object.keys(aperte).length;
  if (nf) x.push(nf + (nf === 1 ? ' fattura' : ' fatture') + (na ? ' (' + na + ' da incassare)' : ''));
  (v.servizi || []).forEach(function (s) {
    x.push(s.tipo.toLowerCase() + ' con ' + (s.operatore || 'operatore da scegliere') +
           (s.fatti.length ? ', ' + s.fatti.length + (s.fatti.length === 1 ? ' intervento fatto' : ' interventi fatti') : ''));
  });
  return x.join(', ') + (v.note ? '. ' + v.note : '');
}

/* ------------------------------------------------------------- passo 1 */

function preparaImportazione() {
  var ui = SpreadsheetApp.getUi();
  var n = preparaImportazione_();
  ui.alert('Importazione: passo 1',
    'Nel foglio "Importazione" ci sono ' + n.righe + ' nomi dei file. ' + n.uguali + ' abbinati con sicurezza, ' +
    n.simili + ' da controllare, ' + n.nuovi + ' nuovi (si creano in Commesse).\n\n' +
    'Controlla la colonna "Lavoro nel programma": scegli il lavoro giusto, lascia "(nuovo) Nome" per crearlo, ' +
    'oppure scrivi NO per saltarlo. Poi lancia "Importa dai file: 2. importa".', ui.ButtonSet.OK);
}

function preparaImportazione_() {
  assicuraFogli();
  var commesse = elencoCommesse().filter(function (c) { return c.charAt(0) !== '('; });
  var sh = SS.getSheetByName(FOGLIO_IMPORTAZIONE);
  var prima = {};
  if (sh && sh.getLastRow() > 1) {
    /* rilanciato: le scelte gia' fatte restano */
    sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
      prima[String(r[0]).trim() + '|' + String(r[1]).trim()] = String(r[2]).trim();
    });
  }
  if (!sh) sh = SS.insertSheet(FOGLIO_IMPORTAZIONE);
  sh.clear();
  var conta = { righe: 0, uguali: 0, simili: 0, nuovi: 0 };
  var righe = [TESTA_IMPORTAZIONE];
  vociImportazione_().forEach(function (v) {
    var k = v.fonte + '|' + v.nome, pr;
    if (prima[k] !== undefined) pr = { lavoro: prima[k], come: 'scelto da te' };
    else pr = proponiLavoro_(v.nome, commesse);
    if (pr.come === 'uguale') conta.uguali++;
    else if (/^\(nuovo\)/.test(pr.lavoro)) conta.nuovi++;
    else conta.simili++;
    righe.push([v.fonte, v.nome, pr.lavoro, pr.come, riassuntoVoce_(v), '']);
    conta.righe++;
  });
  sh.getRange(1, 1, righe.length, TESTA_IMPORTAZIONE.length).setValues(righe);
  sh.getRange(1, 1, 1, TESTA_IMPORTAZIONE.length).setFontWeight('bold').setBackground('#eeeeea');
  sh.setFrozenRows(1);
  sh.setColumnWidth(2, 260); sh.setColumnWidth(3, 260); sh.setColumnWidth(4, 200); sh.setColumnWidth(5, 420);
  if (righe.length > 1 && commesse.length) {
    sh.getRange(2, 3, righe.length - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(commesse.slice(0, 480), true).setAllowInvalid(true).build());
  }
  dimenticaLetture_();
  return conta;
}

/* ------------------------------------------------------------- passo 2 */

function eseguiImportazione() {
  var ui = SpreadsheetApp.getUi();
  if (!SS.getSheetByName(FOGLIO_IMPORTAZIONE)) {
    ui.alert('Prima lancia "Importa dai file: 1. prepara gli abbinamenti".');
    return;
  }
  if (ui.alert('Importazione: passo 2', 'Importo i dati dei file sui lavori scelti nel foglio "Importazione"? ' +
      'Quello che c\'e\' gia\' nel programma non si tocca.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var e = eseguiImportazione_();
  ui.alert('Importazione fatta',
    'Lavori nuovi in Commesse: ' + e.lavoriNuovi + '\nSchede cliente completate: ' + e.schede +
    '\nCanoni scritti (da gennaio 2026): ' + e.canoni + '\nRighe di fatture: ' + e.fatture +
    '\nServizi a calendario: ' + e.servizi + '\nInterventi passati: ' + e.fatti +
    (e.saltate ? '\nRighe saltate (NO o vuote): ' + e.saltate : '') +
    '\n\nIl dettaglio e\' nella colonna Esito del foglio Importazione.', ui.ButtonSet.OK);
}

function eseguiImportazione_() {
  var esito = { lavoriNuovi: 0, schede: 0, canoni: 0, fatture: 0, servizi: 0, fatti: 0, saltate: 0 };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    assicuraFogli();
    assicuraFatture_();
    assicuraServizi_();
    var shI = SS.getSheetByName(FOGLIO_IMPORTAZIONE);
    var scelte = shI.getRange(2, 1, Math.max(shI.getLastRow() - 1, 1), 3).getValues();
    var perChiave = {};
    vociImportazione_().forEach(function (v) { perChiave[v.fonte + '|' + v.nome] = v; });
    var dipendenti = dipendentiAttivi();

    /* 1. i lavori: quelli nuovi si creano in Commesse */
    var commesse = elencoCommesse();
    var shC = SS.getSheetByName('Commesse');
    var testaC = shC.getRange(1, 1, 1, shC.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var lavori = [];        /* [riga del foglio Importazione, voce, lavoro] */
    var esiti = scelte.map(function () { return ''; });
    scelte.forEach(function (r, i) {
      var v = perChiave[String(r[0]).trim() + '|' + String(r[1]).trim()];
      var scelta = String(r[2] || '').trim();
      if (!v) return;
      if (!scelta || /^no$/i.test(scelta)) { esiti[i] = 'saltata'; esito.saltate++; return; }
      var lavoro = scelta.replace(/^\(nuovo\)\s*/i, '').trim();
      if (!lavoro) { esiti[i] = 'saltata'; esito.saltate++; return; }
      if (commesse.indexOf(lavoro) < 0) {
        var nuova = testaC.map(function () { return ''; });
        var metti = function (c, x) { var j = testaC.indexOf(c); if (j >= 0) nuova[j] = x; };
        metti('Codice', 'C' + ('000' + (shC.getLastRow() + 1)).slice(-3));
        metti('Nome', lavoro);
        metti('Tipo', 'A ore');
        metti('Attiva', 'SI');
        shC.appendRow(nuova);
        commesse.push(lavoro);
        esito.lavoriNuovi++;
        esiti[i] = 'nuovo lavoro; ';
      }
      lavori.push([i, v, lavoro]);
    });
    dimenticaLetture_();

    /* 2. scheda cliente: solo le caselle vuote */
    var anag = anagraficaLavori_();
    var campi = [['amministratore', COL_AMMINISTRATORE], ['indirizzo', COL_INDIRIZZO], ['fatturazione', COL_FATTURAZIONE], ['note', COL_NOTE_CLIENTE]];
    var giaScritti = {};
    lavori.forEach(function (x) {
      var c = x[1].cliente || {}, a = anag[x[2]] || {}, scritto = false;
      campi.forEach(function (cp) {
        var val = String(c[cp[0]] || '').trim();
        var k = x[2] + '|' + cp[0];
        if (!val) return;
        if (String(a[cp[0]] || '').trim() && !giaScritti[k]) return;
        var testo = val;
        if (giaScritti[k]) {
          if (cp[0] !== 'note') return;                         /* piu' righe sullo stesso lavoro: le note si sommano */
          testo = giaScritti[k] + ' | ' + val;
        }
        var y = { lavoro: x[2] }; y[cp[0]] = testo.slice(0, 400);
        scriviInCommesse_([y], cp[1], cp[0]);
        giaScritti[k] = testo;
        scritto = true;
      });
      if (scritto) { esito.schede++; esiti[x[0]] += 'scheda; '; }
    });

    /* 3. canoni da gennaio 2026, solo per chi non ne ha */
    var shConti = assicuraConti_();
    var conCanone = {};
    shConti.getDataRange().getValues().slice(1).forEach(function (r) {
      if (semplifica(r[1]) === 'canone') conCanone[String(r[2]).trim()] = true;
    });
    var canoni = {}, ordineCanoni = [];
    lavori.forEach(function (x) {
      if (x[1].canone === null || x[1].canone === undefined || conCanone[x[2]]) return;
      if (canoni[x[2]] === undefined) { canoni[x[2]] = 0; ordineCanoni.push(x[2]); }
      canoni[x[2]] = euro(canoni[x[2]] + x[1].canone);
      esiti[x[0]] += 'canone; ';
    });
    if (ordineCanoni.length) {
      var ora = new Date();
      var nuoveC = ordineCanoni.map(function (l) { return ['gennaio 2026', 'Canone', l, 'dal file Condomini', canoni[l], ora, Utilities.getUuid().slice(0, 8)]; });
      var pc = shConti.getLastRow() + 1;
      shConti.getRange(pc, 1, nuoveC.length, 1).setNumberFormat('@');
      shConti.getRange(pc, 1, nuoveC.length, TESTA_CONTI.length).setValues(nuoveC);
      esito.canoni = nuoveC.length;
    }

    /* 4. fatture 2026: una riga per lavoro, servizio e mese (righe del file sullo stesso lavoro: si sommano) */
    var shF = SS.getSheetByName('Fatture');
    var tF = shF.getRange(1, 1, 1, shF.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var esistenti = {};
    righeFatture_().forEach(function (r) { esistenti[r.mese + '|' + r.luogo + '|' + r.servizio] = true; });
    var fatt = {}, ordineF = [];
    lavori.forEach(function (x) {
      (x[1].fatture || []).forEach(function (f) {
        var k = f.mese + '|' + x[2] + '|' + (f.servizio || '');
        if (esistenti[k]) return;
        if (!fatt[k]) { fatt[k] = { mese: f.mese, luogo: x[2], servizio: f.servizio || '', numero: '', documento: f.documento, importo: null,
                                    pagata: true, emessa: f.emessa, note: [] }; ordineF.push(k); }
        var y = fatt[k];
        if (!y.numero && f.numero) y.numero = f.numero;
        if (f.importo !== null && f.importo !== undefined) y.importo = euro((y.importo || 0) + f.importo);
        y.pagata = y.pagata && f.pagata;
        if (f.note && y.note.indexOf(f.note) < 0) y.note.push(f.note);
      });
      if ((x[1].fatture || []).length) esiti[x[0]] += 'fatture; ';
    });
    if (ordineF.length) {
      var nuoveF = ordineF.map(function (k) {
        var y = fatt[k], riga = tF.map(function () { return ''; });
        var metti = function (c, val) { var j = tF.indexOf(c); if (j >= 0) riga[j] = val; };
        riga[0] = y.mese; riga[1] = y.luogo; riga[2] = 'SI'; riga[3] = new Date();
        metti('Servizio', y.servizio); metti('Numero', y.numero); metti('Importo', y.importo === null ? '' : y.importo);
        metti('Documento', y.documento || 'Fattura'); metti('Emessa il', giorno_(y.emessa) || '');
        metti('Pagata', y.pagata ? 'SI' : 'NO'); metti('Note', y.note.join('; ').slice(0, 200));
        return riga;
      });
      var pf = shF.getLastRow() + 1;
      shF.getRange(pf, 1, nuoveF.length, 1).setNumberFormat('@');
      shF.getRange(pf, 1, nuoveF.length, tF.length).setValues(nuoveF);
      esito.fatture = nuoveF.length;
    }

    /* 5. servizi a calendario e interventi gia' fatti */
    dimenticaLetture_();
    var shS = SS.getSheetByName(FOGLIO_SERVIZI), shSF = SS.getSheetByName(FOGLIO_SERVIZI_FATTI);
    var tS = shS.getRange(1, 1, 1, shS.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var tSF = shSF.getRange(1, 1, 1, shSF.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var servEsistenti = {};
    serviziTutti_().forEach(function (s) { servEsistenti[s.lavoro + '|' + s.tipo] = s.id; });
    var fattiEsistenti = {};
    serviziFatti_().forEach(function (f) { fattiEsistenti[f.servizio + '|' + isoGiorno_(f.data)] = true; });
    var nuoviS = [], nuoviF = [];
    lavori.forEach(function (x) {
      (x[1].servizi || []).forEach(function (s) {
        var k = x[2] + '|' + s.tipo, id = servEsistenti[k];
        var operatore = s.operatore && dipendenti.indexOf(s.operatore) >= 0 ? s.operatore : '';
        var nota = [s.note, s.operatore && !operatore ? 'operatore ' + s.operatore + ' non trovato in Dipendenti' : '']
          .filter(function (y) { return y; }).join('; ');
        if (!id) {
          id = 'S-' + Utilities.getUuid().slice(0, 6);
          servEsistenti[k] = id;
          var riga = tS.map(function () { return ''; });
          var metti = function (c, val) { var j = tS.indexOf(c); if (j >= 0) riga[j] = val; };
          metti('ID', id); metti('Lavoro', x[2]); metti('Tipo', s.tipo); metti('Operatore', operatore);
          metti('Postazioni', s.postazioni || ''); metti('Ogni (giorni)', s.ogni || '');
          metti('Interventi estivi', s.estivi || ''); metti('Interventi invernali', s.invernali || '');
          metti('Prezzo', s.prezzo === null || s.prezzo === undefined ? '' : s.prezzo); metti('Prezzo per', s.prezzoPer || 'intervento');
          metti('Paga operatore', s.paga === null || s.paga === undefined ? '' : s.paga);
          metti('Costi amministrazione', s.costiAmm || ''); metti('Fatturazione', s.fatturazione || 'A intervento');
          metti('Attivo', 'SI'); metti('Note', nota);
          nuoviS.push(riga);
          esito.servizi++;
          esiti[x[0]] += s.tipo.toLowerCase() + '; ';
        }
        s.fatti.forEach(function (d) {
          if (fattiEsistenti[id + '|' + d]) return;
          fattiEsistenti[id + '|' + d] = true;
          var r = tSF.map(function () { return ''; });
          var metti = function (c, val) { var j = tSF.indexOf(c); if (j >= 0) r[j] = val; };
          metti('ID', 'SF-' + Utilities.getUuid().slice(0, 8)); metti('Data', giorno_(d)); metti('Servizio', id);
          metti('Lavoro', x[2]); metti('Tipo', s.tipo); metti('Operatore', operatore);
          metti('Postazioni', s.postazioni || ''); metti('Paga', s.paga || 0);
          metti('Ricavo', s.prezzoPer === 'intervento' && s.prezzo ? s.prezzo : 0); metti('Costi amministrazione', s.costiAmm || 0);
          metti('Registrato il', new Date()); metti('Registrato da', 'importato dal file');
          nuoviF.push(r);
          esito.fatti++;
        });
      });
    });
    if (nuoviS.length) shS.getRange(shS.getLastRow() + 1, 1, nuoviS.length, tS.length).setValues(nuoviS);
    if (nuoviF.length) {
      var pf2 = shSF.getLastRow() + 1;
      shSF.getRange(pf2, 1, nuoviF.length, tSF.length).setValues(nuoviF);
      shSF.getRange(pf2, tSF.indexOf('Data') + 1, nuoviF.length, 1).setNumberFormat('dd/mm/yyyy');
    }

    /* l'esito, riga per riga */
    shI.getRange(2, 6, esiti.length, 1).setValues(esiti.map(function (e, i) {
      return [e ? e.replace(/;\s*$/, '') : (scelte[i][1] ? 'gia\' tutto nel programma' : '')];
    }));
    return esito;
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}
