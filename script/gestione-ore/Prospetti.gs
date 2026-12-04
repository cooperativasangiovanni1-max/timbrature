/* ============================================================================
   TABELLA FATTURE e MARGINI E UTILE: due fogli da guardare (e da scaricare
   in Excel con File > Scarica > Microsoft Excel).

   Si riscrivono da soli quando apri il file, e dal menu
   Gestione ore > Aggiorna tabella fatture e margini. Non scriverci appunti:
   al prossimo aggiornamento si perderebbero.

   TABELLA FATTURE: come il vecchio file Excel. Un cliente per riga (sotto il
   suo amministratore), un mese per colonna:
     verde      pagata              (nella casella il numero della fattura)
     arancione  emessa, da incassare
     rosso      da fare: mese finito, c'era da fatturare e non e' fatturato
     grigio     niente da fatturare
   Passando col mouse su una casella si vede il dettaglio (importo, date).
   Dal foglio si puo':
     - scrivere il numero in una casella vuota o rossa: la fattura e' emessa
       (PF 7 = proforma, RIC = ricevuta, V = fattura senza numero, si vede ✓)
     - scrivere P in una casella arancione: la fattura e' pagata
     - selezionare piu' caselle e usare il menu "Fatture: segna pagate"
   I dati restano nel foglio Fatture, lo stesso che usa il master.

   MARGINI E UTILE: in alto il conto di ogni mese (ricavi, personale, altri
   costi, utile), sotto il margine di ogni lavoro mese per mese. Sono gli
   stessi numeri del master (scheda Lavori, conto del mese).
   ============================================================================ */

var FOGLIO_TABELLA_FATTURE = 'Tabella fatture';
var FOGLIO_MARGINI = 'Margini e utile';

/* Tabella fatture: A cliente, B come si fattura, C canone, D..O i mesi, P..R i totali, S la chiave (nascosta) */
var TF_TESTA = 4, TF_PRIMA = 5, TF_MESE1 = 4, TF_FATTURATO = 16, TF_INCASSATO = 17, TF_DAINCASSARE = 18, TF_CHIAVE = 19;
var TF_COLONNE = 19;
/* Margini: A voce o lavoro, B categoria, C..N i mesi, O ricavi (o totale), P costi, Q margine, R margine % */
var MG_MESE1 = 3, MG_RICAVI = 15, MG_COSTI = 16, MG_MARGINE = 17, MG_PERCENTO = 18, MG_COLONNE = 18;

var COLORE_FATTURA = { pagata: '#b6d7a8', aperta: '#f9cb9c', dafare: '#f4cccc', niente: '#efefef', vuota: '#ffffff' };
var COLORE_TESTA = '#d9d9d9', COLORE_GRUPPO = '#eeeeea', COLORE_TOTALE = '#e3e3dc';
var FORMATO_EURO = '#,##0.00 €';

/* ------------------------------------------------------------- comandi */

/** Menu: riscrive i due fogli (li crea se mancano) e apre la Tabella fatture. */
function aggiornaProspetti() {
  var t = aggiornaProspetti_(true);
  var sh = SS.getSheetByName(FOGLIO_TABELLA_FATTURE);
  if (sh) SS.setActiveSheet(sh);
  SS.toast('Tabella fatture e Margini e utile aggiornati (' + t + ').', 'Fatto', 5);
}

/** Riscrive i due fogli. crea: anche se non ci sono ancora. Torna "anno 2026" o simile. */
function aggiornaProspetti_(crea) {
  var anni = [], memo = MEMO_;
  MEMO_ = {};                                    /* i fogli si leggono una volta sola per tutti e due */
  try {
    [[FOGLIO_TABELLA_FATTURE, disegnaTabellaFatture_], [FOGLIO_MARGINI, disegnaMargini_]].forEach(function (x) {
      var sh = SS.getSheetByName(x[0]);
      if (!sh && !crea) return;
      var anno = annoDelFoglio_(sh);
      x[1](anno);
      if (anni.indexOf(anno) < 0) anni.push(anno);
    });
  } finally {
    MEMO_ = memo;
  }
  return 'anno ' + anni.join(' e ');
}

/** All'apertura del file: i due fogli si rifanno (e si creano la prima volta). Non blocca mai l'apertura. */
function aggiornaProspettiAllApertura_() {
  try { aggiornaProspetti_(true); } catch (e) { /* si rifanno dal menu */ }
}

function segnaPagateSelezionate() { segnaSelezione_('paga'); }
function rimettiDaIncassareSelezionate() { segnaSelezione_('riapri'); }

/** L'anno scritto in B1 del foglio, o quello in corso. */
function annoDelFoglio_(sh) {
  var a = sh ? parseInt(sh.getRange('B1').getValue(), 10) : NaN;
  return (a > 2000 && a < 2100) ? a : new Date().getFullYear();
}

/** Gli anni da scegliere: quelli con fatture o con ore, piu' quello in corso. */
function anniConDati_() {
  var anni = {};
  anni[new Date().getFullYear()] = true;
  righeFatture_().forEach(function (r) { var p = daEtichettaMese(r.mese); if (p) anni[p.anno] = true; });
  leggi('Registro').forEach(function (r) { var p = daEtichettaMese(normalizzaMese(r['Mese'])); if (p) anni[p.anno] = true; });
  return Object.keys(anni).map(Number).sort();
}

function mesiDellAnno_(anno) {
  return MESI.map(function (n, i) { return etichettaMese(new Date(anno, i, 1)); });
}

/** Prepara il foglio: lo crea (fra i primi) o lo svuota, con l'anno in B1. */
function foglioProspetto_(nome, posizione) {
  var sh = SS.getSheetByName(nome);
  if (!sh) sh = SS.insertSheet(nome, posizione);
  sh.clear();
  var tutto = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  tutto.clearNote();
  tutto.clearDataValidations();
  return sh;
}

function adesso_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm'); }

function euroTesto_(n) {
  var s = (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).split('.');
  return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1] + ' €';
}

function nomeMeseBreve_(m) { var p = daEtichettaMese(m); return p ? MESI[p.mese] : m; }

/** "aprile e maggio", "gennaio, febbraio e marzo" (con l'anno solo se non e' lo stesso per tutti). */
function testoMesiFattura_(mesi) {
  var anni = {};
  mesi.forEach(function (m) { var p = daEtichettaMese(m); if (p) anni[p.anno] = true; });
  var conAnno = Object.keys(anni).length > 1;
  var n = mesi.map(function (m) { return conAnno ? m : nomeMeseBreve_(m); });
  var t = n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : n[0];
  return conAnno ? t : t + ' ' + Object.keys(anni)[0];
}

/* ===================================================== TABELLA FATTURE */

/** Quello che scrivi in una casella: il numero, oppure il tipo di documento. */
function etichettaFattura_(f) {
  var n = String(f.numero || '').trim();
  if (f.documento === 'Proforma') return 'PF' + (n ? ' ' + n : '');
  if (f.documento === 'Ricevuta') return 'RIC' + (n ? ' ' + n : '');
  return n || '✓';
}

