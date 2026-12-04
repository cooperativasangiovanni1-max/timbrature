/* ============================================================================
   SERVIZI A CALENDARIO: derattizzazione, giardini (e domani altro)

   Un servizio e' un lavoro che si ripete durante l'anno per un cliente:
   le ricariche delle trappole ogni 90 giorni, i giardini con tanti interventi
   d'estate e meno d'inverno. Ogni riga del foglio "Servizi" dice:
     - per chi (Lavoro, cioe' il nome in Commesse), che cosa (Tipo), chi lo fa
       (Operatore), quante postazioni;
     - ogni quanto: "Ogni (giorni)" (es. 90: la prossima e' 90 giorni dopo
       l'ultima) oppure, se e' vuoto, "Interventi estivi" (aprile-settembre)
       e "Interventi invernali" (ottobre-marzo), distribuiti nella stagione;
     - quanto paga il cliente (Prezzo, "per" intervento, mese, trimestre o
       anno), quanto prende l'operatore per ogni intervento (Paga operatore),
       i costi di amministrazione per intervento e come si fattura.

   Quando l'operatore tocca "Fatto" nella sua pagina, nel foglio
   "Servizi fatti" va una riga e nel Registro va la sua paga (stato
   Automatico: il dipendente non la vede tra le voci da scrivere e salvando
   la sua pagina non si cancella; nella colonna Email c'e' "servizio:ID").
   Cosi' la paga arriva in busta come tutto il resto, la scadenza dopo si
   calcola da sola e nel master l'intervento risulta da fatturare.
   ============================================================================ */

var FOGLIO_SERVIZI = 'Servizi';
var TESTA_SERVIZI = ['ID', 'Lavoro', 'Tipo', 'Operatore', 'Postazioni', 'Ogni (giorni)',
  'Interventi estivi', 'Interventi invernali', 'Prezzo', 'Prezzo per', 'Paga operatore',
  'Costi amministrazione', 'Fatturazione', 'Attivo', 'Inizio', 'Note'];

var FOGLIO_SERVIZI_FATTI = 'Servizi fatti';
var TESTA_SERVIZI_FATTI = ['ID', 'Data', 'Servizio', 'Lavoro', 'Tipo', 'Operatore', 'Postazioni',
  'Note', 'Paga', 'Ricavo', 'Costi amministrazione', 'Registrato il', 'Registrato da'];

var TIPI_SERVIZIO = ['Derattizzazione', 'Giardino', 'Disinfestazione'];
var PREZZO_PER = ['intervento', 'mese', 'trimestre', 'anno'];
var FATTURAZIONI = ['A intervento', 'Mensile', 'Bimestrale', 'Trimestrale', 'Semestrale', 'Annuale', 'Con il canone'];
var MESI_PREZZO = { intervento: 0, mese: 1, trimestre: 3, anno: 12 };

/** La riga del Registro e' la paga di un servizio a calendario? */
function rigaServizio_(r) { return /^servizio:/.test(String(r['Email'] || '')); }

function assicuraServizi_() {
  [[FOGLIO_SERVIZI, TESTA_SERVIZI], [FOGLIO_SERVIZI_FATTI, TESTA_SERVIZI_FATTI]].forEach(function (x) {
    var sh = SS.getSheetByName(x[0]);
    if (!sh) {
      sh = SS.insertSheet(x[0]);
      sh.getRange(1, 1, 1, x[1].length).setValues([x[1]]).setFontWeight('bold');
      sh.setFrozenRows(1);
      dimenticaLetture_();
    } else {
      colonneDipendenti(sh, x[1]);
    }
  });
}

/* ---------------------------------------------------------------- lettura */

function giorno_(d) {
  if (!(d instanceof Date)) {
    var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/) || String(d || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return null;
    d = m[0].indexOf('/') > 0 ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
                              : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function piuGiorni_(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + Math.round(n)); }
function isoGiorno_(d) { return d ? d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()) : ''; }
function numeroOVuoto_(v) { var s = String(v === null || v === undefined ? '' : v).replace(',', '.').trim(); return s === '' || isNaN(Number(s)) ? null : Number(s); }

