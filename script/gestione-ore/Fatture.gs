/* ============================================================================
   CLIENTI, FATTURE E INCASSI

   Scheda cliente: nuove colonne di Commesse (Amministratore, Indirizzo,
   Fatturazione, Note cliente). Si scrivono dal master (Lavori > apri il
   lavoro) o a mano nel foglio.

   Il foglio Fatture diventa il registro delle fatture. Ogni riga e' un
   lavoro in un mese (come la spunta "fatturato" di prima), con in piu':
     Servizio    vuoto = pulizia e canone; altrimenti il tipo di servizio
                 (Derattizzazione, Giardino...) fatturato a parte
     Numero      il numero della fattura (una fattura di due mesi = due righe
                 con lo stesso numero)
     Importo     la parte di quel mese, IVA esclusa
     Documento   Fattura, Proforma o Ricevuta
     Emessa il, Pagata (SI/NO), Pagata il, Note
   Una fattura emessa e non pagata e' "da incassare": la scheda Fatture del
   master le mostra per amministratore o per cliente, con i giorni passati.
   ============================================================================ */

var COL_AMMINISTRATORE = 'Amministratore';
var COL_INDIRIZZO = 'Indirizzo';
var COL_FATTURAZIONE = 'Fatturazione';
var COL_NOTE_CLIENTE = 'Note cliente';
var COLONNE_CLIENTE = [COL_AMMINISTRATORE, COL_INDIRIZZO, COL_FATTURAZIONE, COL_NOTE_CLIENTE];
var FATTURAZIONI_CLIENTE = ['Mensile', 'Bimestrale', 'Trimestrale', 'Semestrale', 'Annuale', 'A intervento', 'Ricevuta', 'Non fatturare'];

var TESTA_FATTURE_IN_PIU = ['Servizio', 'Numero', 'Importo', 'Documento', 'Emessa il', 'Pagata', 'Pagata il', 'Note'];
var DOCUMENTI = ['Fattura', 'Proforma', 'Ricevuta'];
var MESI_DA_FATTURARE = 12;

function assicuraFatture_() {
  var sh = SS.getSheetByName('Fatture');
  if (!sh) { assicuraFogli(); sh = SS.getSheetByName('Fatture'); }
  colonneDipendenti(sh, TESTA_FATTURE_IN_PIU);
  var shC = SS.getSheetByName('Commesse');
  if (shC && shC.getLastColumn() > 0) colonneDipendenti(shC, COLONNE_CLIENTE);
  dimenticaLetture_();
  return sh;
}

/* ------------------------------------------------------------- lettura */

function righeFatture_() {
  var dati = valoriFoglio_('Fatture');
  if (!dati || dati.length < 2) return [];
  var t = dati[0].map(function (x) { return String(x).trim(); });
  var c = function (n) { return t.indexOf(n); };
  var v = function (r, n) { var i = c(n); return i < 0 ? '' : r[i]; };
  var out = [];
  for (var i = 1; i < dati.length; i++) {
    var r = dati[i], mese = normalizzaMese(r[0]), luogo = String(r[1] || '').trim();
    if (!mese || !numeroMese(mese) || !luogo) continue;
    var agg = r[3] instanceof Date ? r[3] : null;
    var em = v(r, 'Emessa il');
    out.push({
      riga: i + 1, mese: mese, luogo: luogo,
      fatturato: String(r[2]).toUpperCase().trim() === 'SI',
      aggiornato: agg,
      servizio: String(v(r, 'Servizio') || '').trim(),
      numero: String(v(r, 'Numero') === undefined ? '' : v(r, 'Numero')).trim(),
      importo: numeroOVuoto_(v(r, 'Importo')),
      documento: String(v(r, 'Documento') || '').trim() || 'Fattura',
      emessaIl: em instanceof Date ? giorno_(em) : (giorno_(em) || (agg ? giorno_(agg) : null)),
      pagata: String(v(r, 'Pagata') || '').toUpperCase().trim() === 'SI',
      pagataIl: giorno_(v(r, 'Pagata il')),
      note: String(v(r, 'Note') || '').trim()
    });
  }
  return out;
}

/** La scheda cliente di un lavoro (o di un gruppo: la sua, o quella della prima sede che ce l'ha). */
function schedaCliente_(nome, anag, sediDi) {
  if (anag[nome] && (anag[nome].amministratore || anag[nome].indirizzo || anag[nome].fatturazione)) return anag[nome];
  var s = (sediDi[nome] || []).map(function (x) { return anag[x]; })
    .filter(function (a) { return a && (a.amministratore || a.indirizzo || a.fatturazione); })[0];
  return s || anag[nome] || { amministratore: '', indirizzo: '', fatturazione: '', note: '' };
}