/** Da quello che si scrive in una casella: { numero, documento } */
function leggiNumeroFattura_(testo) {
  var t = String(testo || '').trim().slice(0, 40), m;
  if ((m = t.match(/^(?:p\.?\s*f\.?|pro\s*-?\s*forma)\s*(?:n\.?|nr\.?)?\s*(.*)$/i))) return { numero: m[1].trim(), documento: 'Proforma' };
  if ((m = t.match(/^ric(?:evuta|\.)?\s*(?:n\.?|nr\.?)?\s*(.*)$/i))) return { numero: m[1].trim(), documento: 'Ricevuta' };
  if (/^(v|x|si|sì|ok|✓)$/i.test(t)) return { numero: '', documento: 'Fattura' };
  if ((m = t.match(/^(?:fatt(?:ura)?\.?|n\.|nr\.?)\s*(.+)$/i))) return { numero: m[1].trim(), documento: 'Fattura' };
  return { numero: t, documento: 'Fattura' };
}

/**
 * I dati della tabella di un anno: righe per cliente (e servizio), con le
 * fatture e i "da fare" di ogni mese, raggruppate per amministratore.
 */
function modelloTabellaFatture_(anno) {
  assicuraFatture_();
  assicuraServizi_();
  var oggi = giorno_(new Date()), corrente = meseCorrente();
  var gruppi = gruppiLavori_(), sediDi = sediDeiGruppi_(gruppi), categorie = categorieLavori_(), anag = anagraficaLavori_();
  var cliente = function (g) { return schedaCliente_(g, anag, sediDi); };
  var categoria = function (g) { return categoriaGruppo_(g, categorie, sediDi); };
  var righe = righeFatture_(), servizi = serviziTutti_(), fatti = serviziFatti_();
  var mesi = mesiDellAnno_(anno);
  var df = daFatturareMesi_(mesi.filter(function (m) { return numeroMese(m) <= numeroMese(corrente); }), righe,
                            { gruppi: gruppi, sediDi: sediDi, cliente: cliente, categoria: categoria, servizi: servizi, fatti: fatti });
  var emesse = stimaImporti_(fattureEmesse_(righe, gruppi, oggi), gruppi, sediDi, servizi, fatti);

  var perChiave = {}, ordine = [];
  var riga = function (luogo, servizio) {
    var k = luogo + '|' + servizio;
    if (!perChiave[k]) {
      perChiave[k] = { chiave: k, luogo: luogo, servizio: servizio, celle: mesi.map(function () { return { fatture: [], dafare: null }; }),
                       fatturato: 0, incassato: 0, daIncassare: 0 };
      ordine.push(k);
    }
    return perChiave[k];
  };
  var meseFatturato = mesi.map(function () { return 0; });
  emesse.forEach(function (f) {
    var qui = f.mesi.filter(function (m) { var p = daEtichettaMese(m); return p && p.anno === anno; });
    if (!qui.length) return;
    var r = riga(f.luogo, f.servizio);
    var quota = importoFattura_(f) / f.mesi.length;          /* una fattura di due mesi: meta' per mese */
    qui.forEach(function (m) { var i = daEtichettaMese(m).mese; r.celle[i].fatture.push(f); meseFatturato[i] += quota; });
    var parte = quota * qui.length;
    r.fatturato += parte;
    if (f.pagata) r.incassato += parte; else r.daIncassare += parte;
  });
  df.ordine.forEach(function (k) {
    var d = df.per[k], r = riga(d.luogo, d.servizio);
    d.mesi.forEach(function (x) { r.celle[daEtichettaMese(x.mese).mese].dafare = x; });
  });

  /* canone (o prezzo del servizio) e come si fattura */
  var ultimo = numeroMese(mesi[11]) <= numeroMese(corrente) ? mesi[11] : corrente;
  var contiUltimo = contiDelMese_(ultimo);
  var gruppiAmm = {}, nomiAmm = [];
  ordine.forEach(function (k) {
    var r = perChiave[k], a = cliente(r.luogo);
    if (!r.servizio) {
      r.fatturazione = a.fatturazione;
      r.canone = canoneGruppo_(contiUltimo.canoni, r.luogo, sediDi).totale;
    } else {
      var s = servizi.filter(function (y) { return (gruppi[y.lavoro] || y.lavoro) === r.luogo && y.tipo === r.servizio; })[0];
      r.fatturazione = s ? s.fatturazione : '';
      r.canone = s && s.prezzo !== null && s.prezzo !== undefined && s.prezzo !== '' ? s.prezzo : null;
      r.prezzoPer = s ? s.prezzoPer : '';
    }
    ['fatturato', 'incassato', 'daIncassare'].forEach(function (c) { r[c] = euro(r[c]); });
    var amm = a.amministratore || '';
    if (!gruppiAmm[amm]) { gruppiAmm[amm] = []; nomiAmm.push(amm); }
    gruppiAmm[amm].push(r);
  });
  nomiAmm.sort(function (a, b) {
    if (!a !== !b) return a ? -1 : 1;                       /* "senza amministratore" in fondo */
    return a.toUpperCase() < b.toUpperCase() ? -1 : 1;
  });
  var perNome = function (a, b) {
    if (a.luogo !== b.luogo) return a.luogo.toUpperCase() < b.luogo.toUpperCase() ? -1 : 1;
    return a.servizio < b.servizio ? -1 : 1;
  };

  var aperteTutte = emesse.filter(function (f) { return !f.pagata; });
  /* chi deve pagare: per amministratore, tutte le fatture aperte di tutti gli anni */
  var perAmm = {}, altriAnni = [];
  aperteTutte.forEach(function (f) {
    var amm = cliente(f.luogo).amministratore || '';
    var x = perAmm[amm] || (perAmm[amm] = { importo: 0, fatture: 0, giorni: 0 });
    x.importo += importoFattura_(f); x.fatture++; x.giorni = Math.max(x.giorni, f.giorni || 0);
    if (!f.mesi.some(function (m) { var p = daEtichettaMese(m); return p && p.anno === anno; })) { f.amministratore = amm; altriAnni.push(f); }
  });
  Object.keys(perAmm).forEach(function (a) { perAmm[a].importo = euro(perAmm[a].importo); });
  return {
    anno: anno, mesi: mesi, corrente: corrente, oggi: oggi,
    perAmministratore: perAmm, altriAnni: altriAnni,
    piuVecchia: aperteTutte.reduce(function (t, f) { return Math.max(t, f.giorni || 0); }, 0),
    gruppi: nomiAmm.map(function (n) { return { amministratore: n, righe: gruppiAmm[n].sort(perNome) }; }),
    meseFatturato: meseFatturato.map(euro),
    daIncassareTutto: euro(aperteTutte.reduce(function (t, f) { return t + importoFattura_(f); }, 0)),
    aperteTutte: aperteTutte.length,
    mesiDaFare: df.ordine.reduce(function (t, k) { return t + df.per[k].mesi.length; }, 0)
  };
}

