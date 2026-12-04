/**
 * ============================================================================
 * GESTIONE ORE — il deposito (versione 16)
 * ============================================================================
 *
 * Al posto del Google Form. Due fogli, che si creano da soli:
 *
 *   Deposito prodotti   l'elenco dei prodotti. Si cambia a mano.
 *     Prodotto           il nome che vede il dipendente
 *     Si prende a        come lo prende il dipendente: pezzo, flacone...
 *     Si compra a        come lo compri tu, se e' diverso: tanica, cartone...
 *     Quanti in uno      quanti "pezzi" ci sono in una confezione comprata
 *                        (es. 5 flaconi in una tanica). 1 se e' lo stesso
 *     Scorta minima      sotto questa quantita' (in confezioni) avvisa di
 *                        ordinare. Vuoto = avviso automatico (vedi sotto)
 *     Attivo             NO per toglierlo dall'elenco senza perdere lo storico
 *
 *   Deposito movimenti  ogni cosa che entra o esce e' una riga.
 *     Prelievo   un dipendente prende del materiale (dall'app)
 *     Arrivo     arriva un ordine dal fornitore (dal link master)
 *     Conteggio  hai contato lo scaffale: da quel giorno vale quel numero
 *
 * QUANTO NE RESTA
 *   Si parte dall'ultimo Conteggio, si aggiungono gli Arrivi e si tolgono
 *   i Prelievi fatti dopo. Un prelievo segnato in ritardo, con una data
 *   precedente al conteggio, non sposta niente: il conteggio e' gia' la realta'.
 *
 * QUANDO ORDINARE
 *   Con quello che si e' preso negli ultimi tre mesi si calcola il consumo
 *   di ogni giorno, e da li' tra quanto finisce. Avvisa "da ordinare" quando
 *   mancano meno di GIORNI_AVVISO_ORDINE giorni, o quando si scende sotto la
 *   scorta minima scritta a mano.
 * ============================================================================
 */

var FOGLIO_PRODOTTI = 'Deposito prodotti';
var FOGLIO_MOVIMENTI = 'Deposito movimenti';
var GIORNI_AVVISO_ORDINE = 21;

var TESTA_PRODOTTI = ['Prodotto', 'Si prende a', 'Si compra a', 'Quanti in uno', 'Scorta minima', 'Attivo'];
var TESTA_MOVIMENTI = ['ID', 'Data', 'Tipo', 'Chi', 'Prodotto', 'Quantità', 'Unità', 'Lavoro', 'Note', 'Registrato il'];

/* I prodotti di partenza, presi dal vecchio file Inventario. La parola chiave
   serve all'importazione per riconoscere la colonna giusta nei vecchi fogli. */
var PRODOTTI_INIZIALI = [
  ['Lavapavimenti', 'pezzo', '', 1, 'lavapavimenti'],
  ['Profumo pavimenti', 'pezzo', '', 1, 'profumo'],
  ['Sgrassatore a limone', 'flacone', 'tanica', 5, 'sgrassatore'],
  ['Candeggina', 'pezzo', '', 1, 'candeggina'],
  ['Multiuso (Vetril)', 'flacone', 'tanica', 5, 'multiuso'],
  ['Anticalcare', 'flacone', 'tanica', 5, 'anticalcare'],
  ['Buste grandi', 'pezzo', '', 1, 'buste grandi'],
  ['Buste piccole', 'pezzo', '', 1, 'buste piccole'],
  ['Stracci grandi', 'pezzo', '', 1, 'stracci grandi'],
  ['Stracci piccoli', 'pezzo', '', 1, 'stracci piccoli'],
  ['Alcool', 'pezzo', '', 1, 'alcool'],
  ['Solvente adesivi', 'pezzo', '', 1, 'adesiv'],
  ['Solvente antiruggine', 'pezzo', '', 1, 'ruggine']
];


/* ============================================================================
   FOGLI E LETTURA
   ============================================================================ */