/** Tutti i servizi (anche quelli spenti, con attivo: false). */
function serviziTutti_() {
  return leggi(FOGLIO_SERVIZI).map(function (r) {
    var id = String(r['ID'] || '').trim();
    if (!id || !String(r['Lavoro'] || '').trim()) return null;
    var per = semplifica(r['Prezzo per']) || 'intervento';
    if (MESI_PREZZO[per] === undefined) per = 'intervento';
    return {
      id: id,
      lavoro: String(r['Lavoro']).trim(),
      tipo: String(r['Tipo'] || '').trim() || 'Servizio',
      operatore: String(r['Operatore'] || '').trim(),
      postazioni: String(r['Postazioni'] === undefined ? '' : r['Postazioni']).trim(),
      ogni: numeroOVuoto_(r['Ogni (giorni)']) || 0,
      estivi: numeroOVuoto_(r['Interventi estivi']) || 0,
      invernali: numeroOVuoto_(r['Interventi invernali']) || 0,
      prezzo: numeroOVuoto_(r['Prezzo']),
      prezzoPer: per,
      paga: numeroOVuoto_(r['Paga operatore']),
      costiAmm: numeroOVuoto_(r['Costi amministrazione']) || 0,
      fatturazione: String(r['Fatturazione'] || '').trim() || 'A intervento',
      attivo: String(r['Attivo'] || 'SI').toUpperCase().trim() !== 'NO',
      inizio: giorno_(r['Inizio']),
      note: String(r['Note'] || '').trim()
    };
  }).filter(function (s) { return s; });
}

/** Gli interventi fatti, dal piu' vecchio. */
/** Intervento importato dai file della cooperativa (non ha la paga nel Registro). */
function importato_(f) { return /^importato/.test(f.da || ''); }

function serviziFatti_() {
  return leggi(FOGLIO_SERVIZI_FATTI).map(function (r) {
    var id = String(r['ID'] || '').trim(), data = giorno_(r['Data']);
    if (!id || !data) return null;
    return {
      id: id, data: data, servizio: String(r['Servizio'] || '').trim(), lavoro: String(r['Lavoro'] || '').trim(),
      tipo: String(r['Tipo'] || '').trim(), operatore: String(r['Operatore'] || '').trim(),
      postazioni: String(r['Postazioni'] === undefined ? '' : r['Postazioni']).trim(), note: String(r['Note'] || '').trim(),
      paga: euro(r['Paga']), ricavo: euro(r['Ricavo']), costiAmm: euro(r['Costi amministrazione']),
      da: String(r['Registrato da'] || '').trim()
    };
  }).filter(function (x) { return x; }).sort(function (a, b) { return a.data - b.data; });
}

/* ---------------------------------------------------------------- scadenze */

/** La stagione di una data: estate aprile-settembre, inverno ottobre-marzo. */
function stagione_(d) {
  var y = d.getFullYear(), m = d.getMonth();
  if (m >= 3 && m <= 8) return { estate: true, da: new Date(y, 3, 1), a: new Date(y, 9, 1) };
  if (m >= 9) return { estate: false, da: new Date(y, 9, 1), a: new Date(y + 1, 3, 1) };
  return { estate: false, da: new Date(y - 1, 9, 1), a: new Date(y, 3, 1) };
}

/**
 * La prossima scadenza di un servizio, dati gli interventi fatti (date).
 *  - "Ogni N giorni": N giorni dopo l'ultimo; mai fatto: dalla data di Inizio, o subito.
 *  - per stagione: gli interventi della stagione sono distribuiti a distanze
 *    uguali; la prossima e' quella che manca nella stagione in corso, o la
 *    prima della stagione dopo. Quelli saltati nelle stagioni passate non si
 *    recuperano.
 */