/** Lo stato di una casella e il suo testo. */
function casellaFattura_(cella, mese, M) {
  if (cella.fatture.length) {
    var tutte = cella.fatture.every(function (f) { return f.pagata; });
    var note = cella.fatture.map(function (f) {
      var imp = importoFattura_(f), stimato = f.importo === null || f.importoParziale;
      var x = [(f.documento || 'Fattura') + (f.numero ? ' n. ' + f.numero : ' senza numero') + ' di ' + testoMesiFattura_(f.mesi),
               euroTesto_(imp) + (stimato ? ' (stimato dal canone)' : '') + (f.mesi.length > 1 ? ' in tutto' : ''),
               f.emessaIl ? 'emessa il ' + dataItaliana(giorno_(f.emessaIl)) : ''];
      x.push(f.pagata ? 'PAGATA' + (f.pagataIl ? ' il ' + dataItaliana(giorno_(f.pagataIl)) : '')
                      : 'DA INCASSARE' + (f.giorni !== null ? ' da ' + f.giorni + ' giorni' : '') + '. Per segnarla pagata scrivi P');
      if (f.note) x.push(f.note);
      return x.filter(function (y) { return y; }).join('\n');
    }).join('\n\n');
    return { testo: cella.fatture.map(etichettaFattura_).join(', '), stato: tutte ? 'pagata' : 'aperta', nota: note };
  }
  if (cella.dafare) {
    return { testo: 'da fare', stato: 'dafare',
             nota: 'Da fatturare: ' + euroTesto_(cella.dafare.importo) +
                   (cella.dafare.stimato ? ' (manca il canone: scrivilo nel master)' : '') +
                   '\nScrivi qui il numero della fattura per emetterla.' };
  }
  if (numeroMese(mese) < numeroMese(M.corrente)) return { testo: '', stato: 'niente', nota: '' };
  return { testo: '', stato: 'vuota', nota: '' };
}

/** Scrive il foglio Tabella fatture per un anno. */
/** I filtri scritti nel foglio (B2 amministratore, B3 cliente): "" = tutti. */
function filtriTabella_(sh) {
  if (!sh || sh.getLastRow() < 3) return { amministratore: null, cliente: '' };
  var v = sh.getRange(2, 2, 2, 1).getValues();
  var a = String(v[0][0] || '').trim(), c = String(v[1][0] || '').trim();
  return { amministratore: !a || a === 'Tutti' ? null : (a === 'Senza amministratore' ? '' : a), cliente: c === 'Tutti' ? '' : c };
}