/** Le fatture senza importo (o con solo una parte): importo stimato dal canone del mese o dal servizio (f.importoStimato). */
function stimaImporti_(emesse, gruppi, sediDi, servizi, fatti) {
  var principale = function (n) { return gruppi[n] || n; };
  var stime = {};
  var stima = function (g, servizio, m) {
    var k = g + '|' + servizio + '|' + m;
    if (stime[k] !== undefined) return stime[k];
    var v = 0;
    if (!servizio) {
      var conti = contiDelMese_(m), c = canoneGruppo_(conti.canoni, g, sediDi);
      v = (c.totale || 0) + extraGruppo_(conti.extra, g, sediDi).reduce(function (t, x) { return t + x.importo; }, 0);
    } else {
      var inc = incassiServiziMese_(m, servizi.filter(function (s) { return principale(s.lavoro) === g && s.tipo === servizio; }), fatti);
      Object.keys(inc).forEach(function (l) { inc[l].forEach(function (x) { v += x.importo; }); });
    }
    return (stime[k] = euro(v));
  };
  emesse.forEach(function (f) {
    if (f.importo === null || f.importoParziale) {
      f.importoStimato = euro(f.mesi.reduce(function (t, m) { return t + stima(f.luogo, f.servizio, m); }, 0));
    }
  });
  return emesse;
}

/** L'importo di una fattura: quello scritto, o la stima se manca. */
function importoFattura_(f) { return f.importo !== null && !f.importoParziale ? f.importo : (f.importoStimato || 0); }

/**
 * Le fatture emesse, una per numero (o, senza numero, per spunta: i mesi
 * spuntati insieme vanno insieme). Le sedi vanno nel loro lavoro principale.
 */
function fattureEmesse_(righe, gruppi, oggi) {
  var per = {}, ordine = [];
  righe.forEach(function (r) {
    if (!r.fatturato) return;
    var g = gruppi[r.luogo] || r.luogo;
    var k = g + '|' + r.servizio + '|' + (r.numero ? 'n:' + semplifica(r.numero)
            : 't:' + (r.aggiornato ? Math.floor(r.aggiornato.getTime() / 60000) : r.riga));
    if (!per[k]) { per[k] = { chiave: k, luogo: g, servizio: r.servizio, numero: r.numero, documento: r.documento, righe: [] }; ordine.push(k); }
    per[k].righe.push(r);
  });
  return ordine.map(function (k) {
    var f = per[k], rr = f.righe;
    rr.sort(function (a, b) { return numeroMese(a.mese) - numeroMese(b.mese); });
    var em = rr.map(function (r) { return r.emessaIl; }).filter(function (d) { return d; }).sort(function (a, b) { return a - b; })[0] || null;
    var pagata = rr.every(function (r) { return r.pagata; });
    var pi = rr.map(function (r) { return r.pagataIl; }).filter(function (d) { return d; }).sort(function (a, b) { return b - a; })[0] || null;
    var conImporto = rr.filter(function (r) { return r.importo !== null; });
    return {
      chiave: k, luogo: f.luogo, servizio: f.servizio, numero: f.numero, documento: f.documento,
      mesi: rr.map(function (r) { return r.mese; }).filter(function (m, i, a) { return a.indexOf(m) === i; }),
      righe: rr.map(function (r) { return { mese: r.mese, luogo: r.luogo, servizio: r.servizio }; }),
      importo: conImporto.length ? euro(conImporto.reduce(function (t, r) { return t + r.importo; }, 0)) : null,
      importoParziale: conImporto.length > 0 && conImporto.length < rr.length,
      emessaIl: isoGiorno_(em), giorni: em ? Math.max(0, Math.round((oggi - em) / 86400000)) : null,
      pagata: pagata, pagataIl: isoGiorno_(pi),
      note: rr.map(function (r) { return r.note; }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).join('; ')
    };
  });
}

/**
 * Cosa c'e' da fatturare nei mesi dati (scheda Fatture del master e foglio Tabella fatture).
 * Pulizia e canone: solo i mesi finiti, con un canone, un extra o qualcuno che ci ha lavorato.
 * Servizi fatturati a parte: anche il mese in corso, appena c'e' l'intervento (se si fatturano a intervento).
 * x: { gruppi, sediDi, cliente(g), categoria(g), servizi, fatti }
 * Torna { per: { "luogo|servizio": { luogo, servizio, amministratore, fatturazione, categoria, mesi: [{mese, importo, stimato}] } }, ordine }
 */