function assicuraDeposito_() {
  if (!SS.getSheetByName(FOGLIO_PRODOTTI)) {
    var p = SS.insertSheet(FOGLIO_PRODOTTI);
    var righe = [TESTA_PRODOTTI].concat(PRODOTTI_INIZIALI.map(function (x) {
      return [x[0], x[1], x[2], x[3], '', 'SI'];
    }));
    p.getRange(1, 1, righe.length, TESTA_PRODOTTI.length).setValues(righe);
    p.getRange(1, 1, 1, TESTA_PRODOTTI.length).setFontWeight('bold').setBackground('#eeeeea');
    [220, 110, 110, 110, 120, 70].forEach(function (w, i) { p.setColumnWidth(i + 1, w); });
    p.setFrozenRows(1);
    dimenticaLetture_();
  }
  if (!SS.getSheetByName(FOGLIO_MOVIMENTI)) {
    var m = SS.insertSheet(FOGLIO_MOVIMENTI);
    m.getRange(1, 1, 1, TESTA_MOVIMENTI.length).setValues([TESTA_MOVIMENTI])
      .setFontWeight('bold').setBackground('#eeeeea');
    [150, 95, 90, 170, 190, 80, 80, 190, 260, 140].forEach(function (w, i) { m.setColumnWidth(i + 1, w); });
    m.setFrozenRows(1);
    dimenticaLetture_();
  }
}

function prodottiDeposito_(ancheSpenti) {
  return leggi(FOGLIO_PRODOTTI).map(function (r) {
    var fattore = Number(r['Quanti in uno']) || 1;
    var acquisto = String(r['Si compra a'] || '').trim();
    var unita = String(r['Si prende a'] || '').trim() || 'pezzo';
    return {
      nome: String(r['Prodotto']).trim(),
      unita: unita,
      acquisto: (fattore > 1 && acquisto) ? acquisto : unita,
      fattore: fattore > 1 ? fattore : 1,
      scorta: r['Scorta minima'] === '' || r['Scorta minima'] == null ? null : Number(r['Scorta minima']),
      attivo: String(r['Attivo'] || 'SI').trim().toUpperCase() !== 'NO'
    };
  }).filter(function (p) { return p.nome && (ancheSpenti || p.attivo); });
}

function movimentiDeposito_() {
  var sh = SS.getSheetByName(FOGLIO_MOVIMENTI);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getRange(1, 1, sh.getLastRow(), TESTA_MOVIMENTI.length).getValues();
  var out = [];
  for (var i = 1; i < v.length; i++) {
    var d = v[i][1];
    if (!(d instanceof Date)) d = dataDaTesto_(d);
    if (!d || !String(v[i][4]).trim()) continue;
    out.push({
      riga: i + 1, id: String(v[i][0]).trim(), data: d, tipo: String(v[i][2]).trim(),
      chi: String(v[i][3]).trim(), prodotto: String(v[i][4]).trim(),
      q: Number(String(v[i][5]).replace(',', '.')) || 0, unita: String(v[i][6]).trim(),
      lavoro: String(v[i][7] || '').trim(), note: String(v[i][8] || '').trim(),
      registrato: v[i][9] instanceof Date ? v[i][9] : d
    });
  }
  return out;
}

/** "12/10/2026" o "2026-10-12" -> data. */
function dataDaTesto_(s) {
  s = String(s || '').trim();
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return null;
}

/** Quantita' in "pezzi", l'unita' con cui prende il dipendente. */
function inPezzi_(prodotto, q, unita) {
  if (prodotto && prodotto.fattore > 1 && semplifica(unita) === semplifica(prodotto.acquisto)) {
    return q * prodotto.fattore;
  }
  return q;
}

function nuovoIdMovimento_(lettera) {
  return lettera + '-' + Utilities.formatDate(new Date(), FUSO, 'yyyyMMdd-HHmmss') + '-' +
         Math.floor(Math.random() * 900 + 100);
}

/** ID del movimento: dal codice unico mandato dalla pagina, se c'e'. */
function idDaRichiesta_(lettera, uid) {
  var u = String(uid || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 30);
  return u ? lettera + '-' + u : nuovoIdMovimento_(lettera);
}

function giaScritto_(id) {
  var sh = SS.getSheetByName(FOGLIO_MOVIMENTI);
  if (!sh || sh.getLastRow() < 2) return false;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]).trim() === id) return true;
  return false;
}