function disegnaTabellaFatture_(anno) {
  var memo = MEMO_;
  if (!MEMO_) MEMO_ = {};
  try {
    var M = modelloTabellaFatture_(anno);
    var filtri = filtriTabella_(SS.getSheetByName(FOGLIO_TABELLA_FATTURE));
    var nomiAmm = M.gruppi.map(function (g) { return g.amministratore; });
    Object.keys(M.perAmministratore).forEach(function (a) { if (nomiAmm.indexOf(a) < 0) nomiAmm.push(a); });
    if (filtri.amministratore !== null && nomiAmm.indexOf(filtri.amministratore) < 0) filtri.amministratore = null;
    var gruppiVisti = M.gruppi.filter(function (g) { return filtri.amministratore === null || g.amministratore === filtri.amministratore; });
    var clienti = [];
    gruppiVisti.forEach(function (g) { g.righe.forEach(function (x) { if (clienti.indexOf(x.luogo) < 0) clienti.push(x.luogo); }); });
    clienti.sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; });
    if (filtri.cliente && clienti.indexOf(filtri.cliente) < 0) filtri.cliente = '';
    if (filtri.cliente) {
      gruppiVisti = gruppiVisti.map(function (g) {
        return { amministratore: g.amministratore, righe: g.righe.filter(function (x) { return x.luogo === filtri.cliente; }) };
      }).filter(function (g) { return g.righe.length; });
    }
    var daFareVisti = 0;
    gruppiVisti.forEach(function (g) { g.righe.forEach(function (x) { x.celle.forEach(function (c) { if (c.dafare) daFareVisti++; }); }); });
    var sh = foglioProspetto_(FOGLIO_TABELLA_FATTURE, 0);
    var V = [], BG = [], FC = [], FW = [], NT = [], FS = [];
    var nuova = function (bg) {
      var v = [], b = [], c = [], w = [], n = [], s = [];
      for (var j = 0; j < TF_COLONNE; j++) { v.push(''); b.push(bg || '#ffffff'); c.push('#000000'); w.push('normal'); n.push(''); s.push('normal'); }
      V.push(v); BG.push(b); FC.push(c); FW.push(w); NT.push(n); FS.push(s);
      return V.length - 1;
    };

    /* righe 1-3: anno e riassunto; amministratore e legenda; cliente e istruzioni */
    var r = nuova();
    V[r][0] = 'Anno'; FW[r][0] = 'bold'; V[r][1] = anno; FW[r][1] = 'bold'; BG[r][1] = '#fff2cc';
    NT[r][1] = 'Cambia l\'anno per vedere le fatture di un altro anno.';
    var pa = filtri.amministratore === null ? null : (M.perAmministratore[filtri.amministratore] || { importo: 0, fatture: 0 });
    V[r][3] = (pa ? (filtri.amministratore || 'Senza amministratore') + ': da incassare ' + euroTesto_(pa.importo) + ' in ' + pa.fatture + (pa.fatture === 1 ? ' fattura' : ' fatture')
                  : 'Da incassare ' + euroTesto_(M.daIncassareTutto) + ' in ' + M.aperteTutte + (M.aperteTutte === 1 ? ' fattura' : ' fatture')) +
              ' (tutti gli anni).   Nel ' + anno + ': ' + daFareVisti + (daFareVisti === 1 ? ' mese' : ' mesi') + ' da fatturare.   Aggiornata il ' + adesso_() + '.';
    FW[r][3] = 'bold';
    r = nuova();
    V[r][0] = 'Amministratore'; FW[r][0] = 'bold';
    V[r][1] = filtri.amministratore === null ? 'Tutti' : (filtri.amministratore || 'Senza amministratore');
    BG[r][1] = '#fff2cc'; NT[r][1] = 'Scegli un amministratore per vedere solo i suoi clienti. Tutti = tutti.';
    [['pagata', 'pagata'], ['aperta', 'da incassare'], ['dafare', 'da fare'], ['niente', 'niente da fatturare']].forEach(function (x, i) {
      var c0 = TF_MESE1 - 1 + i * 2;                 /* due caselle per colore: il testo ci sta */
      V[r][c0] = x[1]; BG[r][c0] = COLORE_FATTURA[x[0]]; BG[r][c0 + 1] = COLORE_FATTURA[x[0]];
      if (x[0] === 'dafare') { FC[r][c0] = '#990000'; FS[r][c0] = 'italic'; }
    });
    r = nuova();
    V[r][0] = 'Cliente'; FW[r][0] = 'bold';
    V[r][1] = filtri.cliente || 'Tutti';
    BG[r][1] = '#fff2cc'; NT[r][1] = 'Scegli un cliente per vedere solo lui. Tutti = tutti.';
    /* il testo parte da D: dalla colonna A (bloccata) Fogli Google non lo farebbe uscire */
    V[r][TF_MESE1 - 1] = 'Scrivi il numero in una casella per emettere la fattura (PF 7 = proforma, RIC 3 = ricevuta, V = senza numero). ' +
              'Scrivi P per segnarla pagata. Più caselle insieme: selezionale e usa Gestione ore > Fatture: segna pagate. ' +
              'Passa col mouse su una casella per il dettaglio.';
    FC[r][TF_MESE1 - 1] = '#555555'; FS[r][TF_MESE1 - 1] = 'italic';

    /* intestazione */
    r = nuova(COLORE_TESTA);
    ['Cliente', 'Come si fattura', 'Canone'].forEach(function (t, j) { V[r][j] = t; });
    M.mesi.forEach(function (m, i) {
      V[r][TF_MESE1 - 1 + i] = MESI[i].charAt(0).toUpperCase() + MESI[i].slice(1, 3);
      if (m === M.corrente) NT[r][TF_MESE1 - 1 + i] = 'Mese in corso: la pulizia si fattura a mese finito.';
    });
    V[r][TF_FATTURATO - 1] = 'Fatturato'; V[r][TF_INCASSATO - 1] = 'Incassato'; V[r][TF_DAINCASSARE - 1] = 'Da incassare';
    V[r][TF_CHIAVE - 1] = 'chiave';
    for (var j = 0; j < TF_COLONNE; j++) FW[r][j] = 'bold';

    var tot = { fatturato: 0, incassato: 0, daIncassare: 0 };
    var perMese = M.mesi.map(function () { return 0; });
    if (!gruppiVisti.length) {
      var rv = nuova();
      V[rv][0] = 'Nessun cliente con fatture o mesi da fare nel ' + anno + (filtri.amministratore !== null ? ' per questo amministratore.' : '.');
      FS[rv][0] = 'italic'; FC[rv][0] = '#777777';
    }
    gruppiVisti.forEach(function (g) {
      var rg = nuova(COLORE_GRUPPO);
      V[rg][0] = g.amministratore || 'Senza amministratore';
      FW[rg][0] = 'bold';
      var tg = { fatturato: 0, incassato: 0, daIncassare: 0 };
      g.righe.forEach(function (x) {
        var ri = nuova();
        V[ri][0] = x.servizio ? x.luogo + ' (' + x.servizio.toLowerCase() + ')' : x.luogo;
        V[ri][1] = x.fatturazione || '';
        if (x.canone !== null && x.canone !== undefined) {
          V[ri][2] = x.canone;
          if (x.servizio) NT[ri][2] = 'Prezzo ' + ({ intervento: 'a intervento', mese: 'al mese', trimestre: 'al trimestre', anno: 'all\'anno' }[x.prezzoPer] || '');
        }
        x.celle.forEach(function (c, i) {
          c.fatture.forEach(function (f) { perMese[i] += importoFattura_(f) / f.mesi.length; });
          var k = casellaFattura_(c, M.mesi[i], M), col = TF_MESE1 - 1 + i;
          V[ri][col] = k.testo; BG[ri][col] = COLORE_FATTURA[k.stato]; NT[ri][col] = k.nota;
          if (k.stato === 'dafare') { FC[ri][col] = '#990000'; FS[ri][col] = 'italic'; }
        });
        V[ri][TF_FATTURATO - 1] = x.fatturato || '';
        V[ri][TF_INCASSATO - 1] = x.incassato || '';
        V[ri][TF_DAINCASSARE - 1] = x.daIncassare || '';
        if (x.daIncassare) FC[ri][TF_DAINCASSARE - 1] = '#b45f06';
        V[ri][TF_CHIAVE - 1] = x.chiave;
        ['fatturato', 'incassato', 'daIncassare'].forEach(function (c) { tg[c] += x[c]; });
      });
      V[rg][TF_FATTURATO - 1] = euro(tg.fatturato) || ''; V[rg][TF_INCASSATO - 1] = euro(tg.incassato) || '';
      V[rg][TF_DAINCASSARE - 1] = euro(tg.daIncassare) || '';
      if (tg.daIncassare) FC[rg][TF_DAINCASSARE - 1] = '#b45f06';
      FW[rg][TF_DAINCASSARE - 1] = 'bold';
      ['fatturato', 'incassato', 'daIncassare'].forEach(function (c) { tot[c] += tg[c]; });
    });

    r = nuova(COLORE_TOTALE);
    V[r][0] = 'Fatturato del mese';
    perMese.forEach(function (v, i) { V[r][TF_MESE1 - 1 + i] = euro(v) || ''; });
    V[r][TF_FATTURATO - 1] = euro(tot.fatturato); V[r][TF_INCASSATO - 1] = euro(tot.incassato); V[r][TF_DAINCASSARE - 1] = euro(tot.daIncassare);
    for (var j2 = 0; j2 < TF_COLONNE; j2++) FW[r][j2] = 'bold';

    /* scrittura in un colpo solo */
    var n = V.length, tutto = sh.getRange(1, 1, n, TF_COLONNE);
    tutto.setValues(V);
    tutto.setBackgrounds(BG);
    tutto.setFontColors(FC);
    tutto.setFontWeights(FW);
    tutto.setFontStyles(FS);
    tutto.setNotes(NT);
    sh.getRange(TF_PRIMA, 3, Math.max(n - TF_PRIMA + 1, 1), 1).setNumberFormat(FORMATO_EURO);
    sh.getRange(TF_PRIMA, TF_FATTURATO, Math.max(n - TF_PRIMA + 1, 1), 3).setNumberFormat(FORMATO_EURO);
    sh.getRange(n, TF_MESE1, 1, 12).setNumberFormat('#,##0 €');
    sh.getRange(TF_TESTA, TF_MESE1, n - TF_TESTA + 1, 12).setHorizontalAlignment('center');
    sh.getRange(TF_TESTA, TF_MESE1, n - TF_TESTA + 1, 12).setBorder(true, true, true, true, true, true, '#ffffff', SpreadsheetApp.BorderStyle.SOLID);
    sh.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(anniConDati_().map(String), true).setAllowInvalid(false).build());
    var listaAmm = nomiAmm.map(function (a) { return a || 'Senza amministratore'; }).sort(function (a, b) {
      if ((a === 'Senza amministratore') !== (b === 'Senza amministratore')) return a === 'Senza amministratore' ? 1 : -1;
      return a.toUpperCase() < b.toUpperCase() ? -1 : 1;
    });
    sh.getRange('B2').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Tutti'].concat(listaAmm).slice(0, 490), true).setAllowInvalid(false).build());
    sh.getRange('B3').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Tutti'].concat(clienti).slice(0, 490), true).setAllowInvalid(false).build());
    sh.setFrozenRows(TF_TESTA);
    sh.setFrozenColumns(1);
    sh.setColumnWidth(1, 290); sh.setColumnWidth(2, 150); sh.setColumnWidth(3, 85);
    for (var c = 0; c < 12; c++) sh.setColumnWidth(TF_MESE1 + c, 62);
    sh.setColumnWidth(TF_FATTURATO, 95); sh.setColumnWidth(TF_INCASSATO, 95); sh.setColumnWidth(TF_DAINCASSARE, 100);
    sh.hideColumns(TF_CHIAVE);
    return M;
  } finally {
    MEMO_ = memo;
  }
}