function daFatturareMesi_(mesi, righe, x) {
  var gruppi = x.gruppi, sediDi = x.sediDi, cliente = x.cliente, categoria = x.categoria;
  var servizi = x.servizi, fatti = x.fatti;
  var corrente = meseCorrente();
  /* fatturato per mese: pulizia (servizio vuoto) e servizi, per lavoro */
  var fatt = {};
  righe.forEach(function (r) {
    if (!r.fatturato) return;
    var k = r.mese + '|' + r.servizio;
    (fatt[k] = fatt[k] || {})[r.luogo] = r.emessaIl ? dataItaliana(r.emessaIl) : 'SI';
  });

  /* costi dei lavori mese per mese (le paghe dei servizi a parte) */
  var inMesi = {};
  mesi.forEach(function (m) { inMesi[m] = true; });
  var costi = {};
  leggi('Registro').forEach(function (r) {
    var m = normalizzaMese(r['Mese']);
    if (!inMesi[m] || rigaServizio_(r)) return;
    costoArretrato_(costi, m, r, gruppi);
  });

  var daFare = {}, ordineDaFare = [];
  var principale = function (n) { return gruppi[n] || n; };
  var aggiungi = function (g, servizio, m, importo, stimato) {
    var k = g + '|' + servizio;
    if (!daFare[k]) {
      var a = cliente(g);
      daFare[k] = { luogo: g, servizio: servizio, amministratore: a.amministratore, fatturazione: a.fatturazione,
                    categoria: categoria(g), mesi: [] };
      ordineDaFare.push(k);
    }
    daFare[k].mesi.push({ mese: m, importo: euro(importo), stimato: !!stimato });
  };
  var attive = {};
  elencoCommesse(true).forEach(function (n) { attive[n] = true; attive[principale(n)] = true; });

  mesi.forEach(function (m) {
    var conti = contiDelMese_(m);
    var passato = numeroMese(m) < numeroMese(corrente);
    /* pulizia e canone: solo i mesi finiti */
    if (passato) {
      var nomi = {};
      Object.keys(conti.canoni).concat(Object.keys(conti.extra)).forEach(function (n) { nomi[principale(n)] = true; });
      Object.keys(costi).forEach(function (g) { if (costi[g][m]) nomi[g] = true; });
      Object.keys(nomi).forEach(function (g) {
        if (!attive[g] || categoria(g) === SERVIZIO || g === '(voci generali)' || g === 'Spese generali') return;
        if (semplifica(cliente(g).fatturazione) === 'non fatturare') return;
        var c = canoneGruppo_(conti.canoni, g, sediDi), ex = extraGruppo_(conti.extra, g, sediDi);
        var importo = (c.totale || 0) + ex.reduce(function (t, x) { return t + x.importo; }, 0);
        var cm = costi[g] && costi[g][m];
        if (!(importo > 0) && !cm) return;
        var att = Object.keys(cm ? cm.sedi : {}).concat(c.sedi.map(function (x) { return x.luogo; }))
                    .concat(ex.map(function (x) { return x.luogo || g; }));
        if (fatturatoIl_(fatt[m + '|'], g, att)) return;
        aggiungi(g, '', m, importo, c.totale === null);
      });
    }
    /* servizi fatturati a parte: anche il mese in corso, appena c'e' l'intervento */
    var inc = incassiServiziMese_(m, servizi, fatti);
    Object.keys(inc).forEach(function (lav) {
      inc[lav].forEach(function (x) {
        var s = servizi.filter(function (y) { return y.id === x.servizio; })[0];
        if (!s || (s.prezzoPer !== 'intervento' && !passato)) return;
        var g = principale(lav), f = fatt[m + '|' + x.tipo] || {};
        if (f[g] || f[lav]) return;
        aggiungi(g, x.tipo, m, x.importo + euro(s.costiAmm * x.n), false);   /* in fattura va il lordo */
      });
    });
  });

  return { per: daFare, ordine: ordineDaFare };
}

/* ------------------------------------------------------ la scheda Fatture */