/** Scrive in fondo a Deposito movimenti, in un colpo solo. */
function scriviMovimenti_(righe) {
  if (!righe.length) return;
  var sh = SS.getSheetByName(FOGLIO_MOVIMENTI);
  var prima = sh.getLastRow() + 1;
  sh.getRange(prima, 1, righe.length, TESTA_MOVIMENTI.length).setValues(righe);
  sh.getRange(prima, 2, righe.length, 1).setNumberFormat('dd/mm/yyyy');
  sh.getRange(prima, 10, righe.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
  dimenticaLetture_();
}

/** Toglie tutte le righe con un certo ID (un prelievo di piu' prodotti ha piu' righe). */
function togliMovimenti_(id) {
  var sh = SS.getSheetByName(FOGLIO_MOVIMENTI);
  if (!sh || sh.getLastRow() < 2) return 0;
  var v = sh.getRange(1, 1, sh.getLastRow(), 1).getValues(), n = 0;
  for (var i = v.length - 1; i >= 1; i--) {
    if (String(v[i][0]).trim() === id) { sh.deleteRow(i + 1); n++; }
  }
  if (n) dimenticaLetture_();
  return n;
}

function giornoDa_(testo) {
  var m = String(testo || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}


/* ============================================================================
   QUANTO NE RESTA E QUANDO ORDINARE
   ============================================================================ */

function giacenze_() {
  var prodotti = prodottiDeposito_(false);
  var perNome = {};
  prodotti.forEach(function (p) { perNome[p.nome] = p; });

  var mov = movimentiDeposito_().sort(function (a, b) {
    var d = a.data.getTime() - b.data.getTime();
    return d !== 0 ? d : a.registrato.getTime() - b.registrato.getTime();
  });

  var adesso = new Date();
  var da90 = new Date(adesso.getTime() - 90 * 86400000);
  var stato = {};
  prodotti.forEach(function (p) {
    stato[p.nome] = { pezzi: 0, prelevati90: 0, primo: null, ultimoArrivo: null, ultimoConteggio: null };
  });

  mov.forEach(function (m) {
    var p = perNome[m.prodotto], s = stato[m.prodotto];
    if (!p) return;
    var q = inPezzi_(p, m.q, m.unita);
    if (!s.primo) s.primo = m.data;
    if (m.tipo === 'Conteggio') { s.pezzi = q; s.ultimoConteggio = m.data; }
    else if (m.tipo === 'Arrivo') { s.pezzi += q; s.ultimoArrivo = { data: m.data, chi: m.chi, q: m.q, unita: m.unita }; }
    else if (m.tipo === 'Prelievo') {
      s.pezzi -= q;
      if (m.data >= da90) s.prelevati90 += q;
    }
  });

  return prodotti.map(function (p) {
    var s = stato[p.nome];
    /* consumo medio: sugli ultimi 90 giorni, o da quando ci sono dati (almeno 30) */
    var giorniStoria = s.primo ? (adesso.getTime() - s.primo.getTime()) / 86400000 : 0;
    var finestra = Math.max(30, Math.min(90, giorniStoria));
    var alGiorno = s.prelevati90 / finestra;
    var giorni = alGiorno > 0 ? Math.floor(Math.max(s.pezzi, 0) / alGiorno) : null;
    var inConf = s.pezzi / p.fattore;

    var st = 'ok';
    if (s.pezzi < 0) st = 'da ricontare';
    else if (s.pezzi === 0) st = 'finito';
    else if ((p.scorta !== null && !isNaN(p.scorta) && inConf <= p.scorta) ||
             (giorni !== null && giorni <= GIORNI_AVVISO_ORDINE)) st = 'da ordinare';

    return {
      nome: p.nome, unita: p.unita, acquisto: p.acquisto, fattore: p.fattore, scorta: p.scorta,
      pezzi: arrot2_(s.pezzi), confezioni: arrot2_(inConf),
      alMese: arrot2_(alGiorno * 30 / p.fattore), giorni: giorni, stato: st,
      ultimoArrivo: s.ultimoArrivo ? {
        data: Utilities.formatDate(s.ultimoArrivo.data, FUSO, 'dd/MM/yyyy'),
        chi: s.ultimoArrivo.chi, q: s.ultimoArrivo.q, unita: s.ultimoArrivo.unita } : null,
      ultimoConteggio: s.ultimoConteggio ? Utilities.formatDate(s.ultimoConteggio, FUSO, 'dd/MM/yyyy') : ''
    };
  });
}


/* ============================================================================
   PAGINA DEL DIPENDENTE
   ============================================================================ */

function chiDeposito_(codice) {
  var d = personaDaCodice_(COL_COD_DEP, codice);
  if (!d) throw new Error('Non riesco a riconoscerti. Apri il link personale che ti ha mandato l\'ufficio.');
  return d;
}

function caricaDeposito_(codice) {
  assicuraDeposito_();
  var d = chiDeposito_(codice);
  var nome = String(d['Nome']).trim();

  /* i suoi lavori, per dire a cosa serve il materiale */
  var lavori = [];
  leggi('Assegnazioni').forEach(function (a) {
    if (String(a['Dipendente']).trim() !== nome) return;
    var c = String(a['Commessa']).trim();
    if (c && c.charAt(0) !== '(' && lavori.indexOf(c) < 0) lavori.push(c);
  });
  lavori.sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; });

  var oggi = new Date();
  return {
    nome: nome,
    prodotti: prodottiDeposito_(false).map(function (p) { return { nome: p.nome, unita: p.unita }; }),
    lavori: lavori,
    ultimi: ultimiPrelievi_(nome, 8),
    oggi: Utilities.formatDate(oggi, FUSO, 'yyyy-MM-dd')
  };
}