/* ------------------------------------------- la stessa tabella nel master */

/** Scheda Fatture del master: gli stessi dati del foglio Tabella fatture, con quello che serve alle azioni. */
function caricaTabellaFatture(chiave, anno) {
  controllaTitolare(chiave);
  anno = parseInt(anno, 10);
  if (!(anno > 2000 && anno < 2100)) anno = new Date().getFullYear();
  var memo = MEMO_;
  if (!MEMO_) MEMO_ = {};
  try {
    var M = modelloTabellaFatture_(anno);
    var indice = {}, fatture = [];
    var numeroDi = function (f) {
      if (indice[f.chiave] === undefined) {
        indice[f.chiave] = fatture.length;
        fatture.push({ numero: f.numero, documento: f.documento, servizio: f.servizio, luogo: f.luogo, mesi: f.mesi,
                       importo: importoFattura_(f), stimato: f.importo === null || !!f.importoParziale,
                       emessaIl: f.emessaIl, giorni: f.giorni, pagata: f.pagata, pagataIl: f.pagataIl,
                       note: f.note, righe: f.righe, amministratore: f.amministratore });
      }
      return indice[f.chiave];
    };
    return {
      anno: anno, anni: anniConDati_(), corrente: M.corrente, oggi: isoGiorno_(M.oggi),
      totali: { daIncassare: M.daIncassareTutto, aperte: M.aperteTutte, piuVecchia: M.piuVecchia, mesiDaFare: M.mesiDaFare },
      perAmministratore: M.perAmministratore,
      documenti: DOCUMENTI.slice(),
      gruppi: M.gruppi.map(function (g) {
        return { amministratore: g.amministratore, righe: g.righe.map(function (r) {
          return { chiave: r.chiave, luogo: r.luogo, servizio: r.servizio, fatturazione: r.fatturazione || '',
                   canone: r.canone === undefined ? null : r.canone, prezzoPer: r.prezzoPer || '',
                   fatturato: r.fatturato, incassato: r.incassato, daIncassare: r.daIncassare,
                   mesi: r.celle.map(function (c, i) {
                     var k = casellaFattura_(c, M.mesi[i], M);
                     return { s: k.stato, t: k.testo, f: c.fatture.map(numeroDi),
                              d: c.dafare ? { importo: c.dafare.importo, stimato: !!c.dafare.stimato } : null };
                   }) };
        }) };
      }),
      altriAnni: M.altriAnni.map(numeroDi),
      fatture: fatture
    };
  } finally {
    MEMO_ = memo;
  }
}

/* ---------------------------------------------- modifiche fatte nel foglio */

/** onEdit del foglio Tabella fatture. */
function modificaTabellaFatture_(e) {
  var sh = e.range.getSheet(), riga = e.range.getRow(), col = e.range.getColumn();
  var anno = annoDelFoglio_(sh);
  if (riga <= 3 && col === 2) {
    /* cambiato l'amministratore: il cliente scelto prima non vale piu' */
    if (riga === 2) sh.getRange(3, 2).setValue('Tutti');
    disegnaTabellaFatture_(anno);
    return;
  }
  if (riga < TF_PRIMA) return;
  var messaggio;
  try {
  if (e.range.getNumRows() > 1 || e.range.getNumColumns() > 1) {
    messaggio = 'Una casella alla volta. Per segnare pagate più fatture: selezionale e usa Gestione ore > Fatture: segna pagate.';
  } else if (col < TF_MESE1 || col > TF_MESE1 + 11) {
    messaggio = 'Questa colonna si calcola da sola: ho rimesso com\'era.';
  } else {
    var chiave = String(sh.getRange(riga, TF_CHIAVE).getValue() || '');
    var testo = String(e.range.getValue() === null ? '' : e.range.getValue()).trim();
    messaggio = chiave ? cambiaCasellaFattura_(chiave, anno, col - TF_MESE1, testo)
                       : 'Questa riga si calcola da sola: ho rimesso com\'era.';
  }
  } catch (err) {
    messaggio = 'Non sono riuscito: ' + (err && err.message ? err.message : err);
  }
  disegnaTabellaFatture_(anno);
  SS.toast(messaggio, 'Tabella fatture', 6);
}

/** Le fatture di un cliente (o servizio) che coprono un mese. */
function fattureDellaCasella_(luogo, servizio, mese) {
  var gruppi = gruppiLavori_();
  return fattureEmesse_(righeFatture_(), gruppi, giorno_(new Date())).filter(function (f) {
    return f.luogo === luogo && f.servizio === servizio && f.mesi.indexOf(mese) >= 0;
  });
}

/** Quello che succede scrivendo in una casella di un mese. Torna il messaggio da mostrare. */
function cambiaCasellaFattura_(chiave, anno, i, testo) {
  var k = chiave.lastIndexOf('|'), luogo = chiave.slice(0, k), servizio = chiave.slice(k + 1);
  var mese = etichettaMese(new Date(anno, i, 1));
  var dove = luogo + (servizio ? ' (' + servizio.toLowerCase() + ')' : '') + ', ' + mese;
  var fatture = fattureDellaCasella_(luogo, servizio, mese);
  var oggi = isoGiorno_(giorno_(new Date()));

  if (!testo || /^da fare$/i.test(testo)) {
    return fatture.length ? 'Per togliere una fattura usa il master (Fatture > apri la fattura > Togli). Ho rimesso com\'era.' : 'Niente da cambiare.';
  }
  if (/^p(agat[ao])?\.?$/i.test(testo)) {
    var daPagare = fatture.filter(function (f) { return !f.pagata; });
    if (!daPagare.length) return fatture.length ? 'La fattura di ' + dove + ' era già pagata.' : 'In ' + dove + ' non c\'è una fattura da segnare pagata.';
    daPagare.forEach(function (f) { scriviFattura_({ op: 'paga', righe: f.righe, data: oggi }); });
    return daPagare.map(function (f) { return (f.documento || 'Fattura') + (f.numero ? ' n. ' + f.numero : ''); }).join(', ') +
           ' di ' + luogo + ': pagata oggi.';
  }
  var n = leggiNumeroFattura_(testo);
  if (fatture.length > 1) return 'In ' + dove + ' ci sono più fatture: cambiale dal master (scheda Fatture). Ho rimesso com\'era.';
  if (fatture.length === 1) {
    var f = fatture[0];
    if (etichettaFattura_(f) === etichettaFattura_(n)) return 'Niente da cambiare.';
    scriviFattura_({ op: 'modifica', righe: f.righe, numero: n.numero, documento: n.documento, note: f.note });
    return 'Fattura di ' + testoMesiFattura_(f.mesi) + ' (' + luogo + '): ora è ' + n.documento.toLowerCase() + (n.numero ? ' n. ' + n.numero : ' senza numero') + '.';
  }
  /* nessuna fattura: si emette, con l'importo del mese (canone o servizio) */
  var importo = null;
  var gruppi = gruppiLavori_(), sediDi = sediDeiGruppi_(gruppi), categorie = categorieLavori_(), anag = anagraficaLavori_();
  var df = daFatturareMesi_([mese], righeFatture_(), {
    gruppi: gruppi, sediDi: sediDi, servizi: serviziTutti_(), fatti: serviziFatti_(),
    cliente: function (g) { return schedaCliente_(g, anag, sediDi); },
    categoria: function (g) { return categoriaGruppo_(g, categorie, sediDi); }
  });
  var d = df.per[luogo + '|' + servizio];
  if (d && d.mesi.length) importo = d.mesi[0].importo;
  scriviFattura_({ op: 'emetti', luogo: luogo, servizio: servizio, mesi: [{ mese: mese, importo: importo }],
                   numero: n.numero, documento: n.documento, data: oggi, note: '', pagata: false });
  return n.documento + (n.numero ? ' n. ' + n.numero : ' senza numero') + ' di ' + dove + ' emessa oggi' +
         (importo !== null ? ' (' + euroTesto_(importo) + ')' : '') + ': da incassare.';
}