function caricaFatture(chiave) {
  controllaTitolare(chiave);
  assicuraFatture_();
  assicuraServizi_();
  var oggi = giorno_(new Date());
  var gruppi = gruppiLavori_(), sediDi = sediDeiGruppi_(gruppi), categorie = categorieLavori_();
  var anag = anagraficaLavori_();
  var principale = function (n) { return gruppi[n] || n; };
  var cliente = function (g) { return schedaCliente_(g, anag, sediDi); };
  var categoria = function (g) { return categoriaGruppo_(g, categorie, sediDi); };
  var righe = righeFatture_();
  var servizi = serviziTutti_(), fatti = serviziFatti_();

  /* i mesi in cui cercare quelle da fare: dal primo mese col registro usato, al massimo 12 */
  var corrente = meseCorrente(), pc = daEtichettaMese(corrente);
  var primo = 0;
  righe.forEach(function (r) { var n = numeroMese(r.mese); if (n && (!primo || n < primo)) primo = n; });
  var mesi = [];
  for (var i = MESI_DA_FATTURARE - 1; i >= 0; i--) {
    var m = etichettaMese(new Date(pc.anno, pc.mese - i, 1));
    if (primo ? numeroMese(m) >= primo : i <= 2) mesi.push(m);
  }

  var df = daFatturareMesi_(mesi, righe, { gruppi: gruppi, sediDi: sediDi, cliente: cliente, categoria: categoria,
                                           servizi: servizi, fatti: fatti });
  var daFare = df.per, ordineDaFare = df.ordine;

  /* importi mancanti delle fatture emesse: stimati dal canone o dal servizio */
  var emesse = stimaImporti_(fattureEmesse_(righe, gruppi, oggi), gruppi, sediDi, servizi, fatti);
  emesse.forEach(function (f) {
    var a = cliente(f.luogo);
    f.amministratore = a.amministratore;
    f.categoria = categoria(f.luogo);
  });

  var aperte = emesse.filter(function (f) { return !f.pagata; })
    .sort(function (a, b) { return (b.giorni || 0) - (a.giorni || 0); });
  var limite = piuGiorni_(oggi, -120);
  var pagate = emesse.filter(function (f) { return f.pagata && (!f.pagataIl || giorno_(f.pagataIl) >= limite); })
    .sort(function (a, b) { return (b.pagataIl || '') < (a.pagataIl || '') ? -1 : 1; }).slice(0, 80);

  return {
    oggi: isoGiorno_(oggi),
    aperte: aperte,
    pagate: pagate,
    daFatturare: ordineDaFare.map(function (k) {
      var x = daFare[k];
      x.totale = euro(x.mesi.reduce(function (t, m) { return t + m.importo; }, 0));
      return x;
    }).sort(function (a, b) { return a.luogo.toUpperCase() < b.luogo.toUpperCase() ? -1 : 1; }),
    totali: {
      daIncassare: euro(aperte.reduce(function (t, f) { return t + importoFattura_(f); }, 0)),
      aperte: aperte.length,
      piuVecchia: aperte.length ? aperte[0].giorni : null,
      daFatturare: ordineDaFare.length
    },
    documenti: DOCUMENTI.slice(),
    fatturazioni: FATTURAZIONI_CLIENTE.slice()
  };
}

/* --------------------------------------------------------- scrittura */

/**
 * p.op:
 *  emetti   luogo, servizio, mesi [{mese, importo}], numero, documento, data, note, pagata
 *  paga     righe [{mese, luogo, servizio}], data     (riapri: le rimette da incassare)
 *  modifica righe, numero, documento, note, data, importi {mese: importo}
 *  togli    righe: tornano "da fatturare"
 */
function scriviFattura(chiave, p) {
  controllaTitolare(chiave);
  scriviFattura_(p);
  /* dalla tabella del master (con l'anno): torna la tabella; altrimenti l'elenco di prima */
  return p.anno ? caricaTabellaFatture(chiave, p.anno) : caricaFatture(chiave);
}