/** Gli ultimi prelievi di una persona, raggruppati come li ha registrati. */
function ultimiPrelievi_(nome, quanti) {
  var gruppi = {}, ordine = [];
  var limite = new Date().getTime() - 48 * 3600000;
  movimentiDeposito_().forEach(function (m) {
    if (m.tipo !== 'Prelievo' || m.chi !== nome) return;
    if (!gruppi[m.id]) {
      gruppi[m.id] = { id: m.id, data: Utilities.formatDate(m.data, FUSO, 'dd/MM/yyyy'),
                       t: m.data.getTime(), r: m.registrato.getTime(),
                       lavoro: m.lavoro, note: m.note, righe: [],
                       annullabile: m.registrato.getTime() >= limite && m.id.indexOf('P-') === 0 };
      ordine.push(m.id);
    }
    gruppi[m.id].righe.push({ prodotto: m.prodotto, q: m.q, unita: m.unita });
  });
  return ordine.map(function (k) { return gruppi[k]; })
    .sort(function (a, b) { return (b.t - a.t) || (b.r - a.r); }).slice(0, quanti)
    .map(function (g) { delete g.t; delete g.r; return g; });
}

/** Il dipendente segna quello che ha preso. */
function registraPrelievo_(p) {
  assicuraDeposito_();
  var d = chiDeposito_(p.m);
  var nome = String(d['Nome']).trim();

  var giorno = giornoDa_(p.data) || new Date();
  var domani = new Date(); domani.setHours(24, 0, 0, 0);
  if (giorno >= domani) throw new Error('La data non puo\' essere nel futuro.');
  if (new Date().getTime() - giorno.getTime() > 31 * 86400000) {
    throw new Error('Per un prelievo di piu\' di un mese fa avvisa l\'ufficio.');
  }

  var prodotti = {};
  prodottiDeposito_(false).forEach(function (x) { prodotti[x.nome] = x; });
  var righe = (p.righe || []).map(function (r) {
    return { prodotto: String(r.prodotto || '').trim(), q: Number(String(r.q).replace(',', '.')) || 0 };
  }).filter(function (r) { return r.q; });
  if (!righe.length) throw new Error('Segna almeno un prodotto.');
  righe.forEach(function (r) {
    if (!prodotti[r.prodotto]) throw new Error('Prodotto non trovato: ' + r.prodotto + '. Ricarica la pagina.');
    if (r.q < 0 || r.q > 500) throw new Error('Controlla la quantita\' di ' + r.prodotto + '.');
  });

  var lavoro = String(p.lavoro || '').trim().slice(0, 120);
  var note = String(p.note || '').trim().slice(0, 300);
  var id = idDaRichiesta_('P', p.uid);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    /* la stessa richiesta arrivata due volte (connessione ballerina): non la riscrivo */
    if (giaScritto_(id)) { var g = caricaDeposito_(p.m); g.messaggio = 'Gia\' segnato.'; return g; }
    var ora = new Date();
    scriviMovimenti_(righe.map(function (r) {
      return [id, giorno, 'Prelievo', nome, r.prodotto, r.q, prodotti[r.prodotto].unita, lavoro, note, ora];
    }));
  } finally {
    lock.releaseLock();
  }
  var out = caricaDeposito_(p.m);
  out.messaggio = 'Segnato: ' + righe.map(function (r) { return r.q + ' ' + r.prodotto; }).join(', ') + '.';
  return out;
}