/** Menu: segna pagate (o rimette da incassare) le fatture delle caselle selezionate. */
function segnaSelezione_(op) {
  var ui = SpreadsheetApp.getUi();
  var sh = SS.getActiveSheet();
  if (!sh || sh.getName() !== FOGLIO_TABELLA_FATTURE) {
    ui.alert('Vai sul foglio "' + FOGLIO_TABELLA_FATTURE + '", seleziona le caselle dei mesi e riprova.');
    return;
  }
  var anno = annoDelFoglio_(sh);
  var lista = SS.getActiveRangeList();
  var ranges = lista ? lista.getRanges() : [sh.getActiveRange()];
  var chiavi = sh.getRange(1, TF_CHIAVE, Math.max(sh.getLastRow(), 1), 1).getValues();
  var emesse = fattureEmesse_(righeFatture_(), gruppiLavori_(), giorno_(new Date()));
  var scelte = {}, ordine = [];
  ranges.forEach(function (rg) {
    if (!rg) return;
    for (var r = rg.getRow(); r < rg.getRow() + rg.getNumRows(); r++) {
      var ch = r >= TF_PRIMA && chiavi[r - 1] ? String(chiavi[r - 1][0] || '') : '';
      if (!ch || ch === 'chiave') continue;
      var k = ch.lastIndexOf('|'), luogo = ch.slice(0, k), servizio = ch.slice(k + 1);
      for (var c = Math.max(rg.getColumn(), TF_MESE1); c <= Math.min(rg.getColumn() + rg.getNumColumns() - 1, TF_MESE1 + 11); c++) {
        var mese = etichettaMese(new Date(anno, c - TF_MESE1, 1));
        emesse.forEach(function (f) {
          if (f.luogo !== luogo || f.servizio !== servizio || f.mesi.indexOf(mese) < 0) return;
          if (f.pagata === (op === 'paga') || scelte[f.chiave]) return;
          scelte[f.chiave] = f; ordine.push(f.chiave);
        });
      }
    }
  });
  if (!ordine.length) {
    ui.alert(op === 'paga' ? 'Nelle caselle selezionate non ci sono fatture da incassare.' : 'Nelle caselle selezionate non ci sono fatture pagate.');
    return;
  }
  var oggi = isoGiorno_(giorno_(new Date()));
  ordine.forEach(function (k) { scriviFattura_({ op: op, righe: scelte[k].righe, data: oggi }); });
  disegnaTabellaFatture_(anno);
  if (SS.getSheetByName(FOGLIO_MARGINI)) { /* i margini non cambiano: dipendono dai canoni, non dagli incassi */ }
  SS.toast(ordine.length + (ordine.length === 1 ? ' fattura ' : ' fatture ') + (op === 'paga' ? 'segnata pagata oggi.' : 'rimessa da incassare.')
           .replace('segnata pagata', ordine.length === 1 ? 'segnata pagata' : 'segnate pagate')
           .replace('rimessa', ordine.length === 1 ? 'rimessa' : 'rimesse'), 'Tabella fatture', 6);
}

/* ===================================================== MARGINI E UTILE */

/** Il primo mese con ore nel Registro (prima il programma non ha i costi). */
function primoMeseConOre_() {
  var primo = 0;
  leggi('Registro').forEach(function (r) {
    if (!String(r['Commessa'] || '').trim() || tecnica(r['Unità'])) return;
    var n = numeroMese(normalizzaMese(r['Mese']));
    if (n && (!primo || n < primo)) primo = n;
  });
  return primo;
}