/** La scrittura vera (dal master o dal foglio Tabella fatture). */
function scriviFattura_(p) {
  var op = String(p.op || '');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = assicuraFatture_();
    var dati = sh.getDataRange().getValues();
    var t = dati[0].map(function (x) { return String(x).trim(); });
    var col = function (n) { return t.indexOf(n) + 1; };
    var trova = function (mese, luogo, servizio) {
      for (var i = 1; i < dati.length; i++) {
        if (normalizzaMese(dati[i][0]) === mese && String(dati[i][1]).trim() === luogo &&
            String(dati[i][col('Servizio') - 1] || '').trim() === servizio) return i + 1;
      }
      return 0;
    };
    var metti = function (riga, campi) {
      Object.keys(campi).forEach(function (n) {
        var c = col(n);
        if (c > 0) sh.getRange(riga, c).setValue(campi[n]);
      });
    };
    var adesso = new Date(), data = giorno_(p.data) || giorno_(adesso);
    var numero = String(p.numero === undefined || p.numero === null ? '' : p.numero).trim().slice(0, 30);
    var documento = DOCUMENTI.indexOf(String(p.documento || '').trim()) >= 0 ? String(p.documento).trim() : 'Fattura';
    var note = String(p.note || '').trim().slice(0, 200);

    if (op === 'emetti') {
      var luogo = String(p.luogo || '').trim(), servizio = String(p.servizio || '').trim();
      var mesi = (Array.isArray(p.mesi) ? p.mesi : []).filter(function (x) { return x && numeroMese(normalizzaMese(x.mese)); });
      if (!luogo || !mesi.length) throw new Error('Scegli il cliente e almeno un mese.');
      mesi.forEach(function (x) {
        var mese = normalizzaMese(x.mese), imp = numeroOVuoto_(x.importo);
        if (imp !== null && imp < 0) throw new Error('L\'importo non puo\' essere negativo.');
        var riga = trova(mese, luogo, servizio);
        if (!riga) {
          riga = sh.getLastRow() + 1;
          sh.getRange(riga, 1).setNumberFormat('@');
          sh.getRange(riga, 1, 1, 2).setValues([[mese, luogo]]);
          dati.push(t.map(function () { return ''; }));
          dati[dati.length - 1][0] = mese; dati[dati.length - 1][1] = luogo;
        }
        metti(riga, { 'Fatturato': 'SI', 'Aggiornato il': adesso, 'Servizio': servizio, 'Numero': numero,
                      'Importo': imp === null ? '' : euro(imp), 'Documento': documento, 'Emessa il': data,
                      'Pagata': p.pagata ? 'SI' : 'NO', 'Pagata il': p.pagata ? data : '', 'Note': note });
        if (col('Servizio') > 0) dati[riga - 1][col('Servizio') - 1] = servizio;
      });
    } else if (op === 'paga' || op === 'riapri' || op === 'modifica' || op === 'togli') {
      var rr = Array.isArray(p.righe) ? p.righe : [];
      if (!rr.length) throw new Error('Fattura non indicata.');
      rr.forEach(function (x) {
        var riga = trova(normalizzaMese(x.mese), String(x.luogo || '').trim(), String(x.servizio || '').trim());
        if (!riga) return;
        if (op === 'paga') metti(riga, { 'Pagata': 'SI', 'Pagata il': data });
        else if (op === 'riapri') metti(riga, { 'Pagata': 'NO', 'Pagata il': '' });
        else if (op === 'togli') metti(riga, { 'Fatturato': 'NO', 'Aggiornato il': adesso, 'Numero': '', 'Importo': '',
                                              'Documento': '', 'Emessa il': '', 'Pagata': '', 'Pagata il': '' });
        else {
          var campi = { 'Numero': numero, 'Documento': documento, 'Note': note, 'Aggiornato il': adesso };
          if (p.data) campi['Emessa il'] = data;
          var imp = p.importi ? numeroOVuoto_(p.importi[normalizzaMese(x.mese)]) : null;
          if (p.importi && p.importi.hasOwnProperty(normalizzaMese(x.mese))) campi['Importo'] = imp === null ? '' : euro(imp);
          metti(riga, campi);
        }
      });
    } else throw new Error('Operazione sconosciuta.');
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}

/* ------------------------------------------------------ la scheda cliente */

/** Scrive amministratore, indirizzo, fatturazione e note di un lavoro in Commesse. */
function scriviCliente(chiave, p) {
  controllaTitolare(chiave);
  var lavoro = String(p.lavoro || '').trim();
  if (!lavoro) throw new Error('Manca il lavoro.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    assicuraFatture_();
    var gruppi = gruppiLavori_(), sedi = sediDeiGruppi_(gruppi)[lavoro] || [];
    var elenco = elencoCommesse();
    /* un gruppo che non e' una commessa (es. "Banca Montepruno"): si scrive sulla prima sede */
    var dove = elenco.indexOf(lavoro) >= 0 ? lavoro : sedi[0];
    if (!dove) throw new Error('Il lavoro ' + lavoro + ' non e\' in Commesse.');
    var campi = [['amministratore', COL_AMMINISTRATORE, 80], ['indirizzo', COL_INDIRIZZO, 150],
                 ['fatturazione', COL_FATTURAZIONE, 30], ['note', COL_NOTE_CLIENTE, 400]];
    campi.forEach(function (c) {
      if (p[c[0]] === undefined) return;
      var x = {}; x.lavoro = dove; x[c[0]] = String(p[c[0]] || '').trim().slice(0, c[2]);
      scriviInCommesse_([x], c[1], c[0]);
    });
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return masterMese_(chiave, normalizzaMese(p.mese) || mesiDisponibili()[0]);
}