/** Il dipendente toglie un suo prelievo sbagliato, entro due giorni. */
function annullaPrelievo_(p) {
  var d = chiDeposito_(p.m);
  var nome = String(d['Nome']).trim();
  var id = String(p.id || '').trim();
  var suo = ultimiPrelievi_(nome, 50).filter(function (g) { return g.id === id; })[0];
  if (!suo) throw new Error('Prelievo non trovato.');
  if (!suo.annullabile) throw new Error('E\' passato troppo tempo: per correggerlo avvisa l\'ufficio.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { togliMovimenti_(id); } finally { lock.releaseLock(); }
  var out = caricaDeposito_(p.m);
  out.messaggio = 'Prelievo tolto.';
  return out;
}


/* ============================================================================
   LINK MASTER: GIACENZE, ARRIVI, CONTEGGI E CHI HA PRESO COSA
   ============================================================================ */

function masterDeposito_(chiave, mesi) {
  controllaTitolare(chiave);
  assicuraDeposito_();
  mesi = Math.max(1, Math.min(12, Number(mesi) || 3));
  var adesso = new Date();
  var da = new Date(adesso.getFullYear(), adesso.getMonth() - mesi, adesso.getDate());

  var prodotti = {};
  prodottiDeposito_(true).forEach(function (x) { prodotti[x.nome] = x; });
  var mov = movimentiDeposito_();

  /* --- chi ha preso cosa, e per quale lavoro --- */
  var perPersona = {}, perLavoro = {};
  mov.forEach(function (m) {
    if (m.tipo !== 'Prelievo' || m.data < da) return;
    var pz = inPezzi_(prodotti[m.prodotto], m.q, m.unita);
    var x = perPersona[m.chi] = perPersona[m.chi] || { nome: m.chi, pezzi: 0, prodotti: {}, volte: {} };
    x.pezzi += pz;
    x.prodotti[m.prodotto] = (x.prodotti[m.prodotto] || 0) + pz;
    x.volte[m.id] = true;
    var lav = m.lavoro || 'Non indicato';
    var y = perLavoro[lav] = perLavoro[lav] || { lavoro: lav, pezzi: 0, prodotti: {}, persone: {} };
    y.pezzi += pz;
    y.prodotti[m.prodotto] = (y.prodotti[m.prodotto] || 0) + pz;
    y.persone[m.chi] = true;
  });

  /* --- ore lavorate nello stesso periodo: dalle timbrature, se ci sono,
         altrimenti dalle ore segnate nel Registro --- */
  var oreTimb = {}, oreReg = {};
  try {
    if (fileTimbrature_()) {
      var nomeDi = nomiDaIdTimbrature_();
      sessioniTimbrate_(da, adesso).forEach(function (s) {
        var n = nomeDi[s.idDip];
        if (n) oreTimb[n] = (oreTimb[n] || 0) + s.ore;
      });
    }
  } catch (err) {}
  var mesiPeriodo = {};
  for (var t = new Date(da.getFullYear(), da.getMonth(), 1); t <= adesso; t = new Date(t.getFullYear(), t.getMonth() + 1, 1)) {
    mesiPeriodo[etichettaMese(t)] = true;
  }
  righeRegistro(TUTTI_I_MESI).forEach(function (r) {
    if (!mesiPeriodo[r.mese] || !aOre(r.unita) || eSpesa(r.voce)) return;
    if (semplifica(r.unita) !== 'ore') return;
    oreReg[r.dipendente] = (oreReg[r.dipendente] || 0) + r.q;
  });

  var persone = Object.keys(perPersona).map(function (n) {
    var x = perPersona[n];
    /* vale la fonte piu' completa: all'inizio le timbrature coprono pochi giorni */
    var ore = oreTimb[n] || 0, fonte = 'timbrature';
    if ((oreReg[n] || 0) > ore) { ore = oreReg[n]; fonte = 'ore segnate'; }
    return {
      nome: n, pezzi: arrot2_(x.pezzi), volte: Object.keys(x.volte).length,
      ore: arrot2_(ore), fonte: ore ? fonte : '',
      ogni10: ore ? arrot2_(x.pezzi / ore * 10) : null,
      prodotti: Object.keys(x.prodotti).map(function (k) {
        var pr = prodotti[k];
        return { nome: k, pezzi: arrot2_(x.prodotti[k]), unita: pr ? pr.unita : '' };
      }).sort(function (a, b) { return b.pezzi - a.pezzi; })
    };
  });
  var conOre = persone.filter(function (x) { return x.ore > 0; });
  var totPz = conOre.reduce(function (s, x) { return s + x.pezzi; }, 0);
  var totOre = conOre.reduce(function (s, x) { return s + x.ore; }, 0);
  var media = totOre ? arrot2_(totPz / totOre * 10) : null;
  persone.forEach(function (x) {
    x.tanto = media !== null && x.ogni10 !== null && x.pezzi >= 5 && x.ogni10 > media * 1.5;
  });
  persone.sort(function (a, b) { return b.pezzi - a.pezzi; });

  var lavori = Object.keys(perLavoro).map(function (k) {
    var y = perLavoro[k];
    return { lavoro: k, pezzi: arrot2_(y.pezzi), persone: Object.keys(y.persone).sort(),
             prodotti: Object.keys(y.prodotti).map(function (n) {
               return { nome: n, pezzi: arrot2_(y.prodotti[n]), unita: prodotti[n] ? prodotti[n].unita : '' };
             }).sort(function (a, b) { return b.pezzi - a.pezzi; }) };
  }).sort(function (a, b) { return b.pezzi - a.pezzi; });

  /* --- ultimi movimenti, raggruppati come sono stati registrati --- */
  var gruppi = {}, ordine = [];
  mov.forEach(function (m) {
    if (!gruppi[m.id]) {
      gruppi[m.id] = { id: m.id, tipo: m.tipo, chi: m.chi, lavoro: m.lavoro, note: m.note,
                       data: Utilities.formatDate(m.data, FUSO, 'dd/MM/yyyy'),
                       t: m.data.getTime(), r: m.registrato.getTime(), righe: [] };
      ordine.push(m.id);
    }
    gruppi[m.id].righe.push({ prodotto: m.prodotto, q: m.q, unita: m.unita });
  });
  var movimenti = ordine.map(function (k) { return gruppi[k]; })
    .sort(function (a, b) { return (b.t - a.t) || (b.r - a.r); }).slice(0, 60)
    .map(function (g) { delete g.t; delete g.r; return g; });

  var fornitori = {};
  mov.forEach(function (m) { if (m.tipo === 'Arrivo' && m.chi) fornitori[m.chi] = true; });

  return {
    mesi: mesi,
    da: Utilities.formatDate(da, FUSO, 'dd/MM/yyyy'),
    giacenze: giacenze_(),
    persone: persone, media: media, lavori: lavori,
    movimenti: movimenti,
    fornitori: Object.keys(fornitori).sort(),
    oggi: Utilities.formatDate(adesso, FUSO, 'yyyy-MM-dd'),
    giorniAvviso: GIORNI_AVVISO_ORDINE
  };
}

/**
 * Arrivo dal fornitore o conteggio dello scaffale, dal link master.
 * Le quantita' sono nell'unita' con cui compri (taniche, per esempio).
 */
function masterMovimento_(p) {
  controllaTitolare(p.k);
  assicuraDeposito_();
  var tipo = p.tipo === 'Conteggio' ? 'Conteggio' : (p.tipo === 'Arrivo' ? 'Arrivo' : '');
  if (!tipo) throw new Error('Tipo di movimento non valido.');
  var giorno = giornoDa_(p.data) || new Date();
  var chi = String(p.chi || '').trim() || (tipo === 'Conteggio' ? 'Conteggio in deposito' : '');
  if (tipo === 'Arrivo' && !chi) throw new Error('Scrivi il fornitore.');

  var prodotti = {};
  prodottiDeposito_(true).forEach(function (x) { prodotti[x.nome] = x; });
  var righe = (p.righe || []).map(function (r) {
    return { prodotto: String(r.prodotto || '').trim(), q: String(r.q == null ? '' : r.q).replace(',', '.').trim() };
  }).filter(function (r) { return r.q !== ''; });
  if (!righe.length) throw new Error('Scrivi almeno una quantita\'.');
  righe.forEach(function (r) {
    if (!prodotti[r.prodotto]) throw new Error('Prodotto non trovato: ' + r.prodotto);
    r.q = Number(r.q);
    if (isNaN(r.q) || r.q < 0) throw new Error('Quantita\' non valida per ' + r.prodotto + '.');
  });
  if (tipo === 'Arrivo') righe = righe.filter(function (r) { return r.q > 0; });

  var id = idDaRichiesta_(tipo === 'Arrivo' ? 'A' : 'C', p.uid);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (giaScritto_(id)) return masterDeposito_(p.k, p.mesi);
    var ora = new Date();
    scriviMovimenti_(righe.map(function (r) {
      var pr = prodotti[r.prodotto];
      return [id, giorno, tipo, chi, r.prodotto, r.q, pr.acquisto, '', String(p.note || '').trim(), ora];
    }));
  } finally {
    lock.releaseLock();
  }
  return masterDeposito_(p.k, p.mesi);
}