/** I numeri del foglio Margini e utile: il conto di ogni mese e il margine di ogni lavoro. */
function modelloMargini_(anno) {
  var corrente = meseCorrente(), nc = numeroMese(corrente), primo = primoMeseConOre_();
  var mesi = mesiDellAnno_(anno);
  var stato = mesi.map(function (m) {
    var n = numeroMese(m);
    if (n > nc) return 'futuro';
    if (!primo || n < primo) return 'senzadati';
    return n === nc ? 'incorso' : 'ok';
  });
  var vuoto = function () { return mesi.map(function () { return null; }); };
  var conto = { ricavi: vuoto(), personaleLavori: vuoto(), margineLavori: vuoto(), personaleAltro: vuoto(), altriCosti: vuoto(), utile: vuoto(),
                dettaglioAltri: mesi.map(function () { return []; }) };
  var lavori = {};
  mesi.forEach(function (m, i) {
    if (stato[i] === 'futuro' || stato[i] === 'senzadati') return;
    var d = cruscottoMese_(m), pl = 0;
    d.lavori.forEach(function (l) {
      if (l.generale) return;
      pl += l.totale;
      var x = lavori[l.luogo] || (lavori[l.luogo] = { luogo: l.luogo, categoria: l.categoria, ricavi: vuoto(), costi: vuoto(), margine: vuoto(), nota: mesi.map(function () { return ''; }) });
      x.categoria = l.categoria;
      x.ricavi[i] = l.incasso; x.costi[i] = l.totale; x.margine[i] = l.guadagno;
      var ex = euro((l.extra || []).reduce(function (t, y) { return t + y.importo; }, 0));
      x.nota[i] = [
        'Ricavi ' + euroTesto_(l.incasso) + (l.canone !== null ? ': canone ' + euroTesto_(l.canone) : '') + (ex ? (l.canone !== null ? ', ' : ': ') + 'extra e servizi ' + euroTesto_(ex) : ''),
        'Personale ' + euroTesto_(l.totale) + (l.servizi ? ' (pulizie ' + euroTesto_(l.pulizia) + ', interventi ' + euroTesto_(l.servizi) + ')' : ''),
        'Margine ' + euroTesto_(l.guadagno) + (l.incasso ? ' (' + Math.round(l.guadagno / l.incasso * 100) + '%)' : ''),
        l.canone === null && !ex ? 'Manca il canone: scrivilo nel master (Lavori > Canoni e categorie).' : ''
      ].filter(function (y) { return y; }).join('\n');
    });
    conto.ricavi[i] = d.conto.incassi;
    conto.personaleLavori[i] = euro(pl);
    conto.margineLavori[i] = euro(d.conto.incassi - pl);
    conto.personaleAltro[i] = euro(d.conto.costoDipendenti - pl);
    conto.altriCosti[i] = d.conto.totaleAltri;
    conto.dettaglioAltri[i] = d.conto.altriCosti || [];
    conto.utile[i] = d.conto.guadagno;
  });
  /* nei totali solo i mesi finiti: il mese in corso ha gia' tutto il canone ma solo una parte delle ore */
  var somma = function (a) { return euro(a.reduce(function (t, v, i) { return t + (stato[i] === 'ok' ? (v || 0) : 0); }, 0)); };
  var elenco = Object.keys(lavori).map(function (n) {
    var x = lavori[n];
    x.totRicavi = somma(x.ricavi); x.totCosti = somma(x.costi); x.totMargine = euro(x.totRicavi - x.totCosti);
    x.percento = x.totRicavi ? x.totMargine / x.totRicavi : null;
    return x;
  });
  var ordineCat = CATEGORIE.filter(function (c) { return c !== SERVIZIO; });
  var categorie = [];
  elenco.forEach(function (x) { if (categorie.indexOf(x.categoria) < 0) categorie.push(x.categoria); });
  categorie.sort(function (a, b) {
    var ia = ordineCat.indexOf(a), ib = ordineCat.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (a < b ? -1 : 1);
  });
  return {
    anno: anno, mesi: mesi, stato: stato, primo: primo, conto: conto, somma: somma,
    categorie: categorie.map(function (c) {
      var ll = elenco.filter(function (x) { return x.categoria === c; })
        .sort(function (a, b) { return a.luogo.toUpperCase() < b.luogo.toUpperCase() ? -1 : 1; });
      var t = { ricavi: euro(ll.reduce(function (s, x) { return s + x.totRicavi; }, 0)), costi: euro(ll.reduce(function (s, x) { return s + x.totCosti; }, 0)) };
      t.margine = euro(t.ricavi - t.costi);
      t.mesi = mesi.map(function (m, i) {
        return stato[i] === 'ok' || stato[i] === 'incorso' ? euro(ll.reduce(function (s, x) { return s + (x.margine[i] || 0); }, 0)) : null;
      });
      return { categoria: c, lavori: ll, totali: t };
    })
  };
}

function coloreMargine_(p) {
  if (p === null || p === undefined) return null;
  if (p < 0) return '#f4cccc';
  if (p < 0.10) return '#fce5cd';
  if (p < 0.25) return '#fff2cc';
  return '#d9ead3';
}