function prossimaScadenza_(s, date, oggi) {
  var ultimo = date.length ? date[date.length - 1] : null;
  if (s.ogni > 0) {
    if (ultimo) return piuGiorni_(ultimo, s.ogni);
    return s.inizio || oggi;
  }
  if (!(s.estivi > 0) && !(s.invernali > 0)) return null;
  var st = stagione_(s.inizio && s.inizio > oggi ? s.inizio : oggi);
  for (var giro = 0; giro < 4; giro++) {
    var n = st.estate ? s.estivi : s.invernali;
    if (n > 0) {
      var fatti = date.filter(function (d) { return d >= st.da && d < st.a; }).length;
      if (fatti < n) {
        var lung = (st.a - st.da) / 86400000;
        var ideale = piuGiorni_(st.da, (fatti + 0.5) * lung / n);
        /* appena fatto: il prossimo non prima di meta' intervallo */
        if (ultimo && ultimo >= st.da) {
          var minimo = piuGiorni_(ultimo, lung / n / 2);
          if (ideale < minimo) ideale = minimo;
        }
        if (s.inizio && ideale < s.inizio) ideale = s.inizio;
        return ideale;
      }
    }
    st = stagione_(st.a);
  }
  return null;
}

/** Il servizio con ultimo intervento, prossimo e stato: "ritardo", "mese" (entro fine mese), "dopo". */
function statoServizio_(s, fatti, oggi) {
  var miei = fatti.filter(function (f) { return f.servizio === s.id; });
  var date = miei.map(function (f) { return f.data; });
  var prossimo = s.attivo ? prossimaScadenza_(s, date, oggi) : null;
  var fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0);
  var stato = !prossimo ? 'nessuno' : prossimo < oggi ? 'ritardo' : prossimo <= fineMese ? 'mese' : 'dopo';
  var ultimo = date.length ? date[date.length - 1] : null;
  return {
    id: s.id, lavoro: s.lavoro, tipo: s.tipo, operatore: s.operatore, postazioni: s.postazioni,
    ogni: s.ogni, estivi: s.estivi, invernali: s.invernali, prezzo: s.prezzo, prezzoPer: s.prezzoPer,
    paga: s.paga, costiAmm: s.costiAmm, fatturazione: s.fatturazione, attivo: s.attivo,
    inizio: isoGiorno_(s.inizio), note: s.note,
    ultimo: isoGiorno_(ultimo), prossimo: isoGiorno_(prossimo), stato: stato,
    ritardoGiorni: prossimo && prossimo < oggi ? Math.round((oggi - prossimo) / 86400000) : 0,
    fatti: miei.length
  };
}

/** Indirizzo e amministratore dalla scheda cliente (Commesse). */
function anagraficaLavori_() {
  var out = {};
  leggi('Commesse').forEach(function (c) {
    var n = String(c['Nome'] || '').trim();
    if (!n || out[n]) return;
    out[n] = {
      amministratore: String(c[COL_AMMINISTRATORE] || '').trim(),
      indirizzo: String(c[COL_INDIRIZZO] || '').trim(),
      fatturazione: String(c[COL_FATTURAZIONE] || '').trim(),
      note: String(c[COL_NOTE_CLIENTE] || '').trim()
    };
  });
  return out;
}

/* ---------------------------------------------------- la pagina dell'operatore */

/**
 * Per la pagina del dipendente: i suoi servizi da fare (in ritardo e del mese),
 * i prossimi e quelli fatti nel mese mostrato. null se non ha servizi.
 */