function masterTogliMovimento_(p) {
  controllaTitolare(p.k);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (!togliMovimenti_(String(p.id || '').trim())) throw new Error('Movimento non trovato.');
  } finally {
    lock.releaseLock();
  }
  return masterDeposito_(p.k, p.mesi);
}

/** Aggiunge un prodotto o ne cambia la scorta minima, dal link master. */
function masterProdotto_(p) {
  controllaTitolare(p.k);
  assicuraDeposito_();
  var nome = String(p.nome || '').trim().replace(/\s+/g, ' ');
  if (!nome) throw new Error('Scrivi il nome del prodotto.');
  var sh = SS.getSheetByName(FOGLIO_PRODOTTI);
  var v = sh.getDataRange().getValues();
  var scorta = (p.scorta === '' || p.scorta == null) ? '' : Number(String(p.scorta).replace(',', '.'));
  if (scorta !== '' && (isNaN(scorta) || scorta < 0)) throw new Error('Scorta minima non valida.');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    for (var i = 1; i < v.length; i++) {
      if (semplifica(v[i][0]) === semplifica(nome)) {
        if (p.solo === 'scorta') { sh.getRange(i + 1, 5).setValue(scorta); }
        else if (p.solo === 'attivo') { sh.getRange(i + 1, 6).setValue(p.attivo ? 'SI' : 'NO'); }
        else throw new Error(nome + ' c\'e\' gia\'.');
        dimenticaLetture_();
        return masterDeposito_(p.k, p.mesi);
      }
    }
    var fattore = Math.max(1, Math.round(Number(p.fattore) || 1));
    sh.appendRow([nome, String(p.unita || 'pezzo').trim() || 'pezzo',
                  fattore > 1 ? String(p.acquisto || 'confezione').trim() : '', fattore, scorta, 'SI']);
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return masterDeposito_(p.k, p.mesi);
}