/** Scrive il foglio Margini e utile per un anno. */
function disegnaMargini_(anno) {
  var memo = MEMO_;
  if (!MEMO_) MEMO_ = {};
  try {
    var M = modelloMargini_(anno);
    var sh = foglioProspetto_(FOGLIO_MARGINI, 1);
    var V = [], BG = [], FC = [], FW = [], NT = [], NF = [];
    var nuova = function (bg) {
      var v = [], b = [], c = [], w = [], n = [], f = [];
      for (var j = 0; j < MG_COLONNE; j++) { v.push(''); b.push(bg || '#ffffff'); c.push('#000000'); w.push('normal'); n.push(''); f.push(j >= MG_MESE1 - 1 ? FORMATO_EURO : '@'); }
      V.push(v); BG.push(b); FC.push(c); FW.push(w); NT.push(n); NF.push(f);
      return V.length - 1;
    };
    var grigio = function (r) {
      M.stato.forEach(function (s, i) {
        if (s === 'senzadati') BG[r][MG_MESE1 - 1 + i] = '#f3f3f3';
        if (s === 'incorso') FC[r][MG_MESE1 - 1 + i] = '#999999';      /* in corso: si vede, ma non e' nei totali */
      });
    };
    var testa = function (titolo, colonneFine) {
      var r = nuova(COLORE_TESTA);
      V[r][0] = titolo;
      M.mesi.forEach(function (m, i) {
        V[r][MG_MESE1 - 1 + i] = MESI[i].charAt(0).toUpperCase() + MESI[i].slice(1, 3) + (M.stato[i] === 'incorso' ? ' *' : '');
        if (M.stato[i] === 'incorso') NT[r][MG_MESE1 - 1 + i] = 'Mese in corso: le ore non sono ancora tutte, quindi non entra nei totali.';
        if (M.stato[i] === 'senzadati') NT[r][MG_MESE1 - 1 + i] = 'In questo mese il programma non ha ancora le ore.';
      });
      colonneFine.forEach(function (t, j) { V[r][MG_RICAVI - 1 + j] = t; });
      for (var j = 0; j < MG_COLONNE; j++) { FW[r][j] = 'bold'; NF[r][j] = '@'; }
      return r;
    };

    var r = nuova();
    V[r][0] = 'Anno'; FW[r][0] = 'bold'; V[r][1] = anno; FW[r][1] = 'bold'; BG[r][1] = '#fff2cc'; NF[r][1] = '0';
    NT[r][1] = 'Cambia l\'anno per vedere un altro anno.';
    V[r][MG_MESE1 - 1] = 'Ricavi: canoni, extra e servizi del mese. Personale: le paghe del Registro. Altri costi: quelli scritti nel master (F24, consulente…).';
    NF[r][MG_MESE1 - 1] = '@'; FS_(FC, r, MG_MESE1 - 1);
    r = nuova();
    var primoTesto = M.primo ? MESI[(M.primo % 100) - 1] + ' ' + Math.floor(M.primo / 100) : '';
    V[r][MG_MESE1 - 1] = M.stato.indexOf('senzadati') >= 0
      ? 'I mesi in grigio non hanno ancora le ore nel programma' + (primoTesto ? ' (le ore ci sono da ' + primoTesto + ')' : '') + ': restano vuoti. ' +
        '* = mese in corso: non è ancora completo e non entra nei totali.'
      : '* = mese in corso: non è ancora completo e non entra nei totali.';
    NF[r][MG_MESE1 - 1] = '@'; FS_(FC, r, MG_MESE1 - 1);
    r = nuova();
    V[r][0] = 'Aggiornato il ' + adesso_();
    FC[r][0] = '#777777';
    NT[r][0] = 'Si rifà da solo quando apri il file, e da Gestione ore > Aggiorna tabella fatture e margini.';

    /* il conto dell'anno */
    testa('Conto dell\'anno', ['Totale']);
    var voci = [
      ['Ricavi dei lavori', 'ricavi', 'Canoni, extra e servizi (derattizzazioni, giardini) del mese.'],
      ['Personale sui lavori', 'personaleLavori', 'Le paghe del Registro sui lavori (pulizie e interventi).'],
      ['Margine dei lavori', 'margineLavori', ''],
      ['Personale non legato a un lavoro', 'personaleAltro', 'Deposito, spese generali, rimborsi e altre voci riservate.'],
      ['Altri costi (F24, consulente…)', 'altriCosti', 'I costi del mese scritti nel master (Lavori > conto del mese > Aggiungi un costo).'],
      ['Utile', 'utile', 'Ricavi meno personale (tutto) meno altri costi. È il "guadagno del mese" del master.']
    ];
    voci.forEach(function (v) {
      var rr = nuova();
      V[rr][0] = v[0]; NT[rr][0] = v[2];
      M.conto[v[1]].forEach(function (x, i) {
        if (x === null) return;
        V[rr][MG_MESE1 - 1 + i] = x;
        if (v[1] === 'altriCosti' && M.conto.dettaglioAltri[i].length) {
          NT[rr][MG_MESE1 - 1 + i] = M.conto.dettaglioAltri[i].map(function (y) { return y.descrizione + ': ' + euroTesto_(y.importo); }).join('\n');
        }
        if ((v[1] === 'utile' || v[1] === 'margineLavori') && x < 0) FC[rr][MG_MESE1 - 1 + i] = '#cc0000';
      });
      var t = M.somma(M.conto[v[1]]);
      V[rr][MG_RICAVI - 1] = t;
      if (v[1] === 'utile' || v[1] === 'margineLavori') {
        for (var j = 0; j < MG_COLONNE; j++) FW[rr][j] = 'bold';
        if (v[1] === 'utile') {
          for (var j3 = 0; j3 < MG_COLONNE; j3++) BG[rr][j3] = '#f3f3ef';
          M.conto.utile.forEach(function (x, i) { if (x !== null && M.stato[i] === 'ok') BG[rr][MG_MESE1 - 1 + i] = x < 0 ? '#f4cccc' : '#d9ead3'; });
          BG[rr][MG_RICAVI - 1] = t < 0 ? '#f4cccc' : '#d9ead3';
        }
        if (t < 0) FC[rr][MG_RICAVI - 1] = '#cc0000';
      }
      grigio(rr);
    });
    var rp = nuova();
    V[rp][0] = 'Utile sui ricavi';
    M.conto.utile.forEach(function (x, i) {
      var ric = M.conto.ricavi[i];
      if (x === null || !ric) return;
      V[rp][MG_MESE1 - 1 + i] = x / ric; NF[rp][MG_MESE1 - 1 + i] = '0%';
    });
    var tr = M.somma(M.conto.ricavi), tu = M.somma(M.conto.utile);
    if (tr) { V[rp][MG_RICAVI - 1] = tu / tr; NF[rp][MG_RICAVI - 1] = '0%'; }
    grigio(rp);

    nuova();
    /* il margine di ogni lavoro */
    testa('Margine per lavoro', ['Ricavi', 'Costi', 'Margine', 'Margine %']);
    var rc = V.length - 1;
    V[rc][1] = 'Categoria';
    NT[rc][MG_PERCENTO - 1] = 'Rosso: in perdita. Arancione: sotto il 10%. Giallo: sotto il 25%. Verde: 25% o più.';
    M.categorie.forEach(function (c) {
      var rg = nuova(COLORE_GRUPPO);
      V[rg][0] = c.categoria === 'Condominio' ? 'Condomini' : (c.categoria === 'Ufficio' ? 'Uffici' : (c.categoria === 'Azienda' ? 'Aziende' : (c.categoria === 'Privato' ? 'Privati' : c.categoria)));
      for (var j = 0; j < MG_COLONNE; j++) FW[rg][j] = 'bold';
      c.totali.mesi.forEach(function (x, i) { if (x !== null) { V[rg][MG_MESE1 - 1 + i] = x; if (x < 0) FC[rg][MG_MESE1 - 1 + i] = '#cc0000'; } });
      V[rg][MG_RICAVI - 1] = c.totali.ricavi; V[rg][MG_COSTI - 1] = c.totali.costi; V[rg][MG_MARGINE - 1] = c.totali.margine;
      if (c.totali.ricavi) { V[rg][MG_PERCENTO - 1] = c.totali.margine / c.totali.ricavi; NF[rg][MG_PERCENTO - 1] = '0%'; BG[rg][MG_PERCENTO - 1] = coloreMargine_(c.totali.margine / c.totali.ricavi); }
      grigio(rg);
      c.lavori.forEach(function (x) {
        var ri = nuova();
        V[ri][0] = x.luogo; V[ri][1] = x.categoria;
        x.margine.forEach(function (v, i) {
          if (v === null) return;
          V[ri][MG_MESE1 - 1 + i] = v; NT[ri][MG_MESE1 - 1 + i] = x.nota[i];
          if (v < 0) FC[ri][MG_MESE1 - 1 + i] = '#cc0000';
        });
        V[ri][MG_RICAVI - 1] = x.totRicavi; V[ri][MG_COSTI - 1] = x.totCosti; V[ri][MG_MARGINE - 1] = x.totMargine;
        if (x.totMargine < 0) FC[ri][MG_MARGINE - 1] = '#cc0000';
        if (x.percento !== null) { V[ri][MG_PERCENTO - 1] = x.percento; NF[ri][MG_PERCENTO - 1] = '0%'; }
        else NT[ri][MG_PERCENTO - 1] = 'Nessun ricavo: manca il canone?';
        BG[ri][MG_PERCENTO - 1] = x.percento === null ? '#f4cccc' : coloreMargine_(x.percento);
        grigio(ri);
      });
    });

    var n = V.length, tutto = sh.getRange(1, 1, n, MG_COLONNE);
    tutto.setValues(V);
    tutto.setNumberFormats(NF);
    tutto.setBackgrounds(BG);
    tutto.setFontColors(FC);
    tutto.setFontWeights(FW);
    tutto.setNotes(NT);
    sh.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(anniConDati_().map(String), true).setAllowInvalid(false).build());
    sh.setFrozenRows(0);
    sh.setFrozenColumns(1);
    sh.setColumnWidth(1, 270); sh.setColumnWidth(2, 95);
    for (var c2 = 0; c2 < 12; c2++) sh.setColumnWidth(MG_MESE1 + c2, 78);
    sh.setColumnWidth(MG_RICAVI, 95); sh.setColumnWidth(MG_COSTI, 95); sh.setColumnWidth(MG_MARGINE, 95); sh.setColumnWidth(MG_PERCENTO, 80);
    return M;
  } finally {
    MEMO_ = memo;
  }
}

/* testo di spiegazione: grigio */
function FS_(FC, r, j) { FC[r][j] = '#555555'; }

/** onEdit del foglio Margini e utile: cambiando l'anno si riscrive; il resto si rimette com'era. */
function modificaMargini_(e) {
  var sh = e.range.getSheet();
  disegnaMargini_(annoDelFoglio_(sh));
  if (!(e.range.getRow() === 1 && e.range.getColumn() === 2)) {
    SS.toast('Questo foglio si calcola da solo: ho rimesso com\'era. I canoni si cambiano dal master.', 'Margini e utile', 6);
  }
}