function serviziOperatore_(nome, mese) {
  var miei = serviziTutti_().filter(function (s) { return s.attivo && s.operatore === nome; });
  var fatti = serviziFatti_();
  var mieiFatti = fatti.filter(function (f) { return f.operatore === nome && etichettaMese(f.data) === mese; });
  if (!miei.length && !mieiFatti.length) return null;
  var oggi = giorno_(new Date()), anag = anagraficaLavori_(), aperti = mesiInterventi();
  var tutti = miei.map(function (s) {
    var x = statoServizio_(s, fatti, oggi);
    x.indirizzo = anag[s.lavoro] ? anag[s.lavoro].indirizzo : '';
    delete x.prezzo; delete x.prezzoPer; delete x.costiAmm; delete x.fatturazione;   /* non sono affari suoi */
    return x;
  }).sort(function (a, b) { return (a.prossimo || '9') < (b.prossimo || '9') ? -1 : 1; });
  return {
    mese: mese,
    oggi: isoGiorno_(oggi),
    daFare: tutti.filter(function (x) { return x.stato === 'ritardo' || x.stato === 'mese'; }),
    prossimi: tutti.filter(function (x) { return x.stato === 'dopo'; }).slice(0, 6),
    fatti: mieiFatti.slice().reverse().map(function (f) {
      return { id: f.id, data: isoGiorno_(f.data), lavoro: f.lavoro, tipo: f.tipo, postazioni: f.postazioni,
               note: f.note, paga: importato_(f) ? 0 : f.paga, importato: importato_(f),
               annullabile: !importato_(f) && aperti.indexOf(etichettaMese(f.data)) >= 0 };
    }),
    /* quelli importati dai file sono storia: la paga non passa da qui (nessuna riga nel Registro) */
    paga: euro(mieiFatti.reduce(function (t, f) { return t + (importato_(f) ? 0 : f.paga); }, 0))
  };
}

/** "Fatto": scrive l'intervento e la paga. daUfficio = dal link master (puo' anche le date vecchie). */
function registraServizio_(p, nome, daUfficio) {
  var s = serviziTutti_().filter(function (x) { return x.id === String(p.servizio || '').trim(); })[0];
  if (!s) throw new Error('Servizio non trovato: riapri la pagina.');
  if (!daUfficio && s.operatore !== nome) throw new Error('Questo servizio e\' di ' + s.operatore + '.');
  var data = giorno_(p.data) || giorno_(new Date());
  if (data > giorno_(new Date())) throw new Error('La data non puo\' essere nel futuro.');
  var mese = etichettaMese(data);
  var aperti = mesiInterventi();
  if (aperti.indexOf(mese) < 0 && !daUfficio) {
    throw new Error('Il mese di ' + mese + ' e\' chiuso. Per un intervento cosi\' vecchio avvisa l\'ufficio.');
  }
  var postazioni = String(p.postazioni === undefined || p.postazioni === null ? s.postazioni : p.postazioni).trim().slice(0, 20);
  var nota = String(p.note || '').trim().slice(0, 300);
  var paga = s.paga === null ? 0 : euro(s.paga);
  var ricavo = s.prezzoPer === 'intervento' && s.prezzo !== null ? euro(s.prezzo) : 0;
  var operatore = s.operatore || nome;
  var registraPaga = aperti.indexOf(mese) >= 0 && operatore && p.senzaPaga !== true;

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    assicuraServizi_();
    var id = 'SF-' + Utilities.getUuid().slice(0, 8);
    var sh = SS.getSheetByName(FOGLIO_SERVIZI_FATTI);
    var testa = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var riga = testa.map(function () { return ''; });
    var metti = function (col, v) { var i = testa.indexOf(col); if (i >= 0) riga[i] = v; };
    metti('ID', id); metti('Data', data); metti('Servizio', s.id); metti('Lavoro', s.lavoro); metti('Tipo', s.tipo);
    metti('Operatore', operatore); metti('Postazioni', postazioni); metti('Note', nota); metti('Paga', paga);
    metti('Ricavo', ricavo); metti('Costi amministrazione', euro(s.costiAmm)); metti('Registrato il', new Date());
    metti('Registrato da', daUfficio ? 'ufficio' : nome);
    var n = sh.getLastRow() + 1;
    sh.getRange(n, 1, 1, riga.length).setValues([riga]);
    sh.getRange(n, testa.indexOf('Data') + 1).setNumberFormat('dd/mm/yyyy');

    /* la paga nel Registro: arriva in busta come tutto il resto */
    if (registraPaga) {
      var reg = SS.getSheetByName('Registro');
      var r = reg.getLastRow() + 1;
      var voce = s.tipo + ' — ' + dataItaliana(data);
      var note = [postazioni ? postazioni + ' postazioni' : '', nota].filter(function (x) { return x; }).join(' — ');
      reg.getRange(r, 2).setNumberFormat('@');
      reg.getRange(r, 1, 1, 13).setValues([[new Date(), mese, operatore, s.lavoro, voce, 1, 'importo in €', paga, '',
        'No', s.paga === null ? 'Da prezzare' : 'Automatico', note, 'servizio:' + id]]);
      reg.getRange(r, 9).setFormula('=F' + r + '*H' + r).setNumberFormat('#,##0.00');
    }
    return { id: id, mese: mese };
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}