/* ============================================================================
   MENU: IMPORTA IL VECCHIO INVENTARIO (una volta sola)
   ============================================================================ */

/**
 * Legge il vecchio file Inventario (fogli Fornitori e Operatori) e porta qui:
 *   - gli ordini arrivati, come storico
 *   - i prelievi fatti dal Google Form, con il nome riconosciuto anche se
 *     scritto in un altro ordine ("Rossi Mario") o con un errore
 *   - un Conteggio di oggi con la giacenza che risultava nel vecchio file.
 * Le colonne si riconoscono dal nome del prodotto, non dalla posizione:
 * cosi' si corregge lo scambio dei due solventi che c'era nel foglio Inventario.
 */
function importaInventario() {
  var ui = SpreadsheetApp.getUi();
  assicuraDeposito_();
  if (movimentiDeposito_().length) {
    if (ui.alert('Importa il vecchio inventario',
        'Nel foglio "' + FOGLIO_MOVIMENTI + '" ci sono gia\' dei movimenti. ' +
        'Importando di nuovo, quelli importati prima vengono sostituiti (gli altri restano).\n\nContinuo?',
        ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  }
  var r = ui.prompt('Importa il vecchio inventario',
    'Apri il vecchio file Inventario, copia l\'indirizzo dalla barra del browser e incollalo qui.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var m = r.getResponseText().trim().match(/\/d\/([a-zA-Z0-9_-]{20,})/) ||
          r.getResponseText().trim().match(/^([a-zA-Z0-9_-]{20,})$/);
  if (!m) { ui.alert('Non riconosco l\'indirizzo.'); return; }

  var f;
  try { f = SpreadsheetApp.openById(m[1]); } catch (err) { ui.alert('Non riesco ad aprire il file.'); return; }
  var esito = importaInventarioDa_(f);
  ui.alert('Inventario importato', esito, ui.ButtonSet.OK);
}

function importaInventarioDa_(f) {
  var shF = f.getSheetByName('Fornitori'), shO = f.getSheetByName('Operatori');
  if (!shF || !shO) throw new Error('Nel file non trovo i fogli Fornitori e Operatori.');
  var F = shF.getDataRange().getValues(), O = shO.getDataRange().getValues();

  function colonna(testa, chiave) {
    for (var i = 0; i < testa.length; i++) if (semplifica(testa[i]).indexOf(chiave) >= 0) return i;
    return -1;
  }
  var prodotti = {};
  prodottiDeposito_(true).forEach(function (p) { prodotti[p.nome] = p; });
  var abbinati = PRODOTTI_INIZIALI.filter(function (x) { return prodotti[x[0]]; }).map(function (x) {
    return { nome: x[0], p: prodotti[x[0]], f: colonna(F[0], x[4]), o: colonna(O[0], x[4]) };
  });

  var nomi = leggi('Dipendenti').map(function (d) { return String(d['Nome']).trim(); }).filter(String);
  var righe = [], ora = new Date(), n = 0;
  var conti = {};
  abbinati.forEach(function (a) { conti[a.nome] = 0; });

  /* --- Fornitori: arrivi (storico) e somma per la giacenza --- */
  var ultimaData = new Date(ora.getFullYear(), 0, 1);
  for (var i = 1; i < F.length; i++) {
    var chi = String(F[i][0] || '').trim();
    if (!chi) continue;
    var data = F[i][1] instanceof Date ? F[i][1] : ultimaData;
    ultimaData = data;
    var riconteggio = /deposito|riconte/i.test(chi);
    var id = 'IMP-A-' + i;
    abbinati.forEach(function (a) {
      if (a.f < 0) return;
      var q = Number(F[i][a.f]);
      if (!q || isNaN(q)) return;
      conti[a.nome] += q;
      if (riconteggio || q <= 0) return;
      righe.push([id, data, 'Arrivo', chi.charAt(0).toUpperCase() + chi.slice(1), a.nome, q,
                  a.p.acquisto, '', 'dal vecchio inventario', ora]);
    });
  }

  /* --- Operatori: prelievi --- */
  var sconosciuti = {}, primaForma = {};
  for (var j = 1; j < O.length; j++) {
    var quando = O[j][0];
    if (!(quando instanceof Date)) continue;
    var scritto = String(O[j][1] || '').trim().replace(/\s+/g, ' ');
    var nome = nomeDipendenteSimile_(scritto, nomi);
    if (!nome && scritto) {
      /* chi non e' in Dipendenti: "Salvati Lina" e "Lina Salvati" restano una persona sola */
      var kk = chiaveNome_(scritto);
      nome = primaForma[kk] = primaForma[kk] || scritto;
      sconosciuti[nome] = true;
    }
    var nota = String(O[j][2] || '').trim();
    var idP = 'IMP-P-' + j;
    abbinati.forEach(function (a) {
      if (a.o < 0) return;
      var q = Number(O[j][a.o]);
      if (!q || isNaN(q)) return;
      conti[a.nome] -= q / a.p.fattore;
      righe.push([idP, quando, 'Prelievo', nome, a.nome, q, a.p.unita, '', nota, ora]);
      n++;
    });
  }

  /* --- la giacenza di partenza: quella del vecchio file, a oggi --- */
  var oggi = new Date();
  abbinati.forEach(function (a) {
    righe.push(['IMP-C', oggi, 'Conteggio', 'Riporto dal vecchio inventario', a.nome,
                arrot2_(conti[a.nome]), a.p.acquisto, '', 'da verificare con un conteggio vero', ora]);
  });

  /* tolgo un'eventuale importazione precedente (riscrivo il foglio in un colpo solo:
     cancellare centinaia di righe una per una sarebbe lentissimo) */
  var sh = SS.getSheetByName(FOGLIO_MOVIMENTI);
  var tenute = sh.getLastRow() > 1
    ? sh.getRange(2, 1, sh.getLastRow() - 1, TESTA_MOVIMENTI.length).getValues()
        .filter(function (x) { return String(x[0]).trim() && String(x[0]).indexOf('IMP-') !== 0; })
    : [];
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, TESTA_MOVIMENTI.length).clearContent();
  scriviMovimenti_(righe.concat(tenute));

  var negativi = abbinati.filter(function (a) { return conti[a.nome] < 0; }).map(function (a) { return a.nome; });
  return n + ' prelievi importati e la giacenza di partenza di ' + abbinati.length + ' prodotti.' +
    (Object.keys(sconosciuti).length ? '\n\nNomi non trovati in Dipendenti (restano come scritti): ' +
      Object.keys(sconosciuti).join(', ') + '.' : '') +
    (negativi.length ? '\n\nRisultano sotto zero, da ricontare: ' + negativi.join(', ') + '.' : '') +
    '\n\nConsiglio: fai un conteggio vero dello scaffale dal link master e chiudi il vecchio Google Form.';
}