/** Annulla un intervento (e la sua paga). L'operatore solo i suoi, e solo nei mesi aperti. */
function annullaServizio_(id, nome, daUfficio) {
  id = String(id || '').trim();
  var f = serviziFatti_().filter(function (x) { return x.id === id; })[0];
  if (!f) throw new Error('Intervento non trovato: forse e\' gia\' stato tolto.');
  if (!daUfficio && f.operatore !== nome) throw new Error('Questo intervento non e\' tuo.');
  if (mesiInterventi().indexOf(etichettaMese(f.data)) < 0) {
    throw new Error('Il mese di ' + etichettaMese(f.data) + ' e\' chiuso: l\'intervento resta.');
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    togliRigheDove_(FOGLIO_SERVIZI_FATTI, function (r, testa) { return String(r[testa.indexOf('ID')]).trim() === id; });
    togliRigheDove_('Registro', function (r) { return String(r[12]).trim() === 'servizio:' + id; });
    return { tolto: id };
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}

/** Cancella dal basso le righe di un foglio che soddisfano la condizione. */
function togliRigheDove_(foglio, cond) {
  var sh = SS.getSheetByName(foglio);
  if (!sh || sh.getLastRow() < 2) return 0;
  var dati = sh.getDataRange().getValues(), testa = dati[0].map(function (x) { return String(x).trim(); }), n = 0;
  for (var i = dati.length - 1; i >= 1; i--) {
    if (cond(dati[i], testa)) { sh.deleteRow(i + 1); n++; }
  }
  return n;
}

/* dall'app: il codice delle ore (o) dice chi e' */
function operatoreDaCodice_(codice) {
  var chi = trovaDipendente(codice);
  if (!chi) throw new Error('Non riesco a riconoscerti. Riapri il tuo link personale.');
  return String(chi.dip['Nome']).trim();
}

function serviziFatto_(p) {
  var nome = operatoreDaCodice_(p.o);
  var r = registraServizio_(p, nome, false);
  return serviziOperatore_(nome, p.mese ? normalizzaMese(p.mese) : r.mese);
}

function serviziAnnulla_(p) {
  var nome = operatoreDaCodice_(p.o);
  annullaServizio_(p.id, nome, false);
  return serviziOperatore_(nome, normalizzaMese(p.mese) || mesiInterventi()[0]);
}

/* ------------------------------------------------------------ il master */

/** Ricavo di un servizio in un mese: a intervento, o la parte del mese del prezzo periodico. */
function ricavoServizioMese_(s, nFatti) {
  if (s.prezzo === null) return 0;
  if (s.prezzoPer === 'intervento') return euro(s.prezzo * nFatti);
  return euro(s.prezzo / MESI_PREZZO[s.prezzoPer]);
}

/**
 * Gli incassi dei servizi di un mese, per lavoro: { "Bukies": [{ servizio, tipo, n, importo, descrizione }] }.
 * L'importo e' gia' al netto dei costi di amministrazione. Quelli "con il canone" non contano:
 * sono gia' nel canone del lavoro.
 */
function incassiServiziMese_(mese, servizi, fatti) {
  var out = {}, p = daEtichettaMese(mese);
  if (!p) return out;
  var inizioMese = new Date(p.anno, p.mese, 1), fineMese = new Date(p.anno, p.mese + 1, 1);
  servizi.forEach(function (s) {
    if (semplifica(s.fatturazione) === 'con il canone') return;
    var nel = fatti.filter(function (f) { return f.servizio === s.id && f.data >= inizioMese && f.data < fineMese; });
    if (s.prezzoPer !== 'intervento') {
      /* periodico: conta dai mesi in cui il servizio c'e' (attivo, e dopo l'inizio o il primo intervento) */
      var primo = s.inizio || (fatti.filter(function (f) { return f.servizio === s.id; })[0] || {}).data;
      if (!s.attivo || !primo || primo >= fineMese) return;
    } else if (!nel.length) return;
    var lordo = ricavoServizioMese_(s, nel.length);
    var amm = euro(s.costiAmm * nel.length);
    var importo = euro(lordo - amm);
    if (!lordo && !amm) return;
    (out[s.lavoro] = out[s.lavoro] || []).push({
      id: 'servizio:' + s.id + ':' + mese, servizio: s.id, tipo: s.tipo, n: nel.length, importo: importo,
      descrizione: s.tipo + (s.prezzoPer === 'intervento' ? ' (' + plurale_(nel.length, 'intervento', 'interventi') + ')' :
                   ', quota del mese') + (amm ? ', meno ' + numeroItaliano_(amm) + ' € di amministrazione' : ''),
      daServizio: true
    });
  });
  return out;
}

function plurale_(n, uno, tanti) { return n + ' ' + (n === 1 ? uno : tanti); }

/** La scheda Calendario del master. */
function caricaCalendario(chiave) {
  controllaTitolare(chiave);
  assicuraServizi_();
  var oggi = giorno_(new Date()), anno = oggi.getFullYear();
  var servizi = serviziTutti_(), fatti = serviziFatti_(), anag = anagraficaLavori_();
  var inizioAnno = new Date(anno, 0, 1);
  var lista = servizi.map(function (s) {
    var x = statoServizio_(s, fatti, oggi);
    x.indirizzo = anag[s.lavoro] ? anag[s.lavoro].indirizzo : '';
    /* il conto dell'anno: ricavo, paga, amministrazione, margine */
    var fa = fatti.filter(function (f) { return f.servizio === s.id && f.data >= inizioAnno; });
    var ricavo = 0;
    if (s.prezzo !== null) {
      if (s.prezzoPer === 'intervento') ricavo = s.prezzo * fa.length;
      else {
        var da = s.inizio && s.inizio > inizioAnno ? s.inizio : inizioAnno;
        var mesi = Math.max(0, (oggi.getFullYear() - da.getFullYear()) * 12 + oggi.getMonth() - da.getMonth() + 1);
        if (!s.inizio && !fatti.some(function (f) { return f.servizio === s.id; })) mesi = 0;
        ricavo = s.prezzo / MESI_PREZZO[s.prezzoPer] * mesi;
      }
    }
    var paga = fa.reduce(function (t, f) { return t + f.paga; }, 0);
    var amm = fa.reduce(function (t, f) { return t + f.costiAmm; }, 0);
    x.anno = { interventi: fa.length, ricavo: euro(ricavo), paga: euro(paga), amministrazione: euro(amm), margine: euro(ricavo - paga - amm) };
    return x;
  }).sort(function (a, b) {
    if (a.attivo !== b.attivo) return a.attivo ? -1 : 1;
    return (a.prossimo || '9') < (b.prossimo || '9') ? -1 : (a.prossimo || '9') > (b.prossimo || '9') ? 1 : (a.lavoro < b.lavoro ? -1 : 1);
  });
  var aperti = mesiInterventi(), limite = new Date(anno - 1, oggi.getMonth(), 1);
  return {
    oggi: isoGiorno_(oggi),
    servizi: lista,
    fatti: fatti.filter(function (f) { return f.data >= limite; }).reverse().map(function (f) {
      return { id: f.id, data: isoGiorno_(f.data), servizio: f.servizio, lavoro: f.lavoro, tipo: f.tipo, operatore: f.operatore,
               postazioni: f.postazioni, note: f.note, paga: f.paga, ricavo: f.ricavo, da: f.da,
               annullabile: aperti.indexOf(etichettaMese(f.data)) >= 0 };
    }),
    operatori: dipendentiAttivi(),
    lavori: elencoCommesse(true),
    tipi: TIPI_SERVIZIO.slice(), prezzoPer: PREZZO_PER.slice(), fatturazioni: FATTURAZIONI.slice()
  };
}

/** Nuovo servizio o modifica (dal master). */
function scriviServizio(chiave, d) {
  controllaTitolare(chiave);
  d = d || {};
  var lavoro = String(d.lavoro || '').trim(), tipo = String(d.tipo || '').trim();
  if (!lavoro) throw new Error('Scegli il cliente (il lavoro).');
  if (elencoCommesse().indexOf(lavoro) < 0 && !sediDeiGruppi_(gruppiLavori_())[lavoro]) {
    throw new Error(lavoro + ' non e\' in Commesse: aggiungilo prima li\'.');
  }
  if (!tipo) throw new Error('Scegli il tipo di servizio.');
  var num = function (v, nome) {
    var x = numeroOVuoto_(v);
    if (String(v === null || v === undefined ? '' : v).trim() !== '' && x === null) throw new Error(nome + ': scrivi un numero.');
    if (x !== null && x < 0) throw new Error(nome + ': non puo\' essere negativo.');
    return x === null ? '' : x;
  };
  var ogni = num(d.ogni, 'Ogni quanti giorni'), estivi = num(d.estivi, 'Interventi estivi'), invernali = num(d.invernali, 'Interventi invernali');
  if (!(Number(ogni) > 0) && !(Number(estivi) > 0) && !(Number(invernali) > 0)) {
    throw new Error('Scrivi ogni quanti giorni, oppure quanti interventi d\'estate e d\'inverno.');
  }
  var per = semplifica(d.prezzoPer) || 'intervento';
  if (MESI_PREZZO[per] === undefined) per = 'intervento';
  var valori = {
    'Lavoro': lavoro, 'Tipo': tipo, 'Operatore': String(d.operatore || '').trim(),
    'Postazioni': String(d.postazioni === undefined || d.postazioni === null ? '' : d.postazioni).trim(),
    'Ogni (giorni)': ogni, 'Interventi estivi': estivi, 'Interventi invernali': invernali,
    'Prezzo': num(d.prezzo, 'Prezzo'), 'Prezzo per': per, 'Paga operatore': num(d.paga, 'Paga operatore'),
    'Costi amministrazione': num(d.costiAmm, 'Costi di amministrazione'),
    'Fatturazione': FATTURAZIONI.indexOf(String(d.fatturazione || '').trim()) >= 0 ? String(d.fatturazione).trim() : 'A intervento',
    'Attivo': d.attivo === false ? 'NO' : 'SI',
    'Inizio': giorno_(d.inizio) || '', 'Note': String(d.note || '').trim().slice(0, 300)
  };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    assicuraServizi_();
    var sh = SS.getSheetByName(FOGLIO_SERVIZI);
    var dati = sh.getDataRange().getValues(), testa = dati[0].map(function (x) { return String(x).trim(); });
    var id = String(d.id || '').trim(), riga = 0;
    if (id) {
      for (var i = 1; i < dati.length; i++) if (String(dati[i][testa.indexOf('ID')]).trim() === id) { riga = i + 1; break; }
      if (!riga) throw new Error('Servizio non trovato.');
    } else {
      id = 'S-' + Utilities.getUuid().slice(0, 6);
      riga = sh.getLastRow() + 1;
    }
    valori['ID'] = id;
    var vecchia = riga <= dati.length ? dati[riga - 1] : testa.map(function () { return ''; });
    var nuova = testa.map(function (c, j) { return valori.hasOwnProperty(c) ? valori[c] : vecchia[j]; });
    sh.getRange(riga, 1, 1, nuova.length).setValues([nuova]);
    if (testa.indexOf('Inizio') >= 0) sh.getRange(riga, testa.indexOf('Inizio') + 1).setNumberFormat('dd/mm/yyyy');
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return caricaCalendario(chiave);
}

function masterServizioFatto_(p) {
  controllaTitolare(p.k);
  registraServizio_(p, '', true);
  return caricaCalendario(p.k);
}

function masterServizioAnnulla_(p) {
  controllaTitolare(p.k);
  annullaServizio_(p.id, '', true);
  return caricaCalendario(p.k);
}
