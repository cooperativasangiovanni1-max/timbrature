/**
 * ============================================================================
 * GESTIONE ORE — programma del foglio Google (versione 16)
 * ============================================================================
 *
 * I FOGLI
 *   LEGGIMI       istruzioni. Si riscrive col comando "Aggiorna il LEGGIMI"
 *   Dipendenti    chi puo' entrare: nome, attivo, codice e link personale
 *   Commesse      elenco unico dei luoghi di lavoro
 *   Assegnazioni  chi lavora dove, con quale voce e a quale prezzo
 *   Registro      ogni voce dichiarata e' una riga. E' l'unico archivio dei dati
 *   Scheda        una persona alla volta, modificabile
 *   Paghe         tutti i dipendenti di un mese, con bonifici e netto in busta
 *   Lavoro        un luogo di lavoro alla volta: chi ci ha lavorato e quanto
 *   Festivi       feste locali da aggiungere a quelle nazionali
 *   Tipi intervento  i lavori che si scelgono nella pagina a interventi
 *   Fatture       quali lavori sono stati fatturati, mese per mese
 *   Controllo commesse   nomi da sistemare
 *   Deposito prodotti / Deposito movimenti   il deposito (vedi Deposito.gs)
 *   Collegamento timbrature   esito del collegamento col file Timbrature
 *
 * I FILE DI QUESTO PROGETTO
 *   Codice.gs     questo: il foglio, i menu, Scheda, Paghe, Lavoro
 *   App.gs        risponde all'app su GitHub (home, ore, interventi, master)
 *   Deposito.gs   il deposito
 *
 * L'APP (versione 16: sta su GitHub Pages, insieme alle timbrature)
 *   Le pagine vere sono su GitHub. Questo programma risponde alle loro
 *   domande (vedi App.gs). Le vecchie pagine Pagina, Interventi e Cruscotto
 *   restano qui solo per i link vecchi, finche' non mandi quelli nuovi.
 *
 * FILE DEL TITOLARE
 *   Un secondo foglio Google, separato, creato e riscritto da questo
 *   programma: solo i risultati per luogo di lavoro, niente codice.
 *   Vedi la sezione "FILE DEL TITOLARE" piu' sotto.
 *
 * COLONNA "Inserito da" DI Assegnazioni
 *   Dipendente   la voce compare nell'app e la compila la persona
 *   Sistema      compenso fisso: lo genera "Prepara il mese"
 *   Riservato    lo genera il sistema ma resta nascosto al dipendente
 *
 * COLONNA "Unità" DI Assegnazioni
 *   ore            due caselle nell'app: ore e paga oraria
 *   importo in €   una casella sola: si scrive l'importo
 *   fisso mensile  compenso fisso, non si chiede al dipendente
 *
 * LE SPESE
 *   Una spesa e' una normale riga di Assegnazioni con Voce = "Spese"
 *   e Unita' = "importo in €". Si aggancia a una commessa, cosi' finisce
 *   anche nel foglio Lavoro. Per le spese non legate a un luogo preciso
 *   si usa la commessa "(voci generali)".
 * ============================================================================
 */

var SS = SpreadsheetApp.getActive();
var MESI = ['gennaio','febbraio','marzo','aprile','maggio','giugno',
            'luglio','agosto','settembre','ottobre','novembre','dicembre'];

/* Prima riga di dati nei fogli comandati da una tendina. */
var SCHEDA_PRIMA_RIGA = 5;
var PAGHE_PRIMA_RIGA  = 4;
var LAVORO_PRIMA_RIGA = 5;

/* Nomi di servizio: non sono luoghi di lavoro veri. */
var VOCI_GENERALI = ['(voci generali)'];

/* Le spese dei dipendenti: UNA voce per persona, non legata a un lavoro.
   Prima ognuno aveva righe di spese su piu' lavori (Spese varie su Igea,
   Spese - Tappeto su Del Regno...), ognuna fatta in modo diverso. Ora la
   pagina del dipendente e il master mostrano sempre e solo questa, con la
   descrizione di cosa e' stato comprato. Le vecchie si uniscono col comando
   "Uniforma le spese" (menu Gestione ore). */
var SPESA_UNICA = { commessa: '(voci generali)', voce: 'Spese', unita: 'importo in €' };

/* Valori ammessi nella colonna Unita'. */
var UNITA = ['ore', 'importo in €', 'fisso mensile'];

/* Righe tecniche del Registro: non sono lavoro e non entrano nei totali.
   nota       commento libero del dipendente
   invio      segno che il mese e' stato chiuso anche senza ore
   bonifico   anticipo gia' versato, si sottrae in Paghe
   trattenuta altra somma da togliere, si sottrae in Paghe */
var UNITA_TECNICHE = ['nota', 'invio', 'bonifico', 'trattenuta'];

var TUTTI_I_MESI = 'tutti i mesi';

/* Giorno del mese da cui il mese in corso diventa selezionabile nell'app.
   Prima di questa data il dipendente vede solo i mesi precedenti, cosi'
   nei primi giorni si finisce di compilare il mese appena chiuso invece
   di scrivere per sbaglio su quello nuovo. Metti 1 per togliere il blocco. */
var GIORNO_SBLOCCO = 10;


/* ============================================================================
   FUNZIONI DI SERVIZIO
   ============================================================================ */

/**
 * Legge un foglio come elenco di oggetti: la prima riga diventa il nome dei
 * campi, cosi' nel resto del programma si scrive a['Tariffa'] invece di
 * ricordarsi il numero della colonna.
 */
function leggi(nome) {
  var dati = valoriFoglio_(nome);
  if (!dati || dati.length < 2) return [];
  var testa = dati[0].map(function (x) { return String(x).trim(); });
  var out = [];
  for (var i = 1; i < dati.length; i++) {
    var r = dati[i];
    if (String(r[0]).trim() === '') continue;
    var o = {};
    for (var j = 0; j < testa.length; j++) o[testa[j]] = r[j];
    out.push(o);
  }
  return out;
}

/*
 * Letture gia' fatte durante la stessa domanda dell'app.
 * Per rispondere a una pagina servono spesso gli stessi fogli piu' volte
 * (il Registro anche quattro volte): cosi' ognuno si legge una volta sola.
 * Vale solo dentro una domanda dell'app (App.gs, eseguiAzione_) e si svuota
 * dopo ogni scrittura. Dal menu e dalle modifiche a mano resta spento.
 */
var MEMO_ = null;

function valoriFoglio_(nome) {
  var k = 'G|' + nome;
  if (MEMO_ && MEMO_.hasOwnProperty(k)) return MEMO_[k];
  var sh = SS.getSheetByName(nome);
  var v = sh ? sh.getDataRange().getValues() : null;
  if (MEMO_) MEMO_[k] = v;
  return v;
}

/** Da chiamare dopo ogni scrittura: le letture successive ripartono dal foglio. */
function dimenticaLetture_() { if (MEMO_) MEMO_ = {}; }

/** Arrotonda ai centesimi. */
function euro(n) { return Math.round((Number(n) || 0) * 100) / 100; }

/** Minuscolo e spazi normalizzati, per confrontare testi scritti a mano. */
function semplifica(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

/** Da una data all'etichetta del mese, per esempio "agosto 2026". */
function etichettaMese(d) { return MESI[d.getMonth()] + ' ' + d.getFullYear(); }

/** true se la voce va a ore, false se si inserisce un importo unico. */
function aOre(unita) {
  var u = semplifica(unita);
  return !(u === 'forfait' || u.indexOf('importo') === 0 || u === '€');
}


/** true per le righe tecniche, escluse da tutti i conteggi di lavoro. */
function tecnica(unita) { return UNITA_TECNICHE.indexOf(semplifica(unita)) >= 0; }

/** true se la voce e' una spesa. */
function eSpesa(voce) { return semplifica(voce).indexOf('spes') === 0; }

/**
 * true per le righe del Registro aggiunte dall'ufficio (link master, Scheda,
 * Paghe) e non dal dipendente: non vogliono dire che il dipendente ha inviato.
 */
function rigaDellUfficio(r) {
  var e = semplifica(r['Email']);
  return e === 'correzione manuale' || e === 'inserito da te';
}

/**
 * Riporta il mese all'etichetta "agosto 2026", qualunque forma abbia.
 * Serve perche' Google Sheets converte da solo "agosto 2026" in una data,
 * e senza questo i confronti fra mesi fallirebbero in silenzio.
 */
function normalizzaMese(v) {
  if (v instanceof Date) return etichettaMese(v);
  var s = String(v || '').trim();
  if (!s) return '';
  if (semplifica(s) === TUTTI_I_MESI) return TUTTI_I_MESI;
  var p = s.split(/\s+/);
  if (p.length === 2 && MESI.indexOf(p[0].toLowerCase()) >= 0) {
    return p[0].toLowerCase() + ' ' + p[1];
  }
  var d = new Date(s);
  if (!isNaN(d.getTime())) return etichettaMese(d);
  return s;
}

/**
 * I mesi che il dipendente puo' scegliere nell'app.
 * Fino al giorno GIORNO_SBLOCCO il mese in corso resta chiuso: si vedono
 * solo i tre precedenti, e quello appena finito e' il primo della lista,
 * cioe' quello proposto per primo appena si apre l'app.
 */
function mesiDisponibili() {
  var oggi = new Date();
  var partenza = (oggi.getDate() >= GIORNO_SBLOCCO) ? 0 : 1;
  var out = [];
  for (var i = partenza; i < partenza + 3; i++) {
    out.push(etichettaMese(new Date(oggi.getFullYear(), oggi.getMonth() - i, 1)));
  }
  return out;
}

/** Il mese in corso, sempre, anche quando e' chiuso per i dipendenti. */
function meseCorrente() { return etichettaMese(new Date()); }

/**
 * Tutti i mesi che tu puoi guardare in Scheda, Paghe e Lavoro.
 * Comprende sempre il mese in corso, anche quando per i dipendenti e' chiuso:
 * a te serve poterlo aprire per controllare o correggere.
 */
function mesiConosciuti() {
  var out = mesiDisponibili();
  var corrente = meseCorrente();
  if (out.indexOf(corrente) < 0) out.unshift(corrente);
  /* solo mesi veri e non nel futuro: una riga del Registro con un mese
     sbagliato (es. settembre 2027) non deve comparire nelle tendine */
  var limite = numeroMese(corrente);
  leggi('Registro').forEach(function (r) {
    var m = normalizzaMese(r['Mese']);
    var n = numeroMese(m);
    if (m && n && n <= limite && out.indexOf(m) < 0) out.push(m);
  });
  return out;
}

/**
 * Mette in una cella la tendina con un elenco aggiornato.
 * Si chiama ogni volta che Scheda, Paghe o Lavoro vengono ridisegnati:
 * cosi' un mese nuovo, un dipendente nuovo o un lavoro nuovo compaiono
 * subito, senza dover rilanciare nessun comando.
 */
function tendina(cella, valori) {
  if (!valori.length) return;
  cella.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(valori, true).build());
}

/** Blocca una colonna in formato testo, cosi' i mesi non diventano date. */
function colonnaMeseTesto(sh, colonna) {
  if (sh && sh.getMaxRows() > 1) sh.getRange(2, colonna, sh.getMaxRows() - 1, 1).setNumberFormat('@');
}

/** Riscrive la colonna Importo del Registro come formula Quantita' x Prezzo. */
function formuleImporto(sh, righe) {
  if (righe < 1) return;
  var f = [];
  for (var i = 0; i < righe; i++) f.push(['=F' + (i + 2) + '*H' + (i + 2)]);
  sh.getRange(2, 9, righe, 1).setFormulas(f).setNumberFormat('#,##0.00');
}

/** Crea i fogli che devono esistere. */
function assicuraFogli() {
  ['Scheda', 'Paghe', 'Lavoro'].forEach(function (n) {
    if (!SS.getSheetByName(n)) SS.insertSheet(n);
  });

  /* tipi di lavoro della pagina a interventi: si possono cambiare a mano */
  if (!SS.getSheetByName('Tipi intervento')) {
    var ti = SS.insertSheet('Tipi intervento');
    var righe = [['Tipo di lavoro', 'Attivo']].concat(
      TIPI_PREDEFINITI.map(function (t) { return [t, 'SI']; }));
    ti.getRange(1, 1, righe.length, 2).setValues(righe);
    ti.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#eeeeea');
    ti.setColumnWidth(1, 280); ti.setFrozenRows(1);
  }

  /* a chi hai gia' pagato la busta, mese per mese: la spunta del link master */
  assicuraPagamenti_();
  /* canoni, extra e altri costi: il conto del mese nel link master */
  assicuraConti_();

  /* lavori gia' fatturati, mese per mese: lo spunta il titolare dal cruscotto */
  if (!SS.getSheetByName('Fatture')) {
    var fa = SS.insertSheet('Fatture');
    fa.getRange(1, 1, 1, 4).setValues([['Mese', 'Luogo di lavoro', 'Fatturato', 'Aggiornato il']]);
    fa.getRange(1, 1, 1, 4).setFontWeight('bold').setBackground('#eeeeea');
    fa.setColumnWidth(2, 280); fa.setFrozenRows(1);
  }

  /* colonna Pagina in Dipendenti: vuota = ore del mese, "interventi" = lavori a chiamata */
  var shD = SS.getSheetByName('Dipendenti');
  if (shD && shD.getLastColumn() > 0) {
    colonneDipendenti(shD, ['Pagina', COL_TIMBRA, COL_COD_TIMB, COL_COD_DEP, COL_BON_FISSO]);
  }
  /* colonna Categoria in Commesse: Condominio, Ufficio... (vuota = proposta dal nome) */
  var shC = SS.getSheetByName('Commesse');
  /* le colonne e i fogli delle parti nuove solo se i loro file sono nello script (Fatture.gs, Servizi.gs):
     se ne manca uno, il resto deve funzionare lo stesso */
  var conFatture = typeof COLONNE_CLIENTE !== 'undefined' && typeof TESTA_FATTURE_IN_PIU !== 'undefined';
  if (shC && shC.getLastColumn() > 0) colonneDipendenti(shC, [COL_CATEGORIA, COL_PRINCIPALE].concat(conFatture ? COLONNE_CLIENTE : []));
  /* registro fatture (Fatture.gs) e servizi a calendario (Servizi.gs) */
  var shF = SS.getSheetByName('Fatture');
  if (shF && conFatture) colonneDipendenti(shF, TESTA_FATTURE_IN_PIU);
  if (typeof assicuraServizi_ === 'function') assicuraServizi_();

  /* il deposito: prodotti e movimenti (Deposito.gs) */
  assicuraDeposito_();

  if (!SS.getSheetByName('Festivi')) {
    var f = SS.insertSheet('Festivi');
    f.getRange(1, 1, 1, 2).setValues([['Data', 'Descrizione']]);
    f.getRange(2, 1, 1, 2).setValues([[new Date(new Date().getFullYear(), 8, 21),
                                       'San Matteo - patrono di Salerno']]);
    f.getRange(1, 1, 1, 2).setFontWeight('bold');
    f.getRange(2, 1).setNumberFormat('dd/mm/yyyy');
    f.setFrozenRows(1); f.setColumnWidth(2, 260);
  }
}

/* ============================================================================
   CALENDARIO
   ============================================================================ */

function daEtichettaMese(mese) {
  var p = String(mese).trim().split(/\s+/);
  var i = MESI.indexOf(String(p[0]).toLowerCase());
  var anno = parseInt(p[1], 10);
  if (i < 0 || isNaN(anno)) return null;
  return { mese: i, anno: anno };
}

/** Domenica di Pasqua, serve per sapere quand'e' Pasquetta. */
function pasqua(anno) {
  var a = anno % 19, b = Math.floor(anno / 100), c = anno % 100;
  var d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  var g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  var i = Math.floor(c / 4), k = c % 4;
  var l = (32 + 2 * e + 2 * i - h - k) % 7;
  var m = Math.floor((a + 11 * h + 22 * l) / 451);
  var mm = Math.floor((h + l - 7 * m + 114) / 31);
  var gg = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(anno, mm - 1, gg);
}

/** Feste dell'anno: nazionali, Pasquetta e quelle scritte nel foglio Festivi. */
function festiviDellAnno(anno) {
  var s = {};
  function agg(m, g) { s[m + '-' + g] = true; }
  agg(0, 1); agg(0, 6); agg(3, 25); agg(4, 1); agg(5, 2);
  agg(7, 15); agg(10, 1); agg(11, 8); agg(11, 25); agg(11, 26);
  var p = pasqua(anno);
  var pq = new Date(p.getFullYear(), p.getMonth(), p.getDate() + 1);
  agg(pq.getMonth(), pq.getDate());
  leggi('Festivi').forEach(function (r) {
    var d = r['Data'];
    if (d instanceof Date && d.getFullYear() === anno) agg(d.getMonth(), d.getDate());
  });
  return s;
}

/** Conta i giorni del mese. Il sabato e' feriale: festivi = domeniche e feste. */
function contaGiorni(mese) {
  var p = daEtichettaMese(mese);
  if (!p) return { totali: 0, feriali: 0, festivi: 0 };
  var fest = festiviDellAnno(p.anno);
  var giorni = new Date(p.anno, p.mese + 1, 0).getDate();
  var fer = 0, fes = 0;
  for (var g = 1; g <= giorni; g++) {
    var d = new Date(p.anno, p.mese, g);
    if (d.getDay() === 0 || fest[p.mese + '-' + g]) fes++; else fer++;
  }
  return { totali: giorni, feriali: fer, festivi: fes };
}

/** Traduce "Calcolo automatico" nel numero di giorni corrispondente. */
function quantitaAutomatica(tipo, mese) {
  var c = contaGiorni(mese), t = semplifica(tipo);
  if (t === 'giorni mese') return c.totali;
  if (t === 'giorni feriali') return c.feriali;
  if (t === 'giorni festivi') return c.festivi;
  return null;
}


/* ============================================================================
   RICONOSCIMENTO DELLA PERSONA
   ============================================================================ */

/** Elenco dei dipendenti attivi. */
function dipendentiAttivi() {
  return leggi('Dipendenti')
    .filter(function (d) {
      return String(d['Attivo'] === undefined ? 'SI' : d['Attivo']).toUpperCase().trim() !== 'NO';
    })
    .map(function (d) { return String(d['Nome']).trim(); })
    .filter(function (n) { return n; });
}

/** Capisce chi ha aperto l'app, dal codice scritto nel link personale. */
function trovaDipendente(codice) {
  var dipendenti = leggi('Dipendenti');
  codice = String(codice || '').trim().toUpperCase();
  if (!codice) return null;

  var trovato = null;
  dipendenti.forEach(function (d) {
    if (String(d['Attivo'] === undefined ? 'SI' : d['Attivo']).toUpperCase().trim() === 'NO') return;
    if (String(d['Codice'] || '').trim().toUpperCase() === codice) trovato = d;
  });
  return trovato ? { dip: trovato, tutti: dipendenti } : null;
}

/**
 * Persone che condividono le ore.
 * Se il foglio Dipendenti non ha la colonna Gruppo, ognuno inserisce le sue.
 */
function membriDi(dip, tutti) {
  var gruppo = String(dip['Gruppo'] || '').trim();
  if (!gruppo) return [String(dip['Nome']).trim()];
  return tutti.filter(function (d) { return String(d['Gruppo'] || '').trim() === gruppo; })
              .map(function (d) { return String(d['Nome']).trim(); });
}


/* ============================================================================
   APP WEB
   ============================================================================ */

/**
 * Apre la pagina giusta in base al codice del link:
 *   codice del titolare               -> Cruscotto (vede tutto)
 *   dipendente con Pagina = interventi -> Interventi (lavori a chiamata)
 *   tutti gli altri                    -> Pagina (le ore del mese)
 */
function doGet(e) {
  /* le pagine su GitHub fanno domande con ?azione=... : risponde App.gs */
  if (e && e.parameter && e.parameter.azione) return apiDaGet_(e);

  var id = (e && e.parameter && e.parameter.id) ? String(e.parameter.id).trim() : '';
  var file = 'Pagina', titolo = 'Ore del mese';

  if (id && id === chiaveTitolare()) {
    file = 'Cruscotto'; titolo = 'Cruscotto';
  } else {
    var chi = trovaDipendente(id);
    if (chi && aInterventi_(chi.dip)) {
      /* con l'app su GitHub, il link vecchio porta alla pagina nuova degli
         interventi: quella vecchia qui dentro potrebbe non esserci piu' */
      var nuova = linkInterventi_(chi.dip);
      if (nuova) return paginaPonte_(String(chi.dip['Nome']).trim(), nuova);
      file = 'Interventi'; titolo = 'Interventi';
    }
  }

  var t = HtmlService.createTemplateFromFile(file);
  t.codice = id;
  var out = t.evaluate().setTitle(titolo)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    /* serve per mostrare l'app dentro la pagina con l'icona, su GitHub Pages */
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  /* icona della scheda del browser, se e' stato indicato l'indirizzo dell'immagine */
  var icona = PropertiesService.getScriptProperties().getProperty('urlIcona');
  if (icona) { try { out.setFaviconUrl(icona); } catch (err) {} }
  return out;
}

/** Prepara tutto quello che la schermata deve mostrare a una persona. */
function caricaDati(mese, codice) {
  var chi = trovaDipendente(codice);
  if (!chi) {
    return { errore: 'Non riesco a riconoscerti. Apri il link personale che ti e\' stato ' +
                     'inviato su WhatsApp: e\' diverso per ogni persona.' };
  }

  var io = chi.dip, mio = String(io['Nome']).trim();
  var membri = membriDi(io, chi.tutti);
  mese = normalizzaMese(mese) || mesiDisponibili()[0];

  var assegnazioni = leggi('Assegnazioni').filter(function (a) {
    return membri.indexOf(String(a['Dipendente']).trim()) >= 0;
  });

  /* --- quello che risulta gia' registrato per questo mese --- */
  var salvate = {}, statoMese = 'Nuovo', nota = '';

  /* importi dei fissi gia' scritti nel Registro per questo mese: se li hai
     corretti (Scheda o link master), l'app deve mostrare il valore corretto */
  var fissiRegistro = {};

  leggi('Registro').forEach(function (r) {
    if (normalizzaMese(r['Mese']) !== mese) return;
    if (String(r['Dipendente']).trim() !== mio) return;

    var u = String(r['Unità']).trim();
    var stato = String(r['Stato']).trim();
    /* le righe scritte dall'ufficio non vogliono dire che il dipendente ha inviato */
    var contaPerStato = !rigaDellUfficio(r);

    if (tecnica(u)) {
      if (semplifica(u) === 'nota') nota = String(r['Note'] || '');
      if (contaPerStato && (stato === 'Inviato' || stato === 'Corretto')) statoMese = stato;
      return;
    }
    if (stato === 'Riservato') return;   /* non deve arrivare al dipendente */

    var k = String(r['Commessa']).trim() + '|' + String(r['Voce']).trim();
    salvate[k] = {
      q: Number(r['Quantità']) || 0,
      t: Number(r['Tariffa']) || 0,
      u: u,
      imp: euro(r['Importo']),
      note: String(r['Note'] || ''),
      nuovo: String(r['Nuovo']).toUpperCase() === 'SI',
      corretta: stato === 'Corretto',
      automatico: stato === 'Automatico'
    };
    fissiRegistro[k] = euro(r['Importo']) || euro((Number(r['Quantità']) || 0) * (Number(r['Tariffa']) || 0));

    if (!contaPerStato) return;
    if (stato === 'Inviato' || stato === 'Corretto') statoMese = stato;
    else if (stato === 'Bozza' && statoMese === 'Nuovo') statoMese = 'Bozza';
  });

  /* --- voci da mostrare --- */
  var mappa = {}, ordine = [], fissi = [], chiaviFisse = {};

  assegnazioni.forEach(function (a) {
    var chiIns = String(a['Inserito da']).trim();
    if (chiIns === 'Riservato') return;

    var commessa = String(a['Commessa']).trim();
    var voce = String(a['Voce']).trim();
    var persona = String(a['Dipendente']).trim();

    /* compensi fissi: si mostrano solo come promemoria in alto */
    if (chiIns === 'Sistema') {
      if (persona !== mio) return;
      var kf = commessa + '|' + voce;
      chiaviFisse[kf] = true;
      var importo = (fissiRegistro[kf] !== undefined) ? fissiRegistro[kf]
                                                      : euro(a['Fisso mensile']);
      fissi.push({ commessa: commessa, importo: importo });
      return;
    }

    if (eSpesa(voce)) return;              /* le spese: una voce sola, qui sotto */

    var k = commessa + '|' + voce;
    if (!mappa[k]) {
      mappa[k] = { commessa: commessa, voce: voce, unita: String(a['Unità']).trim(),
                   auto: String(a['Calcolo automatico'] || '').trim(), tariffe: {} };
      ordine.push(k);
    }
    mappa[k].tariffe[persona] = euro(a['Tariffa']);
  });

  /* la voce Spese, uguale per tutti: si scrive l'importo e cosa si e' comprato */
  var kSpesa = SPESA_UNICA.commessa + '|' + SPESA_UNICA.voce;
  mappa[kSpesa] = { commessa: SPESA_UNICA.commessa, voce: SPESA_UNICA.voce, unita: SPESA_UNICA.unita,
                    auto: '', tariffe: {} };
  mappa[kSpesa].tariffe[mio] = 1;
  ordine.push(kSpesa);

  var righe = ordine.map(function (k) {
    var m = mappa[k];
    var altri = Object.keys(m.tariffe).filter(function (p) { return p !== mio; });
    var tariffa = (m.tariffe[mio] !== undefined) ? m.tariffe[mio] : m.tariffe[altri[0]];
    var pre = salvate[k];
    var qAuto = m.auto ? quantitaAutomatica(m.auto, mese) : null;

    /* per le voci a casella unica: il valore solo se e' gia' salvato in
       questo mese. Il prezzo di Assegnazioni NON si scrive nella casella:
       finirebbe salvato anche nei mesi in cui il lavoro non c'e' stato
       (un lavoro a importo del mese prima si ripresentava gia' pagato).
       Si mostra solo come promemoria, "di solito 50,00 €". */
    var valore = '', solito = '';
    if (!aOre(m.unita) || eSpesa(m.voce)) {
      if (pre) valore = euro(pre.imp || (pre.q * pre.t));
      else if (tariffa && tariffa !== 1 && !eSpesa(m.voce)) solito = euro(tariffa);
    }

    return {
      commessa: m.commessa,
      voce: m.voce,
      unita: m.unita,
      tariffa: pre ? pre.t : tariffa,
      quantita: pre ? pre.q : (qAuto !== null ? qAuto : ''),
      valore: valore,
      solito: solito,
      note: pre ? pre.note : '',
      auto: (qAuto !== null) ? qAuto : '',
      autoTipo: m.auto,
      soloDi: (m.tariffe[mio] === undefined) ? altri.join(', ') : '',
      /* corretta dall'ufficio: il dipendente la vede ma non la cambia piu' */
      corretta: !!(pre && pre.corretta)
    };
  });

  /* Le voci del Registro che non sono in Assegnazioni: quelle aggiunte o
     corrette dall'ufficio (link master, Scheda) e quelle di un lavoro tolto
     da Assegnazioni a mese iniziato. Senza queste il dipendente non le
     vedrebbe, e salvando cancellerebbe le sue. */
  Object.keys(salvate).forEach(function (k) {
    var s = salvate[k];
    if (mappa[k] || chiaviFisse[k] || s.automatico) return;
    if (s.nuovo && !s.corretta) return;          /* lavori nuovi suoi: sotto, modificabili */
    var commessa = k.slice(0, k.indexOf('|')), voce = k.slice(k.indexOf('|') + 1);
    righe.push({
      commessa: commessa, voce: voce, unita: s.u, tariffa: s.t, quantita: s.q,
      valore: (!aOre(s.u) || eSpesa(voce)) ? euro(s.imp || (s.q * s.t)) : '',
      note: s.note, auto: '', autoTipo: '', soloDi: '', corretta: s.corretta
    });
  });

  /* lavori nuovi gia' dichiarati in un salvataggio precedente */
  var extra = [];
  Object.keys(salvate).forEach(function (k) {
    if (!salvate[k].nuovo || mappa[k] || salvate[k].corretta) return;
    var p = k.split('|'), s = salvate[k];
    extra.push({ commessa: p[0], unita: s.u,
                 quantita: aOre(s.u) ? s.q : euro(s.imp || (s.q * s.t)),
                 tariffa: s.t });
  });

  return {
    nome: mio,
    gruppo: membri.filter(function (m) { return m !== mio; }).join(', '),
    mese: mese,
    mesi: mesiDisponibili(),
    stato: statoMese,
    fissi: fissi,
    righe: righe,
    extra: extra,
    nota: nota,
    commesse: elencoCommesse(true)
  };
}

/**
 * Registra quello che il dipendente ha inserito.
 * Sostituisce le righe del mese che aveva mandato lui, ma lascia intatte
 * quelle generate dal sistema e quelle che hai corretto a mano tu.
 */
function salvaMese(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    var chi = trovaDipendente(payload.codice);
    if (!chi) throw new Error('Non riesco a riconoscerti. Riapri il tuo link personale.');

    var mio = String(chi.dip['Nome']).trim();
    var membri = membriDi(chi.dip, chi.tutti);
    var mese = normalizzaMese(payload.mese);
    var stato = payload.invia ? 'Inviato' : 'Bozza';

    /* Controllo di sicurezza: se qualcuno tiene la pagina aperta da giorni,
       la sua tendina potrebbe proporre un mese non piu' ammesso. */
    if (mesiDisponibili().indexOf(mese) < 0) {
      throw new Error('Il mese ' + mese + ' non e\' ancora aperto. ' +
                      'Ricarica la pagina e scegli il mese giusto.');
    }

    var assegnazioni = leggi('Assegnazioni');
    function tariffaDi(persona, commessa, voce) {
      var t = null;
      assegnazioni.forEach(function (a) {
        if (String(a['Dipendente']).trim() === persona &&
            String(a['Commessa']).trim() === commessa &&
            String(a['Voce']).trim() === voce) t = euro(a['Tariffa']);
      });
      return t;
    }

    var sh = SS.getSheetByName('Registro');
    var dati = sh.getDataRange().getValues();
    var testa = dati[0], tenute = [testa];

    for (var i = 1; i < dati.length; i++) {
      var r = dati[i].slice();
      if (String(r[2]).trim() === '') continue;
      r[1] = normalizzaMese(r[1]);
      var s = String(r[10]).trim();

      /* mai toccare: fissi, riservate e le righe corrette a mano */
      var protetta = (s === 'Automatico' || s === 'Riservato' || s === 'Corretto' ||
                      s === 'Da prezzare');
      /* chi lavora in coppia condivide le ore, non le spese: quelle della
         collega restano sue */
      var daSostituire = (r[1] === mese) &&
                         (membri.indexOf(String(r[2]).trim()) >= 0) && !protetta &&
                         (!eSpesa(r[4]) || String(r[2]).trim() === mio);
      if (!daSostituire) tenute.push(r);
    }

    var gia = {};
    tenute.forEach(function (r) {
      if (r[1] === mese) {
        gia[String(r[2]).trim() + '|' + String(r[3]).trim() + '|' + String(r[4]).trim()] = true;
      }
    });

    var ora = new Date();

    /* I compensi fissi della persona (e della collega, se lavorano in coppia)
       vanno nel Registro anche se "Prepara il mese" non e' stato lanciato.
       Senza questo il totale mostrato dopo l'invio, e le Paghe, non
       comprenderebbero i fissi. Quelli gia' presenti non vengono toccati. */
    righeFisse(mese, membri, gia, ora).forEach(function (r) { tenute.push(r); });

    (payload.righe || []).forEach(function (v) {
      var q = Number(v.quantita);
      if (!q) return;

      membri.forEach(function (persona) {
        if (gia[persona + '|' + v.commessa + '|' + v.voce]) return;
        if (eSpesa(v.voce) && persona !== mio) return;     /* la spesa e' di chi l'ha fatta */

        var t;
        if (persona === mio || v.nuovo || !aOre(v.unita)) t = Number(v.tariffa);
        else t = tariffaDi(persona, v.commessa, v.voce);
        if (t === null || t === undefined || isNaN(t)) return;

        tenute.push([ora, mese, persona, v.commessa, v.voce, q, v.unita || 'ore',
                     t, euro(q * t), v.nuovo ? 'SI' : 'No',
                     v.nuovo ? 'Da approvare' : stato, v.note || '', mio]);
      });
    });

    var nota = String(payload.nota || '').trim();
    if (nota) {
      tenute.push([ora, mese, mio, '(nota)', 'Nota del mese', 0, 'nota', 0, 0,
                   'No', stato, nota, mio]);
    }

    /* Segno dell'invio: serve a chi ha solo compensi fissi, altrimenti il mese
       resterebbe "Nuovo" e non risulterebbe mai chiuso. */
    if (payload.invia) {
      tenute.push([ora, mese, mio, '(nota)', 'Invio confermato', 0, 'invio', 0, 0,
                   'No', 'Inviato', '', mio]);
    }

    sh.clear();
    colonnaMeseTesto(sh, 2);
    sh.getRange(1, 1, tenute.length, testa.length).setValues(tenute);
    formuleImporto(sh, tenute.length - 1);
    sh.setFrozenRows(1);

    /* totale da mostrare nel messaggio finale, compresi i compensi fissi */
    var totale = 0;
    tenute.forEach(function (r, idx) {
      if (idx === 0) return;
      if (r[1] !== mese || String(r[2]).trim() !== mio) return;
      if (tecnica(r[6]) || String(r[10]).trim() === 'Riservato') return;
      totale += (Number(r[5]) || 0) * (Number(r[7]) || 0);
    });

    return { ok: true, totale: euro(totale) };

  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}


/* ============================================================================
   PAGINA A INTERVENTI — per chi lavora a chiamata (disinfestazioni, giardini)
   ============================================================================

   Chi ha "interventi" nella colonna Pagina di Dipendenti, aprendo il suo
   link non vede le ore del mese ma una pagina dove registra un intervento
   alla volta: tipo di lavoro, data, luogo, informazioni, note e, se lo sa,
   il pagamento.

   Ogni intervento diventa una riga del Registro, cosi' finisce da solo in
   Scheda, Paghe, Lavoro, cruscotto e file del titolare:
     Commessa = luogo        Voce = tipo + data, es. "Pulizia divano — 12/10/2026"
     Quantita' = 1           Prezzo = pagamento (0 se non lo sa)
     Stato = Inviato, oppure "Da prezzare" se il pagamento e' vuoto.
   Il pagamento mancante lo metti tu dalla Scheda, colonna Prezzo.
   ============================================================================ */

var TIPI_PREDEFINITI = ['Pulizia divano', 'Disinfestazione', 'Pulizia fine cantiere',
                        'Pulizia normale', 'Cambio veleno e nuove trappole', 'Extra'];

/** Tipi di lavoro attivi, letti dal foglio "Tipi intervento". */
function tipiIntervento() {
  var out = [];
  leggi('Tipi intervento').forEach(function (t) {
    var n = String(t['Tipo di lavoro'] || '').trim();
    if (!n || String(t['Attivo'] || 'SI').toUpperCase().trim() === 'NO') return;
    if (out.indexOf(n) < 0) out.push(n);
  });
  return out.length ? out : TIPI_PREDEFINITI.slice();
}

/** Mesi su cui si possono registrare interventi: quelli aperti piu' il mese in corso.
    Qui la data e' scritta per esteso, quindi il blocco del 10 non serve. */
function mesiInterventi() {
  var m = mesiDisponibili().slice();
  var c = meseCorrente();
  if (m.indexOf(c) < 0) m.unshift(c);
  return m;
}

function due(n) { return ('0' + n).slice(-2); }
function dataItaliana(d) { return due(d.getDate()) + '/' + due(d.getMonth() + 1) + '/' + d.getFullYear(); }

/** Ricava la data scritta in fondo alla voce: "Pulizia divano — 12/10/2026" -> 20261012. */
function ordineData(voce) {
  var m = String(voce).match(/(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? Number(m[3] + m[2] + m[1]) : 0;
}

/** Tutti i luoghi conosciuti: quelli del foglio Commesse piu' quelli scritti nel Registro. */
function luoghiConosciuti() {
  var out = elencoCommesse(true);
  leggi('Registro').forEach(function (r) {
    var c = String(r['Commessa'] || '').trim();
    if (c && c.charAt(0) !== '(' && out.indexOf(c) < 0) out.push(c);
  });
  out.sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; });
  return out;
}

/** Prepara la pagina a interventi: elenco del mese, tipi di lavoro, luoghi. */
function caricaInterventi(codice, mese) {
  var chi = trovaDipendente(codice);
  if (!chi) {
    return { errore: 'Non riesco a riconoscerti. Apri il link personale che ti e\' stato ' +
                     'inviato su WhatsApp: e\' diverso per ogni persona.' };
  }
  var nome = String(chi.dip['Nome']).trim();
  var mesi = mesiInterventi();
  mese = normalizzaMese(mese) || mesi[0];

  var elenco = [], totale = 0, daPrezzare = 0;
  leggi('Registro').forEach(function (r) {
    if (String(r['Dipendente']).trim() !== nome) return;
    if (normalizzaMese(r['Mese']) !== mese) return;
    var stato = String(r['Stato']).trim();
    if (tecnica(r['Unità']) || stato === 'Automatico' || stato === 'Riservato') return;

    var importo = euro(r['Importo']);
    if (stato === 'Da prezzare') daPrezzare++; else totale += importo;
    elenco.push({
      luogo: String(r['Commessa']).trim(),
      voce: String(r['Voce']).trim(),
      importo: importo,
      note: String(r['Note'] || ''),
      stato: stato,
      /* una volta controllato da te, il dipendente non lo puo' piu' cancellare */
      cancellabile: stato !== 'Corretto'
    });
  });
  elenco.sort(function (a, b) { return ordineData(b.voce) - ordineData(a.voce); });

  var oggi = new Date();
  return {
    nome: nome,
    mese: mese,
    mesi: mesi,
    tipi: tipiIntervento(),
    luoghi: luoghiConosciuti(),
    elenco: elenco,
    totale: euro(totale),
    daPrezzare: daPrezzare,
    oggi: oggi.getFullYear() + '-' + due(oggi.getMonth() + 1) + '-' + due(oggi.getDate())
  };
}

/** Registra un intervento nel Registro. */
function salvaIntervento(p) {
  var chi = trovaDipendente(p.codice);
  if (!chi) throw new Error('Non riesco a riconoscerti. Riapri il tuo link personale.');
  var nome = String(chi.dip['Nome']).trim();

  /* --- controlli --- */
  var tipo = String(p.tipo || '').trim();
  var luogo = String(p.luogo || '').trim().replace(/\s+/g, ' ');
  if (!tipo) throw new Error('Scegli il tipo di lavoro.');
  if (!luogo) throw new Error('Scrivi dove hai lavorato.');

  var m = String(p.data || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error('Scegli la data dell\'intervento.');
  var data = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var domani = new Date(); domani.setHours(24, 0, 0, 0);
  if (data >= domani) throw new Error('La data non puo\' essere nel futuro.');

  var mese = etichettaMese(data);
  if (mesiInterventi().indexOf(mese) < 0) {
    throw new Error('Il mese di ' + mese + ' e\' gia\' chiuso. Per un intervento cosi\' ' +
                    'vecchio avvisa l\'ufficio.');
  }

  var pagamento = String(p.pagamento == null ? '' : p.pagamento).replace(',', '.').trim();
  var importo = pagamento === '' ? 0 : euro(pagamento);
  if (pagamento !== '' && !(importo > 0)) throw new Error('Il pagamento deve essere un numero.');

  var info = String(p.info || '').trim();
  var nota = String(p.note || '').trim();
  var testo = [info, nota ? 'Nota: ' + nota : ''].filter(function (x) { return x; }).join(' — ');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = SS.getSheetByName('Registro');
    var dati = sh.getDataRange().getValues();

    /* la voce deve essere unica per persona, mese e luogo: se lo stesso giorno
       fa due volte lo stesso lavoro nello stesso posto, aggiungo (2), (3)... */
    var base = tipo + ' — ' + dataItaliana(data), voce = base, n = 1;
    function esiste(v) {
      for (var i = 1; i < dati.length; i++) {
        if (normalizzaMese(dati[i][1]) === mese && String(dati[i][2]).trim() === nome &&
            String(dati[i][3]).trim() === luogo && String(dati[i][4]).trim() === v) return true;
      }
      return false;
    }
    while (esiste(voce)) { n++; voce = base + ' (' + n + ')'; }

    var riga = sh.getLastRow() + 1;
    sh.getRange(riga, 2).setNumberFormat('@');
    sh.getRange(riga, 1, 1, 13).setValues([[new Date(), mese, nome, luogo, voce, 1,
      'importo in €', importo, importo, 'No', importo ? 'Inviato' : 'Da prezzare', testo, nome]]);
    sh.getRange(riga, 9).setFormula('=F' + riga + '*H' + riga);
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }

  var r = caricaInterventi(p.codice, mese);
  r.messaggio = 'Intervento salvato: ' + voce + (importo ? '' : ' (pagamento da inserire in ufficio)');
  return r;
}

/** Cancella un intervento, purche' non sia gia' stato controllato in ufficio. */
function eliminaIntervento(p) {
  var chi = trovaDipendente(p.codice);
  if (!chi) throw new Error('Non riesco a riconoscerti. Riapri il tuo link personale.');
  var nome = String(chi.dip['Nome']).trim();
  var mese = normalizzaMese(p.mese);

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = SS.getSheetByName('Registro');
    var dati = sh.getDataRange().getValues();
    for (var i = 1; i < dati.length; i++) {
      if (normalizzaMese(dati[i][1]) === mese && String(dati[i][2]).trim() === nome &&
          String(dati[i][3]).trim() === p.luogo && String(dati[i][4]).trim() === p.voce) {
        if (String(dati[i][10]).trim() === 'Corretto') {
          throw new Error('Questo intervento e\' gia\' stato controllato in ufficio: ' +
                          'per cambiarlo avvisa l\'ufficio.');
        }
        sh.deleteRow(i + 1);
        break;
      }
    }
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return caricaInterventi(p.codice, mese);
}


/* ============================================================================
   FATTURE — quali lavori sono gia' stati fatturati, mese per mese
   ============================================================================ */

/** Tutti i lavori fatturati, mese per mese: { "ottobre 2026": { "Compensati Sud": "05/11/2026" } } */
function fattureTutte_() {
  var out = {};
  leggi('Fatture').forEach(function (f) {
    var m = normalizzaMese(f['Mese']);
    if (!m || !numeroMese(m)) return;
    /* anche una spunta tolta dice che in quel mese la spunta si usava (vedi mesiArretrati_) */
    out[m] = out[m] || {};
    if (String(f['Fatturato']).toUpperCase().trim() !== 'SI') return;
    if (String(f['Servizio'] || '').trim()) return;     /* le fatture dei servizi (Fatture.gs) sono a parte */
    var d = f['Aggiornato il'];
    out[m][String(f['Luogo di lavoro']).trim()] = (d instanceof Date) ? dataItaliana(d) : String(d || '');
  });
  return out;
}

/** Lavori fatturati in un mese: { "Compensati Sud": "05/10/2026", ... } */
function statoFatture(mese) { return fattureTutte_()[mese] || {}; }

/*
 * I mesi prima di "mese" in cui cercare le fatture dimenticate.
 * Al massimo MESI_ARRETRATI, e mai prima del primo mese in cui avete usato
 * la spunta: prima la spunta non c'era, e sembrerebbero tutti da fatturare.
 */
var MESI_ARRETRATI = 6;

function mesiArretrati_(mese, tutte) {
  var inizio = 0;
  Object.keys(tutte).forEach(function (m) {
    var n = numeroMese(m);
    if (n && (!inizio || n < inizio)) inizio = n;
  });
  var p = daEtichettaMese(mese), out = [];
  if (!p || !inizio) return out;
  for (var i = 1; i <= MESI_ARRETRATI; i++) {
    var m = etichettaMese(new Date(p.anno, p.mese - i, 1));
    if (numeroMese(m) < inizio) break;
    out.push(m);
  }
  return out;
}

/** Il costo di una riga del Registro di un mese passato, per lavoro (serve alle fatture arretrate). */
function costoArretrato_(prima, m, r, gruppi) {
  var luogo = String(r['Commessa']).trim(), stato = String(r['Stato']).trim();
  if (!luogo || luogo === '(voci generali)' || stato === 'Riservato' || tecnica(semplifica(r['Unità']))) return;
  var importo = euro(r['Importo']) || euro((Number(r['Quantità']) || 0) * euro(r['Tariffa']));
  if (!importo && stato !== 'Da prezzare') return;
  var g = (gruppi && gruppi[luogo]) || luogo;
  var x = prima[g] || (prima[g] = {});
  var y = x[m] || (x[m] = { costo: 0, sedi: {} });
  y.costo = euro(y.costo + importo);
  y.sedi[luogo] = true;
}

/**
 * Segna o toglie il "fatturato" di un lavoro in un mese. Lo usa il master.
 * "altri" sono altri mesi dello stesso lavoro da segnare insieme
 * (una fattura di due mesi): ricevono lo stesso valore.
 */
function segnaFatturato(chiave, mese, luogo, fatturato, altri, dettagli) {
  controllaTitolare(chiave);
  dettagli = dettagli || {};
  luogo = String(luogo || '').trim();
  var mesi = [normalizzaMese(mese)];
  (Array.isArray(altri) ? altri : []).slice(0, 12).forEach(function (m) {
    m = normalizzaMese(m);
    if (m && numeroMese(m) && mesi.indexOf(m) < 0) mesi.push(m);
  });
  if (!luogo || !numeroMese(mesi[0])) throw new Error('Lavoro o mese non valido.');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = assicuraFatture_();
    var dati = sh.getDataRange().getValues();
    var valore = fatturato ? 'SI' : 'NO', adesso = new Date();
    var testa = dati[0].map(function (x) { return String(x).trim(); });
    var iServ = testa.indexOf('Servizio');
    var diPulizia = function (r) { return iServ < 0 || !String(r[iServ] || '').trim(); };
    /* numero, documento e importo (facoltativi); togliendo la spunta si svuotano */
    var campi = fatturato ? {
      'Numero': String(dettagli.numero || '').trim().slice(0, 30),
      'Documento': DOCUMENTI.indexOf(dettagli.documento) >= 0 ? dettagli.documento : 'Fattura',
      'Emessa il': giorno_(adesso), 'Pagata': 'NO', 'Pagata il': ''
    } : { 'Numero': '', 'Importo': '', 'Documento': '', 'Emessa il': '', 'Pagata': '', 'Pagata il': '' };
    var scriviCampi = function (riga, m) {
      var c = {};
      Object.keys(campi).forEach(function (k) { c[k] = campi[k]; });
      if (fatturato && dettagli.importi && dettagli.importi[m] !== undefined && numeroOVuoto_(dettagli.importi[m]) !== null) {
        c['Importo'] = euro(dettagli.importi[m]);
      }
      Object.keys(c).forEach(function (k) {
        var j = testa.indexOf(k);
        if (j >= 0) sh.getRange(riga, j + 1).setValue(c[k]);
      });
    };
    /* un lavoro con piu' sedi risulta fatturato anche con tutte le sedi spuntate
       (i mesi di prima): togliendo la spunta si tolgono anche quelle */
    if (!fatturato) {
      var gr = gruppiLavori_(), sedi = {};
      Object.keys(gr).forEach(function (n) { if (gr[n] === luogo) sedi[n] = true; });
      for (var j = 1; j < dati.length; j++) {
        if (sedi[String(dati[j][1]).trim()] && mesi.indexOf(normalizzaMese(dati[j][0])) >= 0 &&
            String(dati[j][2]).toUpperCase().trim() === 'SI' && diPulizia(dati[j])) {
          sh.getRange(j + 1, 3, 1, 2).setValues([['NO', adesso]]);
          scriviCampi(j + 1, normalizzaMese(dati[j][0]));
        }
      }
    }
    mesi.forEach(function (m) {
      for (var i = 1; i < dati.length; i++) {
        if (normalizzaMese(dati[i][0]) === m && String(dati[i][1]).trim() === luogo && diPulizia(dati[i])) {
          sh.getRange(i + 1, 3, 1, 2).setValues([[valore, adesso]]);
          scriviCampi(i + 1, m);
          return;
        }
      }
      var riga = sh.getLastRow() + 1;
      sh.getRange(riga, 1).setNumberFormat('@');
      sh.getRange(riga, 1, 1, 4).setValues([[m, luogo, valore, adesso]]);
      sh.getRange(riga, 4).setNumberFormat('dd/mm/yyyy hh:mm');
      scriviCampi(riga, m);
      dati.push([m, luogo, valore, adesso]);
    });
    return { ok: true, mesi: mesi };
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}


/* ============================================================================
   PAGAMENTI — a chi hai gia' pagato la busta, mese per mese
   La spunta "pagato" accanto a ogni dipendente nel link master. Si scrive nel
   foglio Pagamenti con l'importo di quel momento: se dopo il netto cambia
   (una correzione, una spesa arrivata tardi), il master lo segnala.
   ============================================================================ */

var FOGLIO_PAGAMENTI = 'Pagamenti';
var TESTA_PAGAMENTI = ['Mese', 'Dipendente', 'Pagato', 'Aggiornato il', 'Importo pagato'];

function assicuraPagamenti_() {
  var sh = SS.getSheetByName(FOGLIO_PAGAMENTI);
  if (sh) return sh;
  sh = SS.insertSheet(FOGLIO_PAGAMENTI);
  sh.getRange(1, 1, 1, TESTA_PAGAMENTI.length).setValues([TESTA_PAGAMENTI])
    .setFontWeight('bold').setBackground('#eeeeea');
  sh.setColumnWidth(2, 200); sh.setFrozenRows(1);
  dimenticaLetture_();
  return sh;
}

/** Chi e' gia' stato pagato in un mese: { "Anna Rossi": { il: "05/11/2026", importo: 350 } } */
function statoPagamenti(mese) {
  var out = {};
  leggi(FOGLIO_PAGAMENTI).forEach(function (f) {
    if (normalizzaMese(f['Mese']) !== mese) return;
    if (String(f['Pagato']).toUpperCase().trim() !== 'SI') return;
    var d = f['Aggiornato il'];
    out[String(f['Dipendente']).trim()] = {
      il: (d instanceof Date) ? dataItaliana(d) : String(d || ''),
      importo: f['Importo pagato'] === '' || f['Importo pagato'] == null ? null : euro(f['Importo pagato'])
    };
  });
  return out;
}

/** Segna o toglie il "pagato" di una persona in un mese (link master). */
function segnaPagato(chiave, mese, nome, pagato, importo) {
  controllaTitolare(chiave);
  mese = normalizzaMese(mese);
  nome = String(nome || '').trim();
  if (!mese || !nome) throw new Error('Manca il mese o la persona.');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = assicuraPagamenti_();
    var dati = sh.getDataRange().getValues();
    var valori = [pagato ? 'SI' : 'NO', new Date(), pagato ? euro(importo) : ''];
    for (var i = 1; i < dati.length; i++) {
      if (normalizzaMese(dati[i][0]) === mese && String(dati[i][1]).trim() === nome) {
        sh.getRange(i + 1, 3, 1, 3).setValues([valori]);
        return { ok: true, il: dataItaliana(new Date()) };
      }
    }
    var riga = sh.getLastRow() + 1;
    sh.getRange(riga, 1).setNumberFormat('@');
    sh.getRange(riga, 1, 1, 5).setValues([[mese, nome].concat(valori)]);
    sh.getRange(riga, 4).setNumberFormat('dd/mm/yyyy hh:mm');
    sh.getRange(riga, 5).setNumberFormat('#,##0.00');
    return { ok: true, il: dataItaliana(new Date()) };
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}


/* ============================================================================
   CONTI DEL MESE — incassi, costi e guadagno (link master, scheda Lavori)

   Foglio "Conti", una riga per cosa (importi IVA esclusa):
     Canone  quanto paga il cliente ogni mese per un lavoro, DA quel mese in
             poi. Quando cambia si aggiunge una riga nuova: i mesi prima
             restano com'erano. 0 = lavoro che non si fa pagare.
     Extra   un incasso in piu' su un lavoro, solo in quel mese
             (smaltimento, trappole...). Puo' essere negativo (uno sconto).
     Costo   un costo del mese che non e' un dipendente (F24, consulente...).
   Guadagno = incassi - quello che va ai dipendenti - altri costi.
   ============================================================================ */

var FOGLIO_CONTI = 'Conti';
var TESTA_CONTI = ['Mese', 'Tipo', 'Lavoro', 'Descrizione', 'Importo', 'Aggiornato il', 'ID'];

function assicuraConti_() {
  var sh = SS.getSheetByName(FOGLIO_CONTI);
  if (sh) return sh;
  sh = SS.insertSheet(FOGLIO_CONTI);
  sh.getRange(1, 1, 1, TESTA_CONTI.length).setValues([TESTA_CONTI]).setFontWeight('bold').setBackground('#eeeeea');
  sh.getRange(1, 1).setNote('Per i canoni: il mese da cui vale');
  sh.setColumnWidth(3, 230); sh.setColumnWidth(4, 230); sh.setFrozenRows(1);
  dimenticaLetture_();
  return sh;
}

/** Canoni in vigore, extra e altri costi di un mese. */
function contiDelMese_(mese) {
  var n = numeroMese(mese);
  var canoni = {}, extra = {}, costi = [];
  leggi(FOGLIO_CONTI).forEach(function (r) {
    var m = normalizzaMese(r['Mese']), nm = numeroMese(m);
    if (!nm) return;
    var tipo = semplifica(r['Tipo']), lavoro = String(r['Lavoro'] || '').trim();
    var imp = euro(r['Importo']);
    if (tipo === 'canone') {
      if (!lavoro || nm > n) return;
      var c = canoni[lavoro];
      if (!c || nm >= c.n) canoni[lavoro] = { n: nm, canone: imp, dal: m };   /* vale l'ultimo */
    } else if (nm === n) {
      var x = { id: String(r['ID'] || ''), descrizione: String(r['Descrizione'] || '').trim(), importo: imp };
      if (tipo === 'extra' && lavoro) (extra[lavoro] = extra[lavoro] || []).push(x);
      else if (tipo === 'costo') costi.push(x);
    }
  });
  return { canoni: canoni, extra: extra, costi: costi };
}

/** Tutti i lavori attivi con il loro canone del mese: la tabella "Scrivi i canoni". */
function listaCanoni(chiave, mese) {
  controllaTitolare(chiave);
  mese = normalizzaMese(mese) || mesiDisponibili()[0];
  var conti = contiDelMese_(mese);
  var nomi = elencoCommesse(true), cat = categorieLavori_();
  var gruppi = gruppiLavori_(), sediDi = sediDeiGruppi_(gruppi), diretti = {};
  leggi('Commesse').forEach(function (c) {
    var n = String(c['Nome'] || '').trim();
    if (n && diretti[n] === undefined) diretti[n] = String(c[COL_PRINCIPALE] || '').trim();
  });
  Object.keys(conti.canoni).forEach(function (n) { if (nomi.indexOf(n) < 0 && conti.canoni[n].canone) nomi.push(n); });
  /* i lavori principali che non sono una commessa (es. "Banca Montepruno"): per il loro canone */
  Object.keys(sediDi).forEach(function (g) { if (nomi.indexOf(g) < 0) nomi.push(g); });
  nomi.sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; });
  var categorie = CATEGORIE.slice();
  Object.keys(cat).forEach(function (n) { if (categorie.indexOf(cat[n].categoria) < 0) categorie.push(cat[n].categoria); });
  return {
    mese: mese,
    categorie: categorie,
    lavori: nomi.map(function (n) {
      var c = conti.canoni[n], g = cat[n] || { categoria: categoriaDi_(n, ''), proposta: true };
      return { lavoro: n, canone: c ? c.canone : null, dal: c ? c.dal : '',
               categoria: cat[n] ? g.categoria : categoriaGruppo_(n, cat, sediDi), proposta: g.proposta, inCommesse: !!cat[n],
               principale: diretti[n] || '', sedi: sediDi[n] || [] };
    })
  };
}

/* ---- categorie dei lavori (colonna Categoria di Commesse) ----
   Servono a guardare solo i condomini, o solo gli uffici. Se la casella e'
   vuota, la categoria si propone dal nome ("Condominio...", "Parco..."):
   basta correggere quelle sbagliate dal link master (Scrivi i canoni). */
var COL_CATEGORIA = 'Categoria';
var CATEGORIE = ['Condominio', 'Ufficio', 'Azienda', 'Privato', 'Altro', 'Servizio'];
/* "Servizio": deposito, spese generali e simili. Non si fatturano, non hanno
   canone e non entrano nei margini: nel conto del mese stanno tra le spese di
   servizio, insieme a F24, consulente e gli altri pagamenti. */
var SERVIZIO = 'Servizio';

function categoriaDi_(nome, scritta) {
  var c = String(scritta || '').trim();
  if (c) {
    var nota = CATEGORIE.filter(function (x) { return semplifica(x) === semplifica(c); })[0];
    return nota || c;
  }
  if (/^\(|^deposito\b|magazzin|^spese\b/i.test(nome)) return SERVIZIO;
  if (/condomin|^cond\b|parco|residen|palazz|complesso|villaggio/i.test(nome)) return 'Condominio';
  if (/uffic|^uff\b|studio|banca|agenzia/i.test(nome)) return 'Ufficio';
  if (/^app\b|appartament/i.test(nome)) return 'Privato';
  return 'Altro';
}

/** { "Parco Rota": { categoria: "Condominio", proposta: true }, ... } */
function categorieLavori_() {
  var out = {};
  leggi('Commesse').forEach(function (c) {
    var n = String(c['Nome'] || '').trim();
    if (!n || out[n]) return;
    var scritta = String(c[COL_CATEGORIA] || '').trim();
    /* le "voci di servizio" di Commesse sono servizio anche senza categoria scritta */
    if (!scritta && semplifica(c['Tipo']) === 'voce di servizio') { out[n] = { categoria: SERVIZIO, proposta: true }; return; }
    out[n] = { categoria: categoriaDi_(n, scritta), proposta: !scritta };
  });
  return out;
}

/** Scrive le categorie in Commesse (aggiunge la colonna se manca). Torna quante ne ha scritte. */
function scriviCategorie_(lista) { return scriviInCommesse_(lista, COL_CATEGORIA, 'categoria'); }

/** Scrive il lavoro principale delle sedi in Commesse (vuoto = lavoro a se'). */
function scriviPrincipali_(lista) {
  (lista || []).forEach(function (x) {
    if (x && semplifica(x.principale) === semplifica(x.lavoro)) x.principale = '';
  });
  return scriviInCommesse_(lista, COL_PRINCIPALE, 'principale');
}

function scriviInCommesse_(lista, colonna, campo) {
  if (!lista || !lista.length) return 0;
  var sh = SS.getSheetByName('Commesse');
  if (!sh || sh.getLastRow() < 2) return 0;
  var pos = colonneDipendenti(sh, [colonna]);
  var col = pos[colonna], iNome = (pos['Nome'] || 2) - 1;
  var nomi = sh.getRange(2, 1, sh.getLastRow() - 1, iNome + 1).getValues();
  var scritte = 0;
  lista.forEach(function (x) {
    var lavoro = String(x && x.lavoro || '').trim(), v = String(x && x[campo] || '').trim().slice(0, 60);
    if (!lavoro) return;
    for (var i = 0; i < nomi.length; i++) {
      if (String(nomi[i][iNome]).trim() === lavoro) { sh.getRange(i + 2, col).setValue(v); scritte++; return; }
    }
  });
  return scritte;
}

/* ---- lavori con piu' sedi (colonna "Lavoro principale" di Commesse) ----
   Banca Montepruno ha Fisciano, Bancomat Fisciano, Lancusi...: ogni sede resta
   una commessa (i dipendenti la scelgono, le timbrature la usano), ma nel
   master si vede un lavoro solo, con una spunta "fatturato", un conto e un
   margine. Basta scrivere accanto alla sede il nome del lavoro principale. */
var COL_PRINCIPALE = 'Lavoro principale';

/** { "Fisciano": "Banca Montepruno", ... }: solo le sedi che fanno parte di un altro lavoro. */
function gruppiLavori_() {
  var diretto = {};
  leggi('Commesse').forEach(function (c) {
    var n = String(c['Nome'] || '').trim(), g = String(c[COL_PRINCIPALE] || '').trim();
    if (n && g && semplifica(g) !== semplifica(n) && !diretto[n]) diretto[n] = g;
  });
  var out = {};
  Object.keys(diretto).forEach(function (n) {
    var g = diretto[n], visti = {};
    visti[n] = true;
    while (diretto[g]) {                       /* A dentro B, B dentro C: tutto in C */
      if (visti[g]) { g = null; break; }       /* giro chiuso: si ignora */
      visti[g] = true; g = diretto[g];
    }
    if (g) out[n] = g;
  });
  return out;
}

/** { "Banca Montepruno": ["Bancomat Fisciano", "Fisciano", ...] } */
function sediDeiGruppi_(gruppi) {
  var out = {};
  Object.keys(gruppi).forEach(function (n) { (out[gruppi[n]] = out[gruppi[n]] || []).push(n); });
  Object.keys(out).forEach(function (g) { out[g].sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; }); });
  return out;
}

/** La categoria di un lavoro, anche se e' solo il nome di un gruppo: quella scelta per lui, o per una sua sede. */
function categoriaGruppo_(nome, categorie, sedi) {
  if (categorie[nome] && !categorie[nome].proposta) return categorie[nome].categoria;
  var scelta = (sedi[nome] || []).filter(function (s) { return categorie[s] && !categorie[s].proposta; })[0];
  if (scelta) return categorie[scelta].categoria;
  return categorie[nome] ? categorie[nome].categoria : categoriaDi_(nome, '');
}

/** Canone di un gruppo in un mese: il suo piu' quelli delle sedi. */
function canoneGruppo_(canoni, nome, sedi) {
  var proprio = canoni[nome] || null, dellesedi = [], totale = proprio ? proprio.canone : null;
  (sedi[nome] || []).forEach(function (s) {
    if (!canoni[s]) return;
    dellesedi.push({ luogo: s, canone: canoni[s].canone, dal: canoni[s].dal });
    totale = (totale || 0) + canoni[s].canone;
  });
  return { totale: totale === null ? null : euro(totale), proprio: proprio, sedi: dellesedi };
}

/** Gli extra di un gruppo in un mese: i suoi e quelli delle sedi (con il nome della sede). */
function extraGruppo_(extra, nome, sedi) {
  var out = (extra[nome] || []).slice();
  (sedi[nome] || []).forEach(function (s) {
    (extra[s] || []).forEach(function (x) { out.push({ id: x.id, descrizione: x.descrizione, importo: x.importo, luogo: s }); });
  });
  return out;
}

/** Data della fattura di un lavoro in un mese, o "": spuntato lui, oppure tutte le sue sedi attive. */
function fatturatoIl_(f, nome, attive) {
  if (!f) return '';
  if (f[nome]) return f[nome];
  var altre = (attive || []).filter(function (s) { return s !== nome; });
  if (!altre.length) return '';
  for (var i = 0; i < altre.length; i++) if (!f[altre[i]]) return '';
  return f[altre[0]];
}

/** Chi fa interventi (disinfestazioni, derattizzazioni...): i suoi costi non sono "pulizia". */
function personeInterventi_() {
  var s = {};
  leggi('Dipendenti').forEach(function (d) {
    var n = String(d['Nome'] || '').trim();
    if (n && aInterventi_(d)) s[n] = true;
  });
  return s;
}

/*
 * I margini della pulizia, lavoro per lavoro e mese per mese (scheda Margini del master).
 * Per ogni mese: il canone in vigore, il costo del personale delle pulizie (ore,
 * fissi, spese), e a parte gli extra e il costo di chi fa interventi.
 * Gli ultimi "n" mesi fino a "mese" compreso (al massimo 12).
 */
function caricaMargini(chiave, mese, n) {
  controllaTitolare(chiave);
  mese = normalizzaMese(mese) || mesiDisponibili()[0];
  n = Math.min(Math.max(Math.round(Number(n)) || 6, 1), 12);
  var p = daEtichettaMese(mese);
  if (!p) throw new Error('Mese non valido.');
  var mesi = [], pos = {};
  for (var i = n - 1; i >= 0; i--) mesi.push(etichettaMese(new Date(p.anno, p.mese - i, 1)));
  mesi.forEach(function (m, i) { pos[m] = i; });

  var interventi = personeInterventi_(), cat = categorieLavori_(), lavori = {};
  var gruppi = gruppiLavori_(), sediDi = sediDeiGruppi_(gruppi);
  var serviziM = serviziTutti_(), fattiM = serviziFatti_();
  function zeri() { return mesi.map(function () { return 0; }); }
  function lavoro(sede) {
    var nome = gruppi[sede] || sede;                 /* le sedi vanno nel loro lavoro principale */
    if (!lavori[nome]) {
      lavori[nome] = { luogo: nome, categoria: categoriaGruppo_(nome, cat, sediDi), canone: mesi.map(function () { return null; }),
                       pulizia: zeri(), extra: zeri(), servizi: zeri(), sedi: (sediDi[nome] || []).slice() };
    }
    return lavori[nome];
  }
  function generale(nome) { return !nome || VOCI_GENERALI.indexOf(nome) >= 0 || nome.charAt(0) === '('; }

  leggi('Registro').forEach(function (r) {
    var i = pos[normalizzaMese(r['Mese'])];
    if (i === undefined) return;
    var luogo = String(r['Commessa']).trim();
    if (generale(luogo) || String(r['Stato']).trim() === 'Riservato' || tecnica(r['Unità'])) return;
    var importo = euro(r['Importo']) || euro((Number(r['Quantità']) || 0) * euro(r['Tariffa']));
    if (!importo) return;
    lavoro(luogo)[(interventi[String(r['Dipendente']).trim()] || rigaServizio_(r)) ? 'servizi' : 'pulizia'][i] += importo;
  });

  mesi.forEach(function (m, i) {
    var c = contiDelMese_(m);
    Object.keys(c.canoni).forEach(function (nome) {
      if (generale(nome) || (!c.canoni[nome].canone && !lavori[gruppi[nome] || nome])) return;
      var l = lavoro(nome);
      l.canone[i] = euro((l.canone[i] || 0) + c.canoni[nome].canone);     /* gruppo: il suo piu' le sedi */
    });
    Object.keys(c.extra).forEach(function (nome) {
      if (generale(nome)) return;
      lavoro(nome).extra[i] += c.extra[nome].reduce(function (s, x) { return s + x.importo; }, 0);
    });
    var inc = incassiServiziMese_(m, serviziM, fattiM);
    Object.keys(inc).forEach(function (nome) {
      if (generale(nome)) return;
      lavoro(nome).extra[i] += inc[nome].reduce(function (s, x) { return s + x.importo; }, 0);
    });
  });

  return {
    mese: mese,
    mesi: mesi,
    lavori: Object.keys(lavori).filter(function (nome) { return lavori[nome].categoria !== SERVIZIO; }).map(function (nome) {
      var l = lavori[nome];
      ['pulizia', 'extra', 'servizi'].forEach(function (k) { l[k] = l[k].map(euro); });
      return l;
    }).sort(function (a, b) { return a.luogo.toUpperCase() < b.luogo.toUpperCase() ? -1 : 1; })
  };
}

/**
 * Scrive i canoni cambiati, da questo mese in poi.
 * Se nello stesso mese c'era gia' una riga per quel lavoro la corregge (niente doppioni);
 * una casella svuotata toglie il canone scritto in questo mese (torna quello di prima).
 */
function scriviCanoni(chiave, mese, canoni, categorie, vista, principali) {
  controllaTitolare(chiave);
  mese = normalizzaMese(mese);
  if (!mese) throw new Error('Manca il mese.');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var scritti = 0, categorieScritte = 0, principaliScritti = 0;
  try {
    categorieScritte = scriviCategorie_(categorie);
    principaliScritti = scriviPrincipali_(principali);
    dimenticaLetture_();
    var sh = assicuraConti_();
    var dati = sh.getDataRange().getValues();
    var attuali = contiDelMese_(mese).canoni;
    var questoMese = {};
    for (var i = 1; i < dati.length; i++) {
      if (semplifica(dati[i][1]) === 'canone' && normalizzaMese(dati[i][0]) === mese) {
        questoMese[String(dati[i][2]).trim()] = i + 1;
      }
    }
    var nuove = [], togli = [], ora = new Date();
    (canoni || []).forEach(function (c) {
      var lavoro = String(c.lavoro || '').trim();
      if (!lavoro) return;
      var vuoto = c.canone === '' || c.canone === null || c.canone === undefined;
      var imp = vuoto ? null : euro(numeroDa_(c.canone));
      if (imp !== null && imp < 0) throw new Error('Il canone di ' + lavoro + ' non puo\' essere negativo.');
      var ora_ = attuali[lavoro] ? attuali[lavoro].canone : null;
      var riga = questoMese[lavoro];
      if (vuoto) { if (riga) { togli.push(riga); scritti++; } return; }
      if (ora_ !== null && Math.abs(ora_ - imp) < 0.005) return;            /* non e' cambiato */
      if (riga) sh.getRange(riga, 5, 1, 2).setValues([[imp, ora]]);
      else nuove.push([mese, 'Canone', lavoro, '', imp, ora, Utilities.getUuid().slice(0, 8)]);
      scritti++;
    });
    togli.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
    if (nuove.length) {
      var prima = sh.getLastRow() + 1;
      sh.getRange(prima, 1, nuove.length, 1).setNumberFormat('@');
      sh.getRange(prima, 1, nuove.length, TESTA_CONTI.length).setValues(nuove);
      sh.getRange(prima, 6, nuove.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
    }
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  /* "vista": il mese aperto nel master, che puo' essere diverso da quello da cui valgono i canoni */
  return { scritti: scritti, categorie: categorieScritte, principali: principaliScritti,
           mese: caricaCruscotto(chiave, normalizzaMese(vista) || mese) };
}

/** Aggiunge o toglie un extra (su un lavoro) o un altro costo del mese. */
function scriviConto(chiave, p) {
  controllaTitolare(chiave);
  var mese = normalizzaMese(p.mese);
  if (!mese) throw new Error('Manca il mese.');
  var tipo = semplifica(p.tipo) === 'costo' ? 'Costo' : 'Extra';
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = assicuraConti_();
    if (p.op === 'togli') {
      var dati = sh.getDataRange().getValues();
      for (var i = dati.length - 1; i >= 1; i--) {
        if (String(dati[i][6]).trim() === String(p.id || '').trim()) { sh.deleteRow(i + 1); break; }
      }
    } else {
      var lavoro = tipo === 'Extra' ? String(p.lavoro || '').trim() : '';
      var descr = String(p.descrizione || '').trim();
      var imp = euro(numeroDa_(p.importo));
      if (tipo === 'Extra' && !lavoro) throw new Error('Manca il lavoro.');
      if (!descr) throw new Error('Scrivi cos\'e\' (per esempio ' + (tipo === 'Extra' ? 'Smaltimento' : 'F24 contributi') + ').');
      if (!imp) throw new Error('Scrivi l\'importo.');
      var riga = sh.getLastRow() + 1;
      sh.getRange(riga, 1).setNumberFormat('@');
      sh.getRange(riga, 1, 1, TESTA_CONTI.length).setValues([[mese, tipo, lavoro, descr, imp, new Date(), Utilities.getUuid().slice(0, 8)]]);
      sh.getRange(riga, 6).setNumberFormat('dd/mm/yyyy hh:mm');
    }
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
  return { mese: caricaCruscotto(chiave, mese) };
}


/* ============================================================================
   CRUSCOTTO DEL TITOLARE — link grafico protetto
   ============================================================================

   Un link come quello dei dipendenti, ma con un codice lungo e segreto.
   Mostra tutto: dipendenti con ore e paghe, lavori con chi ci ha lavorato,
   la casella "fatturato". Si crea dal menu "Crea il link del titolare".
   Se il link finisce in mani sbagliate, rilanciando il comando se ne crea
   uno nuovo e il vecchio smette di funzionare.
   ============================================================================ */

function chiaveTitolare() {
  return PropertiesService.getScriptProperties().getProperty('chiaveTitolare') || '';
}

function controllaTitolare(chiave) {
  var k = chiaveTitolare();
  if (!k || String(chiave || '').trim() !== k) throw new Error('Link non valido o scaduto.');
}

/** Tutti i numeri del cruscotto per un mese, calcolati con una sola lettura del Registro. */
function caricaCruscotto(chiave, mese) {
  controllaTitolare(chiave);
  return cruscottoMese_(mese);
}

/** Il cruscotto di un mese, senza controllo del link (lo usa anche il foglio Margini e utile). */
function cruscottoMese_(mese) {
  var mesi = mesiConosciuti().slice().sort(function (a, b) { return numeroMese(b) - numeroMese(a); });
  mese = normalizzaMese(mese) || mesiDisponibili()[0];

  var persone = {}, lavori = {};
  function persona(n) {
    if (!persone[n]) persone[n] = { nome: n, ore: 0, lavori: 0, fissi: 0, spese: 0,
                                    bonifico: 0, trattenute: 0, daPrezzare: 0,
                                    stato: 'nessun dato', righe: [] };
    return persone[n];
  }
  dipendentiAttivi().forEach(persona);
  /* chi fa interventi (pagina Interventi): i suoi costi sui lavori sono "altri servizi", non pulizia */
  var interventi = personeInterventi_(), categorie = categorieLavori_();
  var gruppi = gruppiLavori_(), sediDi = sediDeiGruppi_(gruppi);
  function categoriaLavoro(n) { return categoriaGruppo_(n, categorie, sediDi); }

  /* le fatture: questo mese, e i mesi prima in cui cercare quelle dimenticate */
  var tutteFatture = fattureTutte_();
  var arretrati = mesiArretrati_(mese, tutteFatture), inArretrati = {}, costiPrima = {};
  arretrati.forEach(function (m) { inArretrati[m] = true; });

  leggi('Registro').forEach(function (r) {
    var mr = normalizzaMese(r['Mese']);
    if (mr !== mese) {
      if (inArretrati[mr]) costoArretrato_(costiPrima, mr, r, gruppi);
      return;
    }
    var nome = String(r['Dipendente']).trim();
    var luogo = String(r['Commessa']).trim();
    if (!nome) return;

    var u = semplifica(r['Unità']);
    var stato = String(r['Stato']).trim();
    var p = persona(nome);
    var q = Number(r['Quantità']) || 0, prezzo = euro(r['Tariffa']);
    var importo = euro(r['Importo']) || euro(q * prezzo);

    /* stato dell'invio del mese (le righe scritte dall'ufficio non contano) */
    if (rigaDellUfficio(r)) { /* niente */ }
    else if (stato === 'Inviato' || stato === 'Corretto' || u === 'invio') p.stato = 'inviato';
    else if (stato === 'Bozza' && p.stato !== 'inviato') p.stato = 'in compilazione';

    if (u === 'bonifico') { p.bonifico += prezzo; return; }
    if (u === 'trattenuta') { p.trattenute += prezzo; return; }
    if (tecnica(u) || !luogo) return;

    var voce = String(r['Voce']).trim();
    var tipo = eSpesa(voce) ? 'Spesa' : (u.indexOf('fisso') === 0 ? 'Fisso' : (aOre(u) ? 'Ore' : 'Importo'));
    var ore = (tipo === 'Ore') ? q : 0;
    var nota = String(r['Note'] || '');
    if (stato === 'Da prezzare') { p.daPrezzare++; nota = 'DA PREZZARE' + (nota ? ' — ' + nota : ''); }

    p.ore += ore;
    if (tipo === 'Spesa') p.spese += importo;
    else if (tipo === 'Fisso') p.fissi += importo;
    else p.lavori += importo;
    p.righe.push({ luogo: luogo === '(voci generali)' ? 'Spese generali' : luogo, voce: voce,
                   q: q, tipo: tipo, prezzo: prezzo, importo: importo, nota: nota,
                   riservata: stato === 'Riservato' });

    /* i lavori: le voci riservate (rimborsi, detrazioni fisse) non sono un costo del lavoro */
    if (stato === 'Riservato') return;
    var sede = luogo === '(voci generali)' ? 'Spese generali' : luogo;
    var nomeLuogo = gruppi[sede] || sede;           /* le sedi vanno nel loro lavoro principale */
    if (!lavori[nomeLuogo]) lavori[nomeLuogo] = { luogo: nomeLuogo, ore: 0, costo: 0, spese: 0,
                                                   pulizia: 0, servizi: 0, sedi: {},
                                                   persone: {}, righe: [], daPrezzare: 0 };
    var l = lavori[nomeLuogo];
    var ls = l.sedi[sede] || (l.sedi[sede] = { luogo: sede, ore: 0, totale: 0, persone: {} });
    ls.ore += ore; ls.totale += importo; ls.persone[nome] = true;
    l.ore += ore;
    if (tipo === 'Spesa') l.spese += importo; else l.costo += importo;
    l[(interventi[nome] || rigaServizio_(r)) ? 'servizi' : 'pulizia'] += importo;
    if (stato === 'Da prezzare') l.daPrezzare++;
    if (!l.persone[nome]) l.persone[nome] = { nome: nome, ore: 0, importo: 0 };
    l.persone[nome].ore += ore;
    l.persone[nome].importo += importo;
    l.righe.push({ nome: nome, voce: voce, q: q, tipo: tipo, prezzo: prezzo,
                   importo: importo, nota: nota, sede: sede });
  });

  var fatture = tutteFatture[mese] || {};
  var pagati = statoPagamenti(mese);

  var elencoPersone = Object.keys(persone).map(function (n) {
    var p = persone[n];
    p.totale = euro(p.lavori + p.fissi + p.spese);
    p.netto = euro(p.totale - p.bonifico - p.trattenute);
    /* la spunta "pagato" del master */
    p.pagato = !!pagati[n];
    p.pagatoIl = pagati[n] ? pagati[n].il : '';
    p.pagatoImporto = pagati[n] ? pagati[n].importo : null;
    ['ore', 'lavori', 'fissi', 'spese', 'bonifico', 'trattenute'].forEach(function (k) {
      p[k] = Math.round(p[k] * 100) / 100;
    });
    p.righe.sort(function (a, b) { return a.luogo < b.luogo ? -1 : (a.luogo > b.luogo ? 1 : 0); });
    return p;
  }).sort(function (a, b) { return a.nome < b.nome ? -1 : 1; });

  var elencoLavori = Object.keys(lavori).map(function (n) {
    var l = lavori[n];
    l.ore = Math.round(l.ore * 100) / 100;
    l.costo = euro(l.costo); l.spese = euro(l.spese);
    l.pulizia = euro(l.pulizia); l.servizi = euro(l.servizi);
    l.totale = euro(l.costo + l.spese);
    l.persone = Object.keys(l.persone).map(function (k) {
      var x = l.persone[k];
      return { nome: x.nome, ore: Math.round(x.ore * 100) / 100, importo: euro(x.importo) };
    }).sort(function (a, b) { return b.importo - a.importo; });
    l.righe.sort(function (a, b) {
      if (a.sede !== b.sede) return a.sede.toUpperCase() < b.sede.toUpperCase() ? -1 : 1;
      return a.nome < b.nome ? -1 : (a.nome > b.nome ? 1 : 0);
    });
    /* le sedi con qualcosa nel mese: "luoghi" per cercarle, "sedi" per il dettaglio */
    l.luoghi = Object.keys(l.sedi).sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; });
    l.sedi = l.luoghi.map(function (x) {
      var y = l.sedi[x];
      return { luogo: x, ore: Math.round(y.ore * 100) / 100, totale: euro(y.totale), persone: Object.keys(y.persone).sort() };
    });
    /* le spese generali e i lavori di servizio (deposito...) non si fatturano a nessun cliente */
    l.generale = (n === 'Spese generali') || categoriaLavoro(n) === SERVIZIO;
    l.categoria = l.generale ? SERVIZIO : categoriaLavoro(n);
    return l;
  }).sort(function (a, b) {
    if (a.generale !== b.generale) return a.generale ? 1 : -1;   /* spese generali in fondo */
    return a.luogo.toUpperCase() < b.luogo.toUpperCase() ? -1 : 1;
  });

  /* ---- il conto del mese: incassi (canoni ed extra), costi, guadagno ---- */
  var conti = contiDelMese_(mese);
  /* i servizi a calendario (Servizi.gs): incassi del mese per lavoro, e la scheda del cliente */
  var serviziAll = serviziTutti_(), serviziFattiAll = serviziFatti_();
  var incServ = incassiServiziMese_(mese, serviziAll, serviziFattiAll);
  var oggiS = giorno_(new Date()), anag = anagraficaLavori_();
  var emesse = fattureEmesse_(righeFatture_(), gruppi, oggiS);
  var attive = {};
  elencoCommesse(true).forEach(function (n) { attive[n] = true; if (gruppi[n]) attive[gruppi[n]] = true; });
  var ci = {};
  elencoLavori.forEach(function (l) { ci[l.luogo] = true; });
  /* i lavori con un canone (o un extra) ma senza nessuna voce nel mese ci sono lo stesso */
  Object.keys(conti.canoni).concat(Object.keys(conti.extra)).concat(Object.keys(incServ)).forEach(function (n) {
    var g = gruppi[n] || n;
    if (ci[g] || !attive[n] || categoriaLavoro(g) === SERVIZIO) return;
    if (!conti.extra[n] && !incServ[n] && !(conti.canoni[n] && conti.canoni[n].canone)) return;
    ci[g] = true;
    elencoLavori.push({ luogo: g, ore: 0, costo: 0, spese: 0, totale: 0, pulizia: 0, servizi: 0,
                        persone: [], righe: [], daPrezzare: 0, categoria: categoriaLavoro(g),
                        luoghi: [], sedi: [], generale: false });
  });
  elencoLavori.sort(function (a, b) {
    if (a.generale !== b.generale) return a.generale ? 1 : -1;
    return a.luogo.toUpperCase() < b.luogo.toUpperCase() ? -1 : 1;
  });
  var conto = { canoni: 0, extra: 0, incassi: 0, costoDipendenti: 0, costoLavori: 0,
                altriCosti: conti.costi, totaleAltri: 0, guadagno: 0, senzaCanone: 0 };
  elencoLavori.forEach(function (l) {
    var c = l.generale ? { totale: null, proprio: null, sedi: [] } : canoneGruppo_(conti.canoni, l.luogo, sediDi);
    l.canone = c.totale;                                   /* il suo piu' quelli delle sedi */
    l.canoneProprio = c.proprio ? c.proprio.canone : null;  /* quello che si cambia dal dettaglio */
    l.canoneDal = c.proprio ? c.proprio.dal : '';
    l.canoniSedi = c.sedi;
    l.extra = l.generale ? [] : extraGruppo_(conti.extra, l.luogo, sediDi);
    var extraPropri = l.extra.length;
    /* gli incassi dei servizi a calendario (ricariche, giardini): come extra, ma non si tolgono da qui */
    if (!l.generale) [l.luogo].concat(sediDi[l.luogo] || []).forEach(function (n) {
      (incServ[n] || []).forEach(function (x) {
        l.extra.push({ id: x.id, descrizione: x.descrizione, importo: x.importo, daServizio: true,
                       luogo: n !== l.luogo ? n : undefined });
      });
    });
    var ex = l.extra.reduce(function (s, x) { return s + x.importo; }, 0);
    l.incasso = euro((l.canone || 0) + ex);
    l.guadagno = euro(l.incasso - l.totale);
    l.senzaCanone = !l.generale && l.canone === null && !l.extra.length;
    /* solo servizi fatturati a parte (es. una derattizzazione): niente spunta qui, le fatture sono nella scheda Fatture */
    l.soloServizi = !l.generale && l.canone === null && !extraPropri && l.extra.length > 0 && !l.pulizia;
    /* la scheda del cliente, i suoi servizi e le fatture da incassare */
    if (!l.generale) {
      l.cliente = schedaCliente_(l.luogo, anag, sediDi);
      var luoghiQui = [l.luogo].concat(sediDi[l.luogo] || []);
      l.calendario = serviziAll.filter(function (s) { return s.attivo && luoghiQui.indexOf(s.lavoro) >= 0; })
        .map(function (s) {
          var x = statoServizio_(s, serviziFattiAll, oggiS);
          return { id: x.id, tipo: x.tipo, operatore: x.operatore, postazioni: x.postazioni, ultimo: x.ultimo,
                   prossimo: x.prossimo, stato: x.stato, lavoro: x.lavoro };
        });
      l.aperte = emesse.filter(function (f) { return f.luogo === l.luogo && !f.pagata; }).map(function (f) {
        return { numero: f.numero, servizio: f.servizio, mesi: f.mesi, importo: f.importo, giorni: f.giorni, documento: f.documento };
      });
    }
    conto.canoni += l.canone || 0; conto.extra += ex; conto.costoLavori += l.totale;
    if (l.senzaCanone) conto.senzaCanone++;
    /* fatturato: spuntato il lavoro, oppure (mesi di prima) tutte le sue sedi attive */
    var attiveQui = l.luoghi.concat(c.sedi.map(function (x) { return x.luogo; }))
                     .concat(l.extra.map(function (x) { return x.luogo || l.luogo; }));
    l.fatturatoIl = (l.generale || l.soloServizi) ? '' : fatturatoIl_(fatture, l.luogo, attiveQui);
    l.fatturato = !!l.fatturatoIl;
  });

  /* i mesi prima non fatturati: c'era un costo, un canone o un extra, e nessuna spunta */
  var contiPrima = {};
  arretrati.forEach(function (m) { contiPrima[m] = contiDelMese_(m); });
  elencoLavori.forEach(function (l) {
    l.arretrati = [];
    if (l.generale || l.soloServizi) return;
    arretrati.forEach(function (m) {
      var cp = contiPrima[m], c = canoneGruppo_(cp.canoni, l.luogo, sediDi), ex = extraGruppo_(cp.extra, l.luogo, sediDi);
      var cm = costiPrima[l.luogo] ? costiPrima[l.luogo][m] : undefined;
      var attiveM = Object.keys(cm ? cm.sedi : {}).concat(c.sedi.map(function (x) { return x.luogo; }))
                      .concat(ex.map(function (x) { return x.luogo || l.luogo; }));
      if (fatturatoIl_(tutteFatture[m], l.luogo, attiveM)) return;
      var incasso = euro((c.totale || 0) + ex.reduce(function (s, x) { return s + x.importo; }, 0));
      if (cm === undefined && !(incasso > 0)) return;
      l.arretrati.push({ mese: m, costo: euro(cm ? cm.costo : 0), incasso: incasso });
    });
  });
  elencoPersone.forEach(function (p) { conto.costoDipendenti += p.totale; });
  conti.costi.forEach(function (x) { conto.totaleAltri += x.importo; });
  ['canoni', 'extra', 'costoDipendenti', 'costoLavori', 'totaleAltri'].forEach(function (k) { conto[k] = euro(conto[k]); });
  conto.incassi = euro(conto.canoni + conto.extra);
  conto.guadagno = euro(conto.incassi - conto.costoDipendenti - conto.totaleAltri);

  var tot = { daPagare: 0, ore: 0, costoLavori: 0, lavori: 0,
              daFatturare: 0, daPrezzare: 0, inviati: 0, persone: elencoPersone.length,
              pagati: 0, restaDaPagare: 0 };
  elencoPersone.forEach(function (p) {
    tot.daPagare += p.netto; tot.ore += p.ore; tot.daPrezzare += p.daPrezzare;
    if (p.stato === 'inviato') tot.inviati++;
    if (p.pagato) tot.pagati++; else tot.restaDaPagare += p.netto;
  });
  tot.restaDaPagare = euro(tot.restaDaPagare);
  elencoLavori.forEach(function (l) {
    tot.costoLavori += l.totale;
    if (l.generale || l.soloServizi) return;
    tot.lavori++;
    if (!l.fatturato) tot.daFatturare++;
  });
  /* le fatture emesse e non ancora pagate, di tutti i mesi */
  var aperteTutte = stimaImporti_(emesse.filter(function (f) { return !f.pagata; }), gruppi, sediDi, serviziAll, serviziFattiAll);
  tot.fattureAperte = aperteTutte.length;
  tot.daIncassare = euro(aperteTutte.reduce(function (t, f) { return t + importoFattura_(f); }, 0));
  tot.daPagare = euro(tot.daPagare);
  tot.costoLavori = euro(tot.costoLavori);
  tot.ore = Math.round(tot.ore * 100) / 100;

  return {
    mese: mese,
    mesi: mesi,
    persone: elencoPersone,
    lavori: elencoLavori,
    totali: tot,
    conto: conto,
    aggiornato: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm')
  };
}

/**
 * Crea (o ricrea) il link master e lo mostra in una finestra da cui copiarlo.
 * E' lo stesso per te e per il titolare: vede e corregge tutto.
 */
function creaLinkTitolare() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var base = baseLink_();
  if (base.indexOf('https://') !== 0) {
    ui.alert('Prima lancia "Crea i link personali": serve l\'indirizzo dell\'app.');
    return;
  }

  var chiave = props.getProperty('chiaveTitolare');
  if (chiave) {
    var r = ui.alert('Link master',
      'Il link esiste gia\'.\n\nVuoi crearne uno NUOVO?\n\n' +
      'Si\' = nuovo link, il vecchio smette di funzionare (utile se e\' finito in mani sbagliate).\n' +
      'No = ti mostro quello che c\'e\' gia\'.', ui.ButtonSet.YES_NO);
    if (r === ui.Button.YES) chiave = '';
  }
  if (!chiave) {
    chiave = Utilities.getUuid().replace(/-/g, '').slice(0, 24);
    props.setProperty('chiaveTitolare', chiave);
  }

  /* con l'app su GitHub il master ha la sua pagina; col vecchio /exec apre il cruscotto */
  var link = eExec_(base) ? base + (base.indexOf('?') >= 0 ? '&' : '?') + 'id=' + chiave
                          : base + 'master/?k=' + chiave;
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial,sans-serif;font-size:14px">' +
    '<p>Questo e\' il link master. Vede e corregge <b>tutto</b>: ore, paghe, timbrature, deposito. ' +
    'Tienilo per te e mandalo solo al titolare.</p>' +
    '<input id="l" value="' + link + '" readonly onclick="this.select()" ' +
    'style="width:100%;padding:8px;font-size:13px;border:1px solid #bbb;border-radius:6px">' +
    '<p style="color:#666">Clicca sul link per selezionarlo, poi copialo (Ctrl+C).</p></div>')
    .setWidth(540).setHeight(200);
  ui.showModalDialog(html, 'Link master');
}


/* ============================================================================
   MENU
   ============================================================================ */

function onOpen() {
  assicuraFogli();
  fissiAutomatici_();      /* a inizio mese: i fissi di tutti nel Registro */
  var menu = SpreadsheetApp.getUi().createMenu('Gestione ore')
    .addItem('Prepara il mese (compensi fissi)', 'preparaMese')
    .addItem('Approva i lavori nuovi', 'approvaNuovi')
    .addItem('Uniforma le spese (una voce per persona)', 'uniformaSpese');
  /* l'importazione dai file c'e' solo finche' ci sono Importazione.gs e DatiImportazione.gs */
  if (typeof aggiornaProgramma === 'function') {
    menu.addItem('Aggiorna il programma (da GitHub)', 'aggiornaProgramma')
        .addItem('Torna alla versione di prima', 'tornaVersionePrecedente');
  }
  if (typeof preparaImportazione === 'function' && typeof DATI_IMPORTAZIONE !== 'undefined') {
    menu.addItem('Importa dai file: 1. prepara gli abbinamenti', 'preparaImportazione')
        .addItem('Importa dai file: 2. importa', 'eseguiImportazione');
  }
  menu.addSeparator()
    .addItem('Controlla l\'installazione dello script', 'controllaInstallazione')
    .addItem('Aggiorna tabella fatture e margini', 'aggiornaProspetti')
    .addItem('Fatture: segna pagate le caselle selezionate', 'segnaPagateSelezionate')
    .addItem('Fatture: rimetti da incassare le caselle selezionate', 'rimettiDaIncassareSelezionate')
    .addSeparator()
    .addItem('Apri la scheda di un operatore', 'preparaScheda')
    .addItem('Apri il foglio Paghe', 'preparaPaghe')
    .addItem('Apri il foglio Lavoro', 'preparaLavoro')
    .addItem('Ricarica il foglio che sto guardando', 'ricaricaFoglioAttivo')
    .addSeparator()
    .addItem('Assegna una voce a tutti i dipendenti', 'aggiungiVoceATutti')
    .addItem('Riordina il foglio Assegnazioni', 'riordinaAssegnazioni')
    .addItem('1. Collega Commesse e Assegnazioni', 'collegaCommesse')
    .addItem('2. Applica il controllo commesse', 'applicaControlloCommesse')
    .addSeparator()
    .addItem('Crea il file del mese (archivio)', 'creaFileDelMese')
    .addItem('Esporta le schede in PDF', 'esportaSchede')
    .addSeparator()
    .addItem('Aggiorna il file del titolare', 'aggiornaFileTitolareDaMenu')
    .addItem('Aggiornamento automatico del file titolare (accendi o spegni)',
             'interruttoreAggiornamentoTitolare')
    .addSeparator()
    .addItem('Crea il link master (tu e il titolare)', 'creaLinkTitolare')
    .addSeparator()
    .addItem('Collega le timbrature (una volta sola)', 'collegaTimbrature')
    .addItem('Importa il vecchio inventario (una volta sola)', 'importaInventario')
    .addSeparator()
    .addItem('Aggiungi un dipendente', 'aggiungiDipendente')
    .addItem('Crea i link personali', 'creaLink')
    .addItem('Ripara e semplifica la struttura', 'aggiornaStruttura')
    .addItem('Aggiorna il foglio LEGGIMI', 'scriviLeggimi')
    .addToUi();
  /* Tabella fatture e Margini e utile: si rifanno a ogni apertura (dopo il menu, cosi' non lo ritardano) */
  if (typeof aggiornaProspettiAllApertura_ === 'function') aggiornaProspettiAllApertura_();
}

/** Ridisegna il foglio su cui sei, qualunque sia. */
function ricaricaFoglioAttivo() {
  var n = SS.getActiveSheet().getName();
  if (n === 'Scheda') aggiornaSchedaMostrata();
  else if (n === 'Paghe') creaPaghe(normalizzaMese(SS.getSheetByName('Paghe').getRange('B1').getValue()));
  else if (n === 'Lavoro') aggiornaLavoroMostrato();
  else if (n === FOGLIO_TABELLA_FATTURE) disegnaTabellaFatture_(annoDelFoglio_(SS.getActiveSheet()));
  else if (n === FOGLIO_MARGINI) disegnaMargini_(annoDelFoglio_(SS.getActiveSheet()));
  else SpreadsheetApp.getUi().alert('Spostati sul foglio Scheda, Paghe, Lavoro, Tabella fatture o Margini e utile e riprova.');
}


/* ============================================================================
   DATI CONDIVISI DAI FOGLI DI RIEPILOGO
   ============================================================================ */

/**
 * Legge il Registro e restituisce le righe di lavoro vere, gia' pulite.
 * Filtra per mese (o tutti) e, se richiesto, per persona o per commessa.
 */
function righeRegistro(mese, filtro) {
  filtro = filtro || {};
  var out = [];

  leggi('Registro').forEach(function (r) {
    var m = normalizzaMese(r['Mese']);
    var u = String(r['Unità']).trim();
    var dip = String(r['Dipendente']).trim();
    var com = String(r['Commessa']).trim();

    if (!dip || !com) return;
    if (tecnica(u)) return;
    if (mese && mese !== TUTTI_I_MESI && m !== mese) return;
    if (filtro.dipendente && dip !== filtro.dipendente) return;
    if (filtro.commessa && com !== filtro.commessa) return;

    out.push({
      mese: m,
      dipendente: dip,
      commessa: com,
      voce: String(r['Voce']).trim(),
      q: Number(r['Quantità']) || 0,
      unita: u,
      tariffa: euro(r['Tariffa']),
      importo: euro(r['Importo']),
      note: String(r['Note'] || ''),
      stato: String(r['Stato']).trim(),
      nuovo: String(r['Nuovo']).toUpperCase() === 'SI'
    });
  });
  return out;
}

/** Somma bonifici o trattenute di una persona in un mese. */
function sommaTecnica(mese, dipendente, tipo) {
  var t = 0;
  leggi('Registro').forEach(function (r) {
    if (normalizzaMese(r['Mese']) !== mese) return;
    if (String(r['Dipendente']).trim() !== dipendente) return;
    if (semplifica(r['Unità']) !== tipo) return;
    t += Number(r['Tariffa']) || 0;
  });
  return euro(t);
}

/** Scrive o aggiorna un bonifico o una trattenuta nel Registro. */
function scriviTecnica(mese, dipendente, tipo, importo) {
  var sh = SS.getSheetByName('Registro');
  var dati = sh.getDataRange().getValues();

  for (var i = 1; i < dati.length; i++) {
    if (normalizzaMese(dati[i][1]) === mese &&
        String(dati[i][2]).trim() === dipendente &&
        semplifica(dati[i][6]) === tipo) {
      if (!importo) { sh.deleteRow(i + 1); return; }
      sh.getRange(i + 1, 6).setValue(1);
      sh.getRange(i + 1, 8).setValue(importo);
      sh.getRange(i + 1, 9).setFormula('=F' + (i + 1) + '*H' + (i + 1));
      return;
    }
  }
  if (!importo) return;

  var n = sh.getLastRow() + 1;
  sh.getRange(n, 2).setNumberFormat('@');
  sh.appendRow([new Date(), mese, dipendente, '(' + tipo + ')',
                tipo.charAt(0).toUpperCase() + tipo.slice(1),
                1, tipo, importo, 0, 'No', 'Riservato', '', 'inserito da te']);
  sh.getRange(n, 9).setFormula('=F' + n + '*H' + n);
}


/* ============================================================================
   FOGLIO PAGHE — tutti i dipendenti di un mese, con il netto in busta
   ============================================================================ */

/** Prepara il foglio Paghe con la tendina del mese. */
function preparaPaghe() {
  assicuraFogli();
  var sh = SS.getSheetByName('Paghe');
  var mesi = mesiConosciuti();

  sh.getRange('B1').setNumberFormat('@').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(mesi, true).build());

  var mese = normalizzaMese(sh.getRange('B1').getValue());
  if (mesi.indexOf(mese) < 0) mese = mesi[0];

  creaPaghe(mese);
  SS.setActiveSheet(sh);
  SpreadsheetApp.getUi().alert('Foglio Paghe pronto.\n\n' +
    'Cambia il mese nella cella B1 e la tabella si rifa\' da sola.\n\n' +
    'Le colonne gialle Bonifico e Trattenute le compili tu: vengono sottratte ' +
    'dal totale e ti danno il netto da mettere in busta.');
}

/**
 * Disegna la tabella delle paghe di un mese.
 * Una riga per dipendente attivo, con lavori, fissi, spese e il netto.
 */
function creaPaghe(mese) {
  var sh = SS.getSheetByName('Paghe') || SS.insertSheet('Paghe');

  sh.clear();
  sh.getRange('A1').setValue('Mese').setFontWeight('bold');
  sh.getRange('B1').setNumberFormat('@').setValue(mese);
  tendina(sh.getRange('B1'), mesiConosciuti());   /* sempre aggiornata */
  sh.getRange('D1:H1').merge()
    .setValue('Le colonne gialle le compili tu. Il netto si calcola da solo.')
    .setFontColor('#8a6d1a').setFontSize(10);

  var larghezze = [200, 95, 95, 95, 105, 95, 95, 115, 190];
  for (var i = 0; i < larghezze.length; i++) sh.setColumnWidth(i + 1, larghezze[i]);

  var intestazioni = ['Dipendente', 'Lavori', 'Fissi', 'Spese', 'Totale',
                      'Bonifico', 'Trattenute', 'Netto in busta', 'Da controllare'];
  sh.getRange(PAGHE_PRIMA_RIGA - 1, 1, 1, intestazioni.length).setValues([intestazioni])
    .setFontWeight('bold').setBackground('#eeeeea');

  /* --- raccolgo i totali di ogni persona --- */
  var righe = righeRegistro(mese);
  var tot = {};
  righe.forEach(function (r) {
    /* Qui arrivano anche i fissi riservati (rimborsi, depositi, detrazioni
       fisse): il dipendente non li vede, ma nella busta ci vanno, col loro
       segno. Bonifici e trattenute invece non arrivano qui: hanno le loro
       colonne, e vengono sottratti. */
    if (!tot[r.dipendente]) tot[r.dipendente] = { lavori: 0, fissi: 0, spese: 0, daPrezzare: 0 };
    if (r.stato === 'Da prezzare') tot[r.dipendente].daPrezzare++;
    if (eSpesa(r.voce)) tot[r.dipendente].spese += r.importo;
    else if (semplifica(r.unita) === 'fisso') tot[r.dipendente].fissi += r.importo;
    else tot[r.dipendente].lavori += r.importo;
  });

  var nomi = dipendentiAttivi();
  var r = PAGHE_PRIMA_RIGA;
  var dati = [];

  nomi.forEach(function (nome) {
    var t = tot[nome] || { lavori: 0, fissi: 0, spese: 0, daPrezzare: 0 };
    dati.push([nome, euro(t.lavori), euro(t.fissi), euro(t.spese), '',
               sommaTecnica(mese, nome, 'bonifico') || '',
               sommaTecnica(mese, nome, 'trattenuta') || '', '',
               t.daPrezzare ? t.daPrezzare + (t.daPrezzare === 1 ? ' intervento' : ' interventi') +
                              ' da prezzare (Scheda)' : '']);
  });

  if (!dati.length) {
    sh.getRange(r, 1).setValue('Nessun dipendente attivo.');
    return;
  }

  sh.getRange(r, 1, dati.length, 9).setValues(dati);
  sh.getRange(r, 9, dati.length, 1).setFontColor('#a33a1d');

  /* Totale e Netto sono formule, cosi' cambiano appena scrivi un bonifico */
  var fTot = [], fNetto = [];
  for (var i = 0; i < dati.length; i++) {
    var n = r + i;
    fTot.push(['=B' + n + '+C' + n + '+D' + n]);
    fNetto.push(['=E' + n + '-F' + n + '-G' + n]);
  }
  sh.getRange(r, 5, fTot.length, 1).setFormulas(fTot);
  sh.getRange(r, 8, fNetto.length, 1).setFormulas(fNetto);

  sh.getRange(r, 2, dati.length, 7).setNumberFormat('#,##0.00 €');
  sh.getRange(r, 6, dati.length, 2).setBackground('#fffde7');   /* colonne da compilare */
  sh.getRange(r, 5, dati.length, 1).setFontWeight('bold');
  sh.getRange(r, 8, dati.length, 1).setFontWeight('bold').setBackground('#e8eef5');

  /* riga dei totali generali */
  var ultima = r + dati.length;
  sh.getRange(ultima, 1).setValue('TOTALE').setFontWeight('bold');
  ['B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach(function (col) {
    sh.getRange(col + ultima).setFormula('=SUM(' + col + r + ':' + col + (ultima - 1) + ')')
      .setNumberFormat('#,##0.00 €').setFontWeight('bold');
  });
  sh.getRange(ultima, 1, 1, 9).setBackground('#eeeeea');

  sh.getRange(PAGHE_PRIMA_RIGA - 1, 1, dati.length + 2, 9)
    .setBorder(true, true, true, true, true, true, '#dddddd', SpreadsheetApp.BorderStyle.SOLID);
  sh.setFrozenRows(PAGHE_PRIMA_RIGA - 1);
  sh.setFrozenColumns(1);
}


/* ============================================================================
   FOGLIO LAVORO — un luogo di lavoro alla volta
   ============================================================================ */

/** Prepara il foglio Lavoro con le tendine di commessa e mese. */
function preparaLavoro() {
  assicuraFogli();
  var sh = SS.getSheetByName('Lavoro');
  var commesse = luoghiConosciuti();
  var mesi = [TUTTI_I_MESI].concat(mesiConosciuti());

  sh.getRange('B1').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(commesse, true).build());
  sh.getRange('B2').setNumberFormat('@').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(mesi, true).build());

  var com = String(sh.getRange('B1').getValue()).trim();
  if (commesse.indexOf(com) < 0) com = commesse[0];
  var mese = normalizzaMese(sh.getRange('B2').getValue());
  if (mesi.indexOf(mese) < 0) mese = mesi[0];

  creaLavoro(com, mese);
  SS.setActiveSheet(sh);
  SpreadsheetApp.getUi().alert('Foglio Lavoro pronto.\n\n' +
    'Scegli il luogo di lavoro in B1 e il mese in B2.\n' +
    'Vedrai chi ci ha lavorato, per quante ore, a che costo e con quali spese.\n\n' +
    'Con "tutti i mesi" ottieni lo storico completo di quel lavoro.');
}

/** Ridisegna il foglio Lavoro con le scelte attuali. */
function aggiornaLavoroMostrato() {
  var sh = SS.getSheetByName('Lavoro');
  if (!sh) { preparaLavoro(); return; }
  creaLavoro(String(sh.getRange('B1').getValue()).trim(),
             normalizzaMese(sh.getRange('B2').getValue()));
}

/**
 * Scrive nel foglio Lavoro tutto quello che riguarda una commessa:
 * chi ci ha lavorato, quante ore, a che prezzo, e le spese collegate.
 */
function creaLavoro(commessa, mese) {
  var sh = SS.getSheetByName('Lavoro') || SS.insertSheet('Lavoro');

  sh.clear();
  sh.getRange('A1').setValue('Luogo di lavoro').setFontWeight('bold');
  sh.getRange('A2').setValue('Mese').setFontWeight('bold');
  sh.getRange('B1').setValue(commessa);
  sh.getRange('B2').setNumberFormat('@').setValue(mese);

  /* tendine sempre aggiornate */
  tendina(sh.getRange('B1'), luoghiConosciuti());
  tendina(sh.getRange('B2'), [TUTTI_I_MESI].concat(mesiConosciuti()));

  var larghezze = [200, 150, 90, 95, 90, 100, 230];
  for (var i = 0; i < larghezze.length; i++) sh.setColumnWidth(i + 1, larghezze[i]);

  var righe = righeRegistro(mese, { commessa: commessa })
    .filter(function (r) { return r.stato !== 'Riservato'; });

  var r = LAVORO_PRIMA_RIGA - 1;
  sh.getRange(r, 1, 1, 7).setValues([['Dipendente', 'Voce', 'Quantità', 'Unità',
                                      'Prezzo', 'Importo', 'Note']])
    .setFontWeight('bold').setBackground('#eeeeea');
  r++;

  if (!righe.length) {
    sh.getRange(r, 1).setValue('Nessun dato per questo lavoro nel periodo scelto.')
      .setFontColor('#888888');
    sh.setFrozenRows(LAVORO_PRIMA_RIGA - 1);
    return;
  }

  /* tre sezioni: ore, importi, spese */
  var sezioni = [
    ['ORE LAVORATE', function (x) { return !eSpesa(x.voce) && aOre(x.unita) &&
                                           semplifica(x.unita) !== 'fisso'; }],
    ['COMPENSI FISSI', function (x) { return semplifica(x.unita) === 'fisso'; }],
    ['IMPORTI', function (x) { return !eSpesa(x.voce) && !aOre(x.unita); }],
    ['SPESE', function (x) { return eSpesa(x.voce); }]
  ];

  var totOre = 0, totCosto = 0, totSpese = 0;
  var celleTotali = [];

  sezioni.forEach(function (sez) {
    var lista = righe.filter(sez[1]);
    if (!lista.length) return;

    /* ordino per dipendente, e per mese se sto guardando tutto lo storico */
    lista.sort(function (a, b) {
      if (a.dipendente !== b.dipendente) return a.dipendente < b.dipendente ? -1 : 1;
      return a.mese < b.mese ? -1 : 1;
    });

    sh.getRange(r, 1, 1, 7).merge().setValue(sez[0])
      .setFontWeight('bold').setBackground('#f4f4f0');
    r++;
    var inizio = r;

    var valori = lista.map(function (x) {
      var voce = x.voce + (mese === TUTTI_I_MESI ? '  (' + x.mese + ')' : '');
      if (sez[0] === 'ORE LAVORATE') totOre += x.q;
      if (eSpesa(x.voce)) totSpese += x.importo; else totCosto += x.importo;
      return [x.dipendente, voce, x.q, x.unita, x.tariffa, x.importo,
              x.note + (x.nuovo ? ' (da approvare)' : '')];
    });

    sh.getRange(r, 1, valori.length, 7).setValues(valori);
    sh.getRange(r, 5, valori.length, 2).setNumberFormat('#,##0.00 €');
    r += valori.length;

    sh.getRange(r, 1).setValue('Totale ' + sez[0].toLowerCase()).setFontWeight('bold');
    if (sez[0] === 'ORE LAVORATE') {
      sh.getRange(r, 3).setFormula('=SUM(C' + inizio + ':C' + (r - 1) + ')')
        .setFontWeight('bold').setNumberFormat('#,##0.0');
    }
    sh.getRange(r, 6).setFormula('=SUM(F' + inizio + ':F' + (r - 1) + ')')
      .setNumberFormat('#,##0.00 €').setFontWeight('bold');
    celleTotali.push('F' + r);
    r += 2;
  });

  /* riquadro finale con i numeri che servono per fatturare */
  sh.getRange(r, 1, 1, 5).merge().setValue('COSTO COMPLESSIVO DEL LAVORO')
    .setFontWeight('bold').setBackground('#1f4e79').setFontColor('#ffffff');
  sh.getRange(r, 6).setFormula(celleTotali.length ? '=' + celleTotali.join('+') : '=0')
    .setNumberFormat('#,##0.00 €').setFontWeight('bold')
    .setBackground('#1f4e79').setFontColor('#ffffff');
  r++;

  sh.getRange(r, 1).setValue('Di cui spese').setFontWeight('bold');
  sh.getRange(r, 6).setValue(euro(totSpese)).setNumberFormat('#,##0.00 €');
  r++;
  sh.getRange(r, 1).setValue('Ore totali').setFontWeight('bold');
  sh.getRange(r, 6).setValue(totOre).setNumberFormat('#,##0.0');
  r++;

  var persone = {};
  righe.forEach(function (x) { persone[x.dipendente] = true; });
  sh.getRange(r, 1).setValue('Persone coinvolte').setFontWeight('bold');
  sh.getRange(r, 2, 1, 5).merge().setValue(Object.keys(persone).sort().join(', ')).setWrap(true);

  sh.getRange(LAVORO_PRIMA_RIGA - 1, 1, r - LAVORO_PRIMA_RIGA + 2, 7)
    .setBorder(true, true, true, true, true, true, '#dddddd', SpreadsheetApp.BorderStyle.SOLID);
  sh.setFrozenRows(LAVORO_PRIMA_RIGA - 1);
}


/* ============================================================================
   FOGLIO SCHEDA — una persona alla volta, modificabile
   ============================================================================ */

/**
 * Raccoglie le voci di una persona per un mese, divise in sezioni.
 * Parte dalle assegnazioni, cosi' compaiono anche le voci non compilate,
 * poi ci sovrappone quello che risulta nel registro.
 */
function vociScheda(mese, operatore) {
  var out = [], indice = {};

  /* la chiave finisce nella colonna H nascosta: serve a ritrovare la riga
     nel Registro quando correggi una cella */
  function agg(sezione, commessa, voce, unita, q, tariffa, note, chiave) {
    var k = chiave || ('REG|' + commessa + '|' + voce);
    if (indice[k]) return indice[k];
    var o = { sezione: sezione, commessa: commessa, voce: voce, unita: unita,
              q: q, tariffa: tariffa, note: note || '', chiave: k };
    indice[k] = o; out.push(o);
    return o;
  }

  /* decide in quale sezione va una voce */
  function sezioneDi(voce, unita, stato) {
    if (stato === 'Riservato') return 'RISERVATO';
    if (eSpesa(voce)) return 'SPESE';
    if (semplifica(unita) === 'fisso' || semplifica(unita) === 'fisso mensile') return 'FISSI';
    return 'LAVORI';
  }

  leggi('Assegnazioni').forEach(function (a) {
    if (String(a['Dipendente']).trim() !== operatore) return;

    var chiIns = String(a['Inserito da']).trim();
    var commessa = String(a['Commessa']).trim();
    var voce = String(a['Voce']).trim();
    var unita = String(a['Unità']).trim();
    var auto = String(a['Calcolo automatico'] || '').trim();

    var sez = (chiIns === 'Riservato') ? 'RISERVATO'
            : (chiIns === 'Sistema') ? 'FISSI' : sezioneDi(voce, unita, '');
    if (sez === 'SPESE') return;          /* le spese: una voce sola, dopo */
    var tariffa = (chiIns === 'Sistema' || chiIns === 'Riservato')
                  ? euro(a['Fisso mensile']) : euro(a['Tariffa']);
    var q = (chiIns === 'Sistema' || chiIns === 'Riservato') ? 1 : '';

    if (auto && sez === 'LAVORI') {
      var qa = quantitaAutomatica(auto, mese);
      if (qa !== null) q = qa;
    }
    agg(sez, commessa, voce, unita, q, tariffa, auto ? '(' + auto + ')' : '');
  });
  agg('SPESE', SPESA_UNICA.commessa, SPESA_UNICA.voce, SPESA_UNICA.unita, '', 1, '');

  righeRegistro(mese, { dipendente: operatore }).forEach(function (x) {
    var o = agg(sezioneDi(x.voce, x.unita, x.stato), x.commessa, x.voce, x.unita,
                '', x.tariffa, x.note);
    o.q = x.q;
    o.tariffa = x.tariffa;
    o.unita = x.unita;
    o.sezione = sezioneDi(x.voce, x.unita, x.stato);
    if (x.note) o.note = x.note;
    if (x.nuovo) o.note = (o.note + ' lavoro nuovo').trim();
    /* intervento senza pagamento: il prezzo lo scrivi tu nella colonna Prezzo */
    if (x.stato === 'Da prezzare') o.note = 'DA PREZZARE' + (o.note ? ' — ' + o.note : '');
  });

  /* bonifici e trattenute: sezione a parte, perche' vanno sottratti */
  ['bonifico', 'trattenuta'].forEach(function (tipo) {
    var v = sommaTecnica(mese, operatore, tipo);
    if (v) {
      agg('DETRAZIONI', '(' + tipo + ')',
          tipo.charAt(0).toUpperCase() + tipo.slice(1), tipo, 1, v, '');
    }
  });

  return out;
}

function preparaScheda() {
  assicuraFogli();
  var sh = SS.getSheetByName('Scheda');
  var mesi = mesiConosciuti();
  var nomi = leggi('Dipendenti').map(function (d) { return String(d['Nome']).trim(); });

  sh.getRange('B1').setNumberFormat('@').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(mesi, true).build());
  sh.getRange('B2').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(nomi, true).build());

  var mese = normalizzaMese(sh.getRange('B1').getValue());
  if (mesi.indexOf(mese) < 0) mese = mesi[0];
  var oper = String(sh.getRange('B2').getValue()).trim();
  if (nomi.indexOf(oper) < 0) oper = nomi[0];

  creaScheda(mese, oper);
  SS.setActiveSheet(sh);
  SpreadsheetApp.getUi().alert('Scheda pronta.\n\nCambia mese o operatore in B1 e B2.\n' +
    'Correggi le celle gialle: la modifica finisce subito nel Registro.');
}

function aggiornaSchedaMostrata() {
  var sh = SS.getSheetByName('Scheda');
  if (!sh) { preparaScheda(); return; }
  creaScheda(normalizzaMese(sh.getRange('B1').getValue()),
             String(sh.getRange('B2').getValue()).trim());
}

function creaScheda(mese, operatore) {
  var sh = SS.getSheetByName('Scheda') || SS.insertSheet('Scheda');

  sh.clear();
  sh.getRange('A1').setValue('Mese').setFontWeight('bold');
  sh.getRange('A2').setValue('Operatore').setFontWeight('bold');
  sh.getRange('B1').setNumberFormat('@').setValue(mese);
  sh.getRange('B2').setValue(operatore);

  /* tendine sempre aggiornate: tutti i mesi conosciuti e tutti i dipendenti */
  tendina(sh.getRange('B1'), mesiConosciuti());
  tendina(sh.getRange('B2'), leggi('Dipendenti').map(function (d) {
    return String(d['Nome']).trim();
  }).filter(function (n) { return n; }));
  sh.getRange('D1:G1').merge()
    .setValue('Le celle gialle sono modificabili: la correzione va subito nel Registro.')
    .setFontColor('#8a6d1a').setFontSize(10);

  var larghezze = [220, 150, 85, 100, 85, 95, 200, 20];
  for (var i = 0; i < larghezze.length; i++) sh.setColumnWidth(i + 1, larghezze[i]);

  var voci = vociScheda(mese, operatore);
  /* RISERVATO = voci fisse che il dipendente non vede ma che si pagano
     (rimborsi, depositi, detrazioni fisse): si sommano col loro segno.
     DETRAZIONI = bonifici gia' versati e trattenute: si sottraggono. */
  var sezioni = [['LAVORI DEL MESE', 'LAVORI'], ['COMPENSI FISSI', 'FISSI'],
                 ['SPESE', 'SPESE'],
                 ['RISERVATO — non visibile all\'operatore', 'RISERVATO'],
                 ['BONIFICI E TRATTENUTE — da togliere', 'DETRAZIONI']];

  var r = SCHEDA_PRIMA_RIGA - 1;
  sh.getRange(r, 1, 1, 7).setValues([['Luogo di lavoro', 'Voce', 'Quantità', 'Unità',
                                      'Prezzo', 'Importo', 'Note']])
    .setFontWeight('bold').setBackground('#eeeeea');
  r++;

  var totali = [];

  sezioni.forEach(function (sez) {
    var lista = voci.filter(function (v) { return v.sezione === sez[1]; });
    if (!lista.length) return;

    var riservata = (sez[1] === 'RISERVATO' || sez[1] === 'DETRAZIONI');
    sh.getRange(r, 1, 1, 7).merge().setValue(sez[0]).setFontWeight('bold')
      .setBackground(riservata ? '#fdf0d5' : '#f4f4f0');
    r++;
    var inizio = r;

    sh.getRange(r, 1, lista.length, 7).setValues(lista.map(function (v) {
      return [v.commessa, v.voce, v.q, v.unita, v.tariffa, '', v.note];
    }));
    sh.getRange(r, 8, lista.length, 1).setValues(lista.map(function (v) { return [v.chiave]; }));

    var formule = [];
    for (var i = 0; i < lista.length; i++) formule.push(['=C' + (r + i) + '*E' + (r + i)]);
    sh.getRange(r, 6, formule.length, 1).setFormulas(formule);

    sh.getRange(r, 3, lista.length, 1).setBackground('#fffde7');
    sh.getRange(r, 5, lista.length, 1).setBackground('#fffde7');
    sh.getRange(r, 7, lista.length, 1).setBackground('#fffde7');
    sh.getRange(r, 5, lista.length, 2).setNumberFormat('#,##0.00 €');
    r += lista.length;

    sh.getRange(r, 1).setValue('Totale ' + sez[0].split(' ')[0].toLowerCase()).setFontWeight('bold');
    sh.getRange(r, 6).setFormula('=SUM(F' + inizio + ':F' + (r - 1) + ')')
      .setNumberFormat('#,##0.00 €').setFontWeight('bold');
    /* solo bonifici e trattenute si sottraggono; tutto il resto si somma */
    totali.push((sez[1] === 'DETRAZIONI' ? '-F' : '+F') + r);
    r += 2;
  });

  sh.getRange(r, 1, 1, 5).merge().setValue('TOTALE DA PAGARE')
    .setFontWeight('bold').setBackground('#1f4e79').setFontColor('#ffffff');
  sh.getRange(r, 6).setFormula(totali.length ? '=' + totali.join('') : '=0')
    .setNumberFormat('#,##0.00 €').setFontWeight('bold')
    .setBackground('#1f4e79').setFontColor('#ffffff');
  r += 2;

  var note = [];
  leggi('Registro').forEach(function (x) {
    if (normalizzaMese(x['Mese']) === mese && String(x['Dipendente']).trim() === operatore &&
        semplifica(x['Unità']) === 'nota') note.push(String(x['Note'] || ''));
  });
  if (note.length) {
    sh.getRange(r, 1).setValue('Note dell\'operatore').setFontWeight('bold');
    sh.getRange(r, 2, 1, 6).merge().setValue(note.join(' — ')).setWrap(true);
    r++;
  }

  sh.hideColumns(8);
  sh.getRange(SCHEDA_PRIMA_RIGA - 1, 1, r - SCHEDA_PRIMA_RIGA + 1, 7)
    .setBorder(true, true, true, true, true, true, '#dddddd', SpreadsheetApp.BorderStyle.SOLID);
  return r;
}


/* ============================================================================
   REAZIONE ALLE MODIFICHE
   ============================================================================ */

/**
 * Parte da sola a ogni modifica del foglio.
 * Si occupa di quattro cose:
 *   1. rinomina di una commessa, propagata dappertutto
 *   2. correzioni fatte nella Scheda, riportate nel Registro
 *   3. bonifici e trattenute scritti in Paghe
 *   4. cambio delle tendine in Scheda, Paghe e Lavoro
 */
function onEdit(e) {
  try {
    var sh = e.range.getSheet(), nome = sh.getName();
    var riga = e.range.getRow(), col = e.range.getColumn();

    /* --- Tabella fatture e Margini e utile (Prospetti.gs) --- */
    if (nome === 'Tabella fatture' && typeof modificaTabellaFatture_ === 'function') { modificaTabellaFatture_(e); return; }
    if (nome === 'Margini e utile' && typeof modificaMargini_ === 'function') { modificaMargini_(e); return; }

    /* --- 1. rinomina di una commessa --- */
    if (nome === 'Commesse') {
      if (col !== 2 || riga < 2) return;
      if (e.range.getNumRows() > 1 || e.range.getNumColumns() > 1) return;
      var vecchio = String(e.oldValue === undefined ? '' : e.oldValue).trim();
      var nuovo = String(e.range.getValue() || '').trim();
      if (!vecchio || !nuovo || vecchio === nuovo) return;
      var n = rinominaCommessa(vecchio, nuovo);
      if (n) SS.toast(n + ' righe aggiornate da "' + vecchio + '" a "' + nuovo + '".',
                      'Commessa rinominata', 6);
      return;
    }

    /* --- 4a. tendine della Scheda --- */
    if (nome === 'Scheda') {
      if (riga <= 2 && col === 2) {
        creaScheda(normalizzaMese(sh.getRange('B1').getValue()),
                   String(sh.getRange('B2').getValue()).trim());
        return;
      }
      /* --- 2. correzione di una voce --- */
      if (riga < SCHEDA_PRIMA_RIGA) return;
      if (col !== 3 && col !== 5 && col !== 7) return;

      var chiave = String(sh.getRange(riga, 8).getValue()).trim();
      if (!chiave) return;

      var mese = normalizzaMese(sh.getRange('B1').getValue());
      var operatore = String(sh.getRange('B2').getValue()).trim();
      var q = Number(sh.getRange(riga, 3).getValue()) || 0;
      var prezzo = Number(sh.getRange(riga, 5).getValue()) || 0;
      var note = String(sh.getRange(riga, 7).getValue() || '');
      var unita = String(sh.getRange(riga, 4).getValue() || 'ore');

      if (semplifica(unita) === 'bonifico' || semplifica(unita) === 'trattenuta') {
        scriviTecnica(mese, operatore, semplifica(unita), euro(q * prezzo));
      } else {
        var p = chiave.split('|');
        scriviRegistro(mese, operatore, p[1], p[2], unita, q, prezzo, note);
      }
      return;
    }

    /* --- 4b. tendina di Paghe e 3. bonifici --- */
    if (nome === 'Paghe') {
      if (riga === 1 && col === 2) {
        creaPaghe(normalizzaMese(sh.getRange('B1').getValue()));
        return;
      }
      if (riga < PAGHE_PRIMA_RIGA) return;
      if (col !== 6 && col !== 7) return;

      var dip = String(sh.getRange(riga, 1).getValue()).trim();
      if (!dip || dip === 'TOTALE') return;
      var m2 = normalizzaMese(sh.getRange('B1').getValue());
      var tipo = (col === 6) ? 'bonifico' : 'trattenuta';
      scriviTecnica(m2, dip, tipo, euro(sh.getRange(riga, col).getValue()));
      return;
    }

    /* --- 4c. tendine del foglio Lavoro --- */
    if (nome === 'Lavoro') {
      if (riga <= 2 && col === 2) {
        creaLavoro(String(sh.getRange('B1').getValue()).trim(),
                   normalizzaMese(sh.getRange('B2').getValue()));
      }
      return;
    }

  } catch (err) {
    /* un errore qui non deve mai bloccare il foglio */
  }
}

/** Aggiorna una riga del Registro, o ne crea una se non esiste. */
function scriviRegistro(mese, operatore, commessa, voce, unita, q, tariffa, note) {
  var sh = SS.getSheetByName('Registro');
  var dati = sh.getDataRange().getValues();

  for (var i = 1; i < dati.length; i++) {
    if (normalizzaMese(dati[i][1]) === mese && String(dati[i][2]).trim() === operatore &&
        String(dati[i][3]).trim() === commessa && String(dati[i][4]).trim() === voce) {
      sh.getRange(i + 1, 6).setValue(q);
      sh.getRange(i + 1, 8).setValue(tariffa);
      sh.getRange(i + 1, 9).setFormula('=F' + (i + 1) + '*H' + (i + 1));
      sh.getRange(i + 1, 12).setValue(note);

      /* segno la riga come corretta a mano: l'app non la sovrascrivera' */
      var stato = String(dati[i][10]).trim();
      if (stato !== 'Automatico' && stato !== 'Riservato') sh.getRange(i + 1, 11).setValue('Corretto');
      return;
    }
  }

  if (!q) return;

  var n = sh.getLastRow() + 1;
  sh.getRange(n, 2).setNumberFormat('@');
  sh.appendRow([new Date(), mese, operatore, commessa, voce, q, unita, tariffa, 0,
                'No', 'Corretto', note, 'correzione manuale']);
  sh.getRange(n, 9).setFormula('=F' + n + '*H' + n);
}


/* ============================================================================
   COMMESSE
   ============================================================================ */

/** Elenco dei nomi in Commesse. Con true esclude le voci di servizio. */
function elencoCommesse(escludiServizio) {
  var out = [];
  leggi('Commesse').forEach(function (c) {
    var n = String(c['Nome'] || '').trim();
    if (!n || out.indexOf(n) >= 0) return;
    if (escludiServizio && (VOCI_GENERALI.indexOf(n) >= 0 || n.charAt(0) === '(')) return;
    if (escludiServizio && String(c['Attiva'] || 'SI').toUpperCase().trim() === 'NO') return;
    out.push(n);
  });
  out.sort(function (a, b) { return a.toUpperCase() < b.toUpperCase() ? -1 : 1; });
  return out;
}

/**
 * Quanto due nomi si somigliano, da 0 a 1.
 * Confronta le coppie di lettere dopo aver sciolto le abbreviazioni,
 * cosi' "Cond. Rossi" e "Condominio Rossi" risultano quasi uguali.
 */
function similitudine(a, b) {
  function pulisci(s) {
    s = String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
    s = ' ' + s.replace(/\s+/g, ' ').trim() + ' ';
    s = s.replace(/ cond /g, ' condominio ').replace(/ app /g, ' appartamento ')
         .replace(/ costr /g, ' costruzioni ').replace(/ uff /g, ' ufficio ');
    return s.replace(/\s+/g, ' ').trim();
  }
  var x = pulisci(a), y = pulisci(b);
  if (x === y) return 1;
  var px = {}, n = 0, comuni = 0;
  for (var i = 0; i < x.length - 1; i++) { px[x.substr(i, 2)] = (px[x.substr(i, 2)] || 0) + 1; n++; }
  for (var j = 0; j < y.length - 1; j++) {
    var k = y.substr(j, 2);
    if (px[k]) { px[k]--; comuni++; }
  }
  var tot = n + (y.length - 1);
  return tot ? (2 * comuni) / tot : 0;
}

/** Mette la tendina in Assegnazioni e prepara il foglio dei nomi da sistemare. */
function collegaCommesse() {
  var ui = SpreadsheetApp.getUi();
  assicuraFogli();

  var shC = SS.getSheetByName('Commesse'), shA = SS.getSheetByName('Assegnazioni');
  if (!shC || !shA) { ui.alert('Manca il foglio Commesse o Assegnazioni.'); return; }

  var lista = elencoCommesse();
  VOCI_GENERALI.forEach(function (v) {
    if (lista.indexOf(v) < 0) { shC.appendRow(['SERV', v, 'Voce di servizio', 'SI']); lista.push(v); }
  });

  var righe = Math.max(shA.getMaxRows() - 1, 1);

  shA.getRange(2, 2, righe, 1).setDataValidation(
    SpreadsheetApp.newDataValidation()
      .requireValueInRange(shC.getRange('B2:B'), true)
      .setAllowInvalid(false)
      .setHelpText('Scegli una commessa dall\'elenco. Per aggiungerne una nuova, ' +
                   'inseriscila prima nel foglio Commesse.')
      .build());

  var testaA = shA.getRange(1, 1, 1, shA.getLastColumn()).getValues()[0]
                  .map(function (x) { return String(x).trim(); });
  var iU = testaA.indexOf('Unità');
  if (iU >= 0) {
    shA.getRange(2, iU + 1, righe, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(UNITA, true)
        .setAllowInvalid(true).build());
  }

  shA.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND(LEN($B2)>0,COUNTIF(Commesse!$B:$B,$B2)=0)')
    .setBackground('#f8d7da')
    .setRanges([shA.getRange(2, 2, righe, 1)])
    .build()]);

  var conteggio = {};
  leggi('Assegnazioni').forEach(function (a) {
    var n = String(a['Commessa'] || '').trim();
    if (n) conteggio[n] = (conteggio[n] || 0) + 1;
  });
  var mancanti = Object.keys(conteggio).filter(function (n) { return lista.indexOf(n) < 0; });
  mancanti.sort();

  var sh = SS.getSheetByName('Controllo commesse') || SS.insertSheet('Controllo commesse');
  sh.clear();
  sh.getRange(1, 1, 1, 5).setValues([['Nome usato in Assegnazioni', 'Righe',
                                      'Suggerimento', 'Azione da scegliere', 'Somiglianza']])
    .setFontWeight('bold').setBackground('#eeeeea');
  sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 60);
  sh.setColumnWidth(3, 300); sh.setColumnWidth(4, 300); sh.setColumnWidth(5, 100);
  sh.setFrozenRows(1);

  if (!mancanti.length) {
    sh.getRange(2, 1).setValue('Tutto a posto: ogni commessa usata esiste in Commesse.');
    ui.alert('Collegamento attivo.\n\nTutte le commesse usate esistono in Commesse.');
    return;
  }

  var scelte = ['LASCIA COSI\'', 'CREA NUOVA COMMESSA'].concat(lista);
  var valori = mancanti.map(function (n) {
    var best = '', r = 0;
    lista.forEach(function (c) {
      var s = similitudine(n, c);
      if (s > r) { r = s; best = c; }
    });
    return [n, conteggio[n], best, r >= 0.9 ? best : '', Math.round(r * 100) + '%'];
  });

  sh.getRange(2, 1, valori.length, 5).setValues(valori);
  sh.getRange(2, 4, valori.length, 1)
    .setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(scelte, true).setAllowInvalid(false).build())
    .setBackground('#fffde7');
  sh.getRange(2, 1, valori.length, 5)
    .setBorder(true, true, true, true, true, true, '#dddddd', SpreadsheetApp.BorderStyle.SOLID);

  var r2 = valori.length + 3;
  sh.getRange(r2, 1).setValue('COME PROCEDERE').setFontWeight('bold');
  sh.getRange(r2 + 1, 1).setValue('Nella colonna D scegli cosa fare: il nome giusto dall\'elenco, ' +
    '"CREA NUOVA COMMESSA" se e\' un lavoro vero che manca, oppure "LASCIA COSI\'".');
  sh.getRange(r2 + 2, 1).setValue('Il suggerimento in colonna C e\' un\'ipotesi: controllala.');
  sh.getRange(r2 + 3, 1).setValue('Poi lancia "2. Applica il controllo commesse".');

  SS.setActiveSheet(sh);
  ui.alert('Collegamento attivo.\n\n' + mancanti.length +
    ' nomi non esistono in Commesse. Li trovi nel foglio "Controllo commesse".');
}

/** Esegue le scelte fatte nella colonna D di "Controllo commesse". */
function applicaControlloCommesse() {
  var ui = SpreadsheetApp.getUi();
  var sh = SS.getSheetByName('Controllo commesse');
  if (!sh) { ui.alert('Lancia prima il comando numero 1.'); return; }

  var dati = sh.getDataRange().getValues();
  var rinomina = [], creare = [];

  for (var i = 1; i < dati.length; i++) {
    var vecchio = String(dati[i][0] || '').trim();
    var azione = String(dati[i][3] || '').trim();
    if (!vecchio || !azione || azione === 'LASCIA COSI\'') continue;
    if (azione === 'CREA NUOVA COMMESSA') creare.push(vecchio);
    else rinomina.push([vecchio, azione]);
  }

  if (!rinomina.length && !creare.length) {
    ui.alert('Non hai scelto nessuna azione nella colonna D.');
    return;
  }

  var testo = '';
  if (creare.length) testo += 'Da aggiungere a Commesse (' + creare.length + '):\n' +
    creare.slice(0, 12).map(function (x) { return '- ' + x; }).join('\n') +
    (creare.length > 12 ? '\n...' : '') + '\n\n';
  if (rinomina.length) testo += 'Da rinominare (' + rinomina.length + '):\n' +
    rinomina.slice(0, 12).map(function (x) { return '- ' + x[0] + '  ->  ' + x[1]; }).join('\n') +
    (rinomina.length > 12 ? '\n...' : '');

  if (ui.alert('Confermi?', testo, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  var shC = SS.getSheetByName('Commesse'), n = shC.getLastRow();
  creare.forEach(function (nome) {
    n++;
    shC.appendRow(['C' + ('000' + n).slice(-3), nome, 'A ore', 'SI']);
  });

  var tot = 0;
  rinomina.forEach(function (x) { tot += rinominaCommessa(x[0], x[1]); });

  ui.alert('Fatto.\n\n' + creare.length + ' commesse create.\n' +
           rinomina.length + ' nomi rinominati (' + tot + ' righe aggiornate).');
}

/** Sostituisce un nome di commessa in Assegnazioni e nel Registro. */
function rinominaCommessa(vecchio, nuovo) {
  vecchio = String(vecchio).trim();
  nuovo = String(nuovo).trim();
  if (!vecchio || !nuovo || vecchio === nuovo) return 0;

  var n = 0;
  [['Assegnazioni', 2], ['Registro', 4]].forEach(function (t) {
    var sh = SS.getSheetByName(t[0]);
    if (!sh || sh.getLastRow() < 2) return;
    var rng = sh.getRange(2, t[1], sh.getLastRow() - 1, 1);
    var v = rng.getValues(), cambiato = false;
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0]).trim() === vecchio) { v[i][0] = nuovo; n++; cambiato = true; }
    }
    if (cambiato) rng.setValues(v);
  });
  return n;
}


/* ============================================================================
   VOCE UGUALE PER TUTTI
   ============================================================================ */

/**
 * Crea la stessa voce in Assegnazioni per ogni dipendente attivo.
 * Utile per le spese o per un lavoro comune: evita di scrivere 17 righe a mano.
 * Chi ce l'ha gia' viene saltato, quindi si puo' rilanciare senza danni.
 */
function aggiungiVoceATutti() {
  var ui = SpreadsheetApp.getUi();
  var lista = elencoCommesse();

  var r1 = ui.prompt('Voce per tutti — 1 di 4',
    'Nome della commessa, esattamente come sta nel foglio Commesse.\n\n' +
    'Per le spese non legate a un luogo preciso scrivi:  (voci generali)',
    ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  var commessa = r1.getResponseText().trim();
  if (!commessa) return;

  if (lista.indexOf(commessa) < 0) {
    if (ui.alert('Commessa non trovata',
        '"' + commessa + '" non esiste nel foglio Commesse.\n\nLa aggiungo?',
        ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    var shC = SS.getSheetByName('Commesse');
    shC.appendRow(['C' + ('000' + (shC.getLastRow() + 1)).slice(-3), commessa, 'A ore', 'SI']);
  }

  var r2 = ui.prompt('Voce per tutti — 2 di 4',
    'Nome della voce.\nEsempi: Spese, Giardino, Pulizia straordinaria', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  var voce = r2.getResponseText().trim();
  if (!voce) return;

  var r3 = ui.prompt('Voce per tutti — 3 di 4',
    'Come si paga? Scrivi una di queste parole:\n\n' +
    'ore       il dipendente inserisce ore e paga oraria\n' +
    'importo   il dipendente inserisce un importo in euro',
    ui.ButtonSet.OK_CANCEL);
  if (r3.getSelectedButton() !== ui.Button.OK) return;
  var unita = (semplifica(r3.getResponseText()).indexOf('ore') === 0) ? 'ore' : 'importo in €';

  var tariffa = 1;
  if (unita === 'ore') {
    var r4 = ui.prompt('Voce per tutti — 4 di 4', 'Paga oraria in euro (es. 8)',
                       ui.ButtonSet.OK_CANCEL);
    if (r4.getSelectedButton() !== ui.Button.OK) return;
    tariffa = Number(String(r4.getResponseText()).replace(',', '.')) || 0;
    if (!tariffa) { ui.alert('Per le ore serve una paga oraria.'); return; }
  }

  var shA = SS.getSheetByName('Assegnazioni');
  var esistenti = {};
  leggi('Assegnazioni').forEach(function (a) {
    esistenti[String(a['Dipendente']).trim() + '|' + String(a['Commessa']).trim() +
              '|' + String(a['Voce']).trim()] = true;
  });

  var nCol = shA.getLastColumn(), righe = [], saltati = 0;

  dipendentiAttivi().forEach(function (nome) {
    if (esistenti[nome + '|' + commessa + '|' + voce]) { saltati++; return; }
    var riga = [];
    for (var i = 0; i < nCol; i++) riga.push('');
    riga[0] = nome; riga[1] = commessa; riga[2] = voce;
    riga[3] = unita; riga[4] = tariffa; riga[5] = ''; riga[6] = 'Dipendente';
    righe.push(riga);
  });

  if (!righe.length) { ui.alert('Tutti i dipendenti hanno gia\' questa voce.'); return; }

  shA.getRange(shA.getLastRow() + 1, 1, righe.length, nCol).setValues(righe);
  ui.alert('Fatto.\n\n' + righe.length + ' dipendenti hanno ora la voce "' + voce +
           '" su "' + commessa + '".\n' + (saltati ? saltati + ' l\'avevano gia\'.\n' : '') +
           '\nLa vedranno alla prossima apertura dell\'app.');
}


/* ============================================================================
   RIORDINO DI ASSEGNAZIONI
   ============================================================================ */

/**
 * Rimette in ordine il foglio Assegnazioni: per dipendente, poi per commessa,
 * e con le voci di spesa sempre in fondo al blocco di ogni persona.
 *
 * IMPORTANTE
 * Sposta sempre la riga INTERA. Non usare mai "Ordina intervallo" del menu
 * Dati selezionando una colonna sola: sposterebbe solo quella e i nomi
 * finirebbero attaccati alle tariffe sbagliate, senza nessun avviso.
 */
function riordinaAssegnazioni() {
  var ui = SpreadsheetApp.getUi();
  var sh = SS.getSheetByName('Assegnazioni');
  if (!sh || sh.getLastRow() < 3) { ui.alert('Il foglio Assegnazioni e\' vuoto.'); return; }

  var nRighe = sh.getLastRow() - 1;
  var nCol = sh.getLastColumn();

  if (ui.alert('Riordina Assegnazioni',
      'Riordino le ' + nRighe + ' righe per dipendente, con le spese in fondo ' +
      'a ogni persona.\n\nLe righe vengono spostate intere, quindi nulla si disallinea.\n\n' +
      'Procedo?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  /* leggo tutto e ordino le righe come blocchi interi */
  var dati = sh.getRange(2, 1, nRighe, nCol).getValues();
  var testa = sh.getRange(1, 1, 1, nCol).getValues()[0]
                .map(function (x) { return String(x).trim(); });

  var iDip = Math.max(testa.indexOf('Dipendente'), 0);
  var iCom = Math.max(testa.indexOf('Commessa'), 1);
  var iVoce = Math.max(testa.indexOf('Voce'), 2);

  var piene = dati.filter(function (r) { return String(r[iDip]).trim() !== ''; });

  piene.sort(function (a, b) {
    var da = semplifica(a[iDip]), db = semplifica(b[iDip]);
    if (da !== db) return da < db ? -1 : 1;

    /* le spese vanno sempre per ultime dentro il blocco della persona */
    var sa = eSpesa(a[iVoce]) ? 1 : 0, sb = eSpesa(b[iVoce]) ? 1 : 0;
    if (sa !== sb) return sa - sb;

    var ca = semplifica(a[iCom]), cb = semplifica(b[iCom]);
    if (ca !== cb) return ca < cb ? -1 : 1;

    var va = semplifica(a[iVoce]), vb = semplifica(b[iVoce]);
    return va < vb ? -1 : (va > vb ? 1 : 0);
  });

  /* riscrivo: prima pulisco, poi metto le righe ordinate */
  sh.getRange(2, 1, nRighe, nCol).clearContent();
  sh.getRange(2, 1, piene.length, nCol).setValues(piene);

  /* una riga di separazione visiva fra un dipendente e l'altro */
  sh.getRange(2, 1, piene.length, nCol).setBackground(null);
  var chiaro = false, precedente = '';
  for (var i = 0; i < piene.length; i++) {
    var d = semplifica(piene[i][iDip]);
    if (d !== precedente) { chiaro = !chiaro; precedente = d; }
    if (chiaro) sh.getRange(i + 2, 1, 1, nCol).setBackground('#f7f7f4');
  }

  sh.setFrozenRows(1);
  ui.alert('Fatto.\n\n' + piene.length + ' righe riordinate.\n' +
           'Ogni dipendente ha uno sfondo alternato, e le sue spese stanno in fondo.');
}


/* ============================================================================
   APERTURA DEL MESE
   ============================================================================ */

/**
 * Costruisce le righe dei compensi fissi da scrivere nel Registro per un mese.
 *
 * Prende da Assegnazioni le voci con "Inserito da" = Sistema (fissi visibili)
 * oppure Riservato (fissi nascosti al dipendente, come un rimborso o una
 * detrazione fissa). Considera solo le persone indicate (tutte, se l'elenco
 * e' vuoto) e salta le voci che esistono gia' nell'elenco "gia", cosi' non
 * crea mai doppioni e non tocca i fissi che hai corretto a mano.
 *
 * E' usata in due punti:
 *   - da "Prepara il mese", per tutti i dipendenti
 *   - da salvaMese, ogni volta che un dipendente salva: cosi' i suoi fissi
 *     finiscono nel Registro anche se "Prepara il mese" non e' stato lanciato
 */
function righeFisse(mese, persone, gia, ora) {
  var out = [];
  leggi('Assegnazioni').forEach(function (a) {
    var chi = String(a['Inserito da']).trim();
    if (chi !== 'Sistema' && chi !== 'Riservato') return;

    var persona = String(a['Dipendente']).trim();
    if (persone && persone.length && persone.indexOf(persona) < 0) return;

    var imp = euro(a['Fisso mensile']);
    if (!imp) return;   /* fisso senza importo: non scrivo una riga a zero */

    var commessa = String(a['Commessa']).trim();
    var voce = String(a['Voce']).trim();
    var k = persona + '|' + commessa + '|' + voce;
    if (gia[k]) return;
    gia[k] = true;

    out.push([ora, mese, persona, commessa, voce, 1, 'fisso', imp, imp, 'No',
              chi === 'Riservato' ? 'Riservato' : 'Automatico', '', '']);
  });
  return out;
}

/**
 * Scrive nel Registro i compensi fissi del mese per tutti i dipendenti.
 *
 * Aggiunge solo quelli che mancano: se l'hai gia' lanciato, o se un
 * dipendente ha gia' salvato, non crea doppioni. E non tocca i fissi che hai
 * corretto dalla Scheda.
 *
 * Non e' piu' obbligatorio: i fissi di una persona vengono scritti da soli
 * quando salva dall'app. Serve per chi non usa l'app, o per vedere subito
 * le Paghe complete prima che tutti abbiano inviato.
 */
function preparaMese() {
  var ui = SpreadsheetApp.getUi();
  assicuraFogli();

  var risposta = ui.prompt('Prepara il mese',
    'Per quale mese? (es. ' + mesiDisponibili()[0] + ')', ui.ButtonSet.OK_CANCEL);
  if (risposta.getSelectedButton() !== ui.Button.OK) return;
  var mese = normalizzaMese(risposta.getResponseText().trim() || mesiDisponibili()[0]);

  /* il comando a mano rimette anche i fissi che mancano (per esempio di un
     dipendente aggiunto a mese iniziato); quelli presenti non si toccano */
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var aggiunti;
  try {
    aggiunti = scriviFissiDelMese_(mese);
    segnaFissiPreparati_([mese]);
  } finally {
    lock.releaseLock();
  }

  /* segnalo i fissi senza importo: valgono zero e vanno completati */
  var senzaImporto = [];
  leggi('Assegnazioni').forEach(function (a) {
    var chi = String(a['Inserito da']).trim();
    if ((chi === 'Sistema' || chi === 'Riservato') && !euro(a['Fisso mensile'])) {
      senzaImporto.push(String(a['Dipendente']).trim() + ' - ' + String(a['Commessa']).trim());
    }
  });

  var c = contaGiorni(mese);
  var testo = 'Mese ' + mese + ' pronto.\n\n' + aggiunti + ' compensi fissi aggiunti ' +
              '(quelli gia\' presenti non sono stati toccati).\n\n' +
              'Calendario: ' + c.totali + ' giorni, ' + c.feriali + ' feriali, ' +
              c.festivi + ' festivi.\n\nI bonifici li scrivi nel foglio Paghe.';
  if (senzaImporto.length) {
    testo += '\n\nATTENZIONE: ' + senzaImporto.length + ' fissi in Assegnazioni non hanno ' +
             'l\'importo nella colonna "Fisso mensile" e quindi valgono zero:\n' +
             senzaImporto.slice(0, 10).join('\n') + (senzaImporto.length > 10 ? '\n...' : '');
  }
  ui.alert(testo);
}

/**
 * Scrive nel Registro i fissi che mancano in un mese, per i dipendenti attivi.
 * Quelli gia' presenti (anche se corretti o messi a zero) non si toccano.
 * Va chiamata con il lucchetto preso. Restituisce quante righe ha aggiunto.
 */
function scriviFissiDelMese_(mese) {
  var persone = dipendentiAttivi();
  if (!persone.length) return 0;
  dimenticaLetture_();
  var gia = {};
  leggi('Registro').forEach(function (r) {
    if (normalizzaMese(r['Mese']) !== mese) return;
    gia[String(r['Dipendente']).trim() + '|' + String(r['Commessa']).trim() + '|' +
        String(r['Voce']).trim()] = true;
  });

  var nuove = righeFisse(mese, persone, gia, new Date());
  if (!nuove.length) return 0;

  var sh = SS.getSheetByName('Registro');
  var prima = sh.getLastRow() + 1;
  sh.getRange(prima, 2, nuove.length, 1).setNumberFormat('@');   /* il mese resta testo */
  sh.getRange(prima, 1, nuove.length, nuove[0].length).setValues(nuove);
  var f = [];
  for (var i = 0; i < nuove.length; i++) f.push(['=F' + (prima + i) + '*H' + (prima + i)]);
  sh.getRange(prima, 9, nuove.length, 1).setFormulas(f).setNumberFormat('#,##0.00');
  dimenticaLetture_();
  return nuove.length;
}


/* ----------------------------------------------------------------------------
   I FISSI DA SOLI, A INIZIO MESE

   Il primo giorno del mese, alla prima occasione (una pagina dell'app aperta
   da chiunque, il foglio aperto da te, l'aggiornamento notturno del file del
   titolare), i compensi fissi di tutti i dipendenti attivi vanno nel Registro:
   e' come lanciare "Prepara il mese", ma da solo. Cosi' chi ha solo fissi e
   non apre mai l'app risulta lo stesso, nel master e nelle Paghe.

   Ogni mese si prepara UNA volta sola: se poi metti un fisso a zero, o
   cancelli la riga, non torna. Il mese prima si prepara solo se non era mai
   stato fatto e se e' ancora aperto (fino al giorno GIORNO_SBLOCCO).
   Per tutto il resto del mese costa una sola lettura delle impostazioni.
   ---------------------------------------------------------------------------- */

var PROP_FISSI = 'fissiPreparati';

function fissiAutomatici_() {
  try {
    var props = PropertiesService.getScriptProperties();
    if (!mesiFissiDaPreparare_(props.getProperty(PROP_FISSI)).length) return 0;

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) return 0;          /* li sta gia' scrivendo un'altra richiesta */
    try {
      var mesi = mesiFissiDaPreparare_(props.getProperty(PROP_FISSI));
      var n = 0;
      mesi.forEach(function (m) { n += scriviFissiDelMese_(m); });
      segnaFissiPreparati_(mesi);
      return n;
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return 0;     /* non deve mai bloccare la pagina che l'ha chiamata */
  }
}

function mesiFissiDaPreparare_(fatti) {
  fatti = String(fatti || '');
  var oggi = new Date(), out = [];
  var corrente = meseCorrente();
  if (fatti.indexOf('|' + corrente + '|') < 0) out.push(corrente);
  if (oggi.getDate() < GIORNO_SBLOCCO) {
    var prima = etichettaMese(new Date(oggi.getFullYear(), oggi.getMonth() - 1, 1));
    if (fatti.indexOf('|' + prima + '|') < 0) out.push(prima);
  }
  return out;
}

/** Ricorda i mesi gia' preparati (gli ultimi 12 bastano). */
function segnaFissiPreparati_(mesi) {
  var props = PropertiesService.getScriptProperties();
  var elenco = String(props.getProperty(PROP_FISSI) || '').split('|').filter(function (x) { return x; });
  mesi.forEach(function (m) { if (elenco.indexOf(m) < 0) elenco.push(m); });
  props.setProperty(PROP_FISSI, '|' + elenco.slice(-12).join('|') + '|');
}


/* ============================================================================
   ARCHIVIO
   ============================================================================ */

/** Crea un foglio Google nuovo con una scheda per dipendente. */
function creaFileDelMese() {
  var ui = SpreadsheetApp.getUi();
  var risposta = ui.prompt('File del mese',
    'Per quale mese? (es. ' + mesiDisponibili()[0] + ')', ui.ButtonSet.OK_CANCEL);
  if (risposta.getSelectedButton() !== ui.Button.OK) return;
  var mese = normalizzaMese(risposta.getResponseText().trim() || mesiDisponibili()[0]);

  var nomi = [];
  righeRegistro(mese).forEach(function (r) {
    if (nomi.indexOf(r.dipendente) < 0) nomi.push(r.dipendente);
  });
  if (!nomi.length) { ui.alert('Nessun dato per ' + mese + '.'); return; }
  nomi.sort();

  var nuovo = SpreadsheetApp.create('Ore ' + mese);
  var riepilogo = nuovo.getSheets()[0].setName('Riepilogo');
  var righeRiep = [['Operatore', 'Lavori', 'Fissi', 'Spese', 'Bonifici e trattenute', 'Netto']];

  nomi.forEach(function (nome) {
    var voci = vociScheda(mese, nome).filter(function (v) {
      return (Number(v.q) || 0) !== 0;
    });
    var sh = nuovo.insertSheet(nome.substring(0, 90));
    var t = [[nome, '', '', '', '', ''], [mese, '', '', '', '', ''], ['', '', '', '', '', ''],
             ['Luogo di lavoro', 'Voce', 'Quantità', 'Unità', 'Prezzo', 'Importo']];
    var tot = { LAVORI: 0, FISSI: 0, SPESE: 0, RISERVATO: 0, DETRAZIONI: 0 };

    ['LAVORI', 'FISSI', 'SPESE', 'RISERVATO', 'DETRAZIONI'].forEach(function (sez) {
      var lista = voci.filter(function (v) { return v.sezione === sez; });
      if (!lista.length) return;
      t.push([sez, '', '', '', '', '']);
      lista.forEach(function (v) {
        var imp = euro((Number(v.q) || 0) * (Number(v.tariffa) || 0));
        tot[sez] += imp;
        t.push([v.commessa, v.voce, Number(v.q) || 0, v.unita, euro(v.tariffa), imp]);
      });
      t.push(['Totale ' + sez.toLowerCase(), '', '', '', '', euro(tot[sez])]);
      t.push(['', '', '', '', '', '']);
    });

    /* i fissi riservati si sommano col loro segno, bonifici e trattenute si tolgono */
    var netto = euro(tot.LAVORI + tot.FISSI + tot.SPESE + tot.RISERVATO - tot.DETRAZIONI);
    t.push(['NETTO DA PAGARE', '', '', '', '', netto]);

    sh.getRange(1, 1, t.length, 6).setValues(t);
    sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
    sh.getRange(4, 1, 1, 6).setFontWeight('bold').setBackground('#eeeeea');
    sh.getRange(t.length, 1, 1, 6).setFontWeight('bold').setBackground('#1f4e79')
      .setFontColor('#ffffff');
    sh.getRange(5, 5, t.length, 2).setNumberFormat('#,##0.00 €');
    sh.setColumnWidth(1, 220); sh.setColumnWidth(2, 150);

    righeRiep.push([nome, euro(tot.LAVORI), euro(tot.FISSI + tot.RISERVATO), euro(tot.SPESE),
                    euro(tot.DETRAZIONI), netto]);
  });

  riepilogo.getRange(1, 1, righeRiep.length, 6).setValues(righeRiep);
  riepilogo.getRange(1, 1, 1, 6).setFontWeight('bold').setBackground('#eeeeea');
  riepilogo.getRange(2, 2, righeRiep.length, 5).setNumberFormat('#,##0.00 €');
  riepilogo.setColumnWidth(1, 220); riepilogo.setFrozenRows(1);

  ui.alert('File creato: "Ore ' + mese + '"\n\n' + nomi.length + ' schede. Lo trovi in Drive.');
}

/** Salva un PDF per ogni operatore in una cartella di Drive. */
function esportaSchede() {
  var ui = SpreadsheetApp.getUi();
  var risposta = ui.prompt('Esporta schede in PDF',
    'Per quale mese? (es. ' + mesiDisponibili()[0] + ')', ui.ButtonSet.OK_CANCEL);
  if (risposta.getSelectedButton() !== ui.Button.OK) return;
  var mese = normalizzaMese(risposta.getResponseText().trim() || mesiDisponibili()[0]);

  var sh = SS.getSheetByName('Scheda');
  if (!sh) { preparaScheda(); sh = SS.getSheetByName('Scheda'); }

  var nomeCartella = 'Schede ' + mese;
  var cartelle = DriveApp.getFoldersByName(nomeCartella);
  var cartella = cartelle.hasNext() ? cartelle.next() : DriveApp.createFolder(nomeCartella);

  var nomi = [];
  righeRegistro(mese).forEach(function (r) {
    if (nomi.indexOf(r.dipendente) < 0) nomi.push(r.dipendente);
  });
  if (!nomi.length) { ui.alert('Nessun dato per ' + mese + '.'); return; }

  var url = 'https://docs.google.com/spreadsheets/d/' + SS.getId() + '/export?format=pdf&gid=' +
            sh.getSheetId() + '&portrait=true&fitw=true&gridlines=false&sheetnames=false' +
            '&printtitle=false&pagenumbers=false&top_margin=0.5&bottom_margin=0.5';
  var token = ScriptApp.getOAuthToken();

  nomi.sort().forEach(function (nome) {
    creaScheda(mese, nome);
    SpreadsheetApp.flush();   /* senza questo il PDF uscirebbe coi dati vecchi */
    var pdf = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + token } }).getBlob();
    pdf.setName('Scheda ' + nome + ' - ' + mese + '.pdf');
    cartella.createFile(pdf);
  });

  ui.alert('Fatto: ' + nomi.length + ' schede nella cartella Drive "' + nomeCartella + '".');
}


/* ============================================================================
   MANUTENZIONE
   ============================================================================ */

/* Voci le cui quantita' si ricavano dal calendario. */
var AUTO_PER_VOCE = { 'benzina (rimborso)': 'giorni mese', 'numero giorni benzina': 'giorni mese',
                      'interventi feriali': 'giorni feriali', 'feriali': 'giorni feriali',
                      'interventi festivi': 'giorni festivi', 'festivi': 'giorni festivi' };

/* Voci che restano nascoste al dipendente. */
var VOCI_RISERVATE = ['bonifico', 'detrazione', 'deposito', 'trattenuta'];

/**
 * Sistema e semplifica il foglio:
 *   - toglie da Dipendenti le colonne che non servono piu'
 *   - porta i vecchi Movimenti dentro il Registro e cancella il foglio
 *   - elimina i vecchi Riepilogo e Riepilogo Ore
 *   - uniforma tutte le voci di spesa
 *   - rimette a testo la colonna Mese
 * Si puo' rilanciare quando si vuole.
 */
function aggiornaStruttura() {
  assicuraFogli();
  var ui = SpreadsheetApp.getUi(), esito = [];

  /* --- 1. Dipendenti: tolgo Email, Gruppo, Bonifico --- */
  var shD = SS.getSheetByName('Dipendenti');
  /* Gruppo NON si toglie piu': serve alle persone che lavorano in coppia */
  var daTogliere = ['Email', 'Bonifico'];
  var tolte = 0;
  for (var giro = 0; giro < daTogliere.length; giro++) {
    var testa = shD.getRange(1, 1, 1, Math.max(shD.getLastColumn(), 1)).getValues()[0]
                   .map(function (x) { return String(x).trim(); });
    var idx = -1;
    testa.forEach(function (t, i) { if (daTogliere.indexOf(t) >= 0 && idx < 0) idx = i; });
    if (idx >= 0) { shD.deleteColumn(idx + 1); tolte++; giro--; }
  }
  /* la colonna Attivo invece serve: la creo se manca */
  var testaD = shD.getRange(1, 1, 1, Math.max(shD.getLastColumn(), 1)).getValues()[0]
                  .map(function (x) { return String(x).trim(); });
  if (testaD.indexOf('Attivo') < 0) {
    shD.insertColumnAfter(1);
    shD.getRange(1, 2).setValue('Attivo').setFontWeight('bold');
    testaD = shD.getRange(1, 1, 1, shD.getLastColumn()).getValues()[0]
                .map(function (x) { return String(x).trim(); });
  }
  var iAtt = testaD.indexOf('Attivo') + 1;
  var nAtt = 0;
  for (var r = 2; r <= shD.getLastRow(); r++) {
    if (String(shD.getRange(r, 1).getValue()).trim() === '') continue;
    if (!String(shD.getRange(r, iAtt).getValue()).trim()) {
      shD.getRange(r, iAtt).setValue('SI'); nAtt++;
    }
  }
  esito.push('Dipendenti: ' + tolte + ' colonne tolte, ' + nAtt + ' segnati attivi.');

  /* --- 2. Movimenti: li porto nel Registro e cancello il foglio --- */
  var shM = SS.getSheetByName('Movimenti');
  var nMov = 0;
  if (shM) {
    leggi('Movimenti').forEach(function (m) {
      var imp = Number(m['Importo']) || 0;
      if (!imp) return;
      var tipo = (semplifica(m['Tipo']) === 'bonifico') ? 'bonifico' : 'trattenuta';
      scriviTecnica(normalizzaMese(m['Mese']), String(m['Dipendente']).trim(),
                    tipo, Math.abs(imp));
      nMov++;
    });
    SS.deleteSheet(shM);
    esito.push('Movimenti: ' + nMov + ' voci spostate nel Registro, foglio eliminato.');
  }

  /* --- 3. elimino i vecchi riepiloghi --- */
  var eliminati = [];
  ['Riepilogo', 'Riepilogo Ore'].forEach(function (n) {
    var s = SS.getSheetByName(n);
    if (s) { SS.deleteSheet(s); eliminati.push(n); }
  });
  if (eliminati.length) esito.push('Eliminati: ' + eliminati.join(', ') + '.');

  /* --- 4. Assegnazioni: spese uniformate e calcoli automatici --- */
  var shA = SS.getSheetByName('Assegnazioni');
  var testaA = shA.getRange(1, 1, 1, Math.max(shA.getLastColumn(), 1)).getValues()[0]
                  .map(function (x) { return String(x).trim(); });
  if (testaA.indexOf('Calcolo automatico') < 0) {
    testaA.push('Calcolo automatico');
    shA.getRange(1, testaA.length).setValue('Calcolo automatico').setFontWeight('bold');
  }

  var iVoce = testaA.indexOf('Voce'), iUn = testaA.indexOf('Unità');
  var iChi = testaA.indexOf('Inserito da'), iAuto = testaA.indexOf('Calcolo automatico');
  var datiA = shA.getRange(1, 1, shA.getLastRow(), testaA.length).getValues();
  var nAuto = 0, nRis = 0, nSpe = 0;

  for (var r2 = 1; r2 < datiA.length; r2++) {
    if (String(datiA[r2][0]).trim() === '') continue;
    var voce = semplifica(datiA[r2][iVoce]);

    if (AUTO_PER_VOCE[voce] && !String(datiA[r2][iAuto] || '').trim()) {
      shA.getRange(r2 + 1, iAuto + 1).setValue(AUTO_PER_VOCE[voce]); nAuto++;
    }
    if (VOCI_RISERVATE.indexOf(voce) >= 0 && String(datiA[r2][iChi]).trim() !== 'Riservato') {
      shA.getRange(r2 + 1, iChi + 1).setValue('Riservato'); nRis++;
    }
    /* ogni variante di spesa diventa la stessa cosa: voce "Spese" a importo */
    if (voce.indexOf('spes') === 0) {
      if (String(datiA[r2][iVoce]).trim() !== 'Spese') shA.getRange(r2 + 1, iVoce + 1).setValue('Spese');
      if (semplifica(datiA[r2][iUn]) !== 'importo in €') {
        shA.getRange(r2 + 1, iUn + 1).setValue('importo in €');
      }
      if (String(datiA[r2][iChi]).trim() !== 'Dipendente') {
        shA.getRange(r2 + 1, iChi + 1).setValue('Dipendente');
      }
      nSpe++;
    }
  }
  esito.push('Assegnazioni: ' + nAuto + ' calcoli automatici, ' + nRis + ' voci riservate, ' +
             nSpe + ' voci di spesa uniformate.');

  /* --- 5. colonna Mese a testo --- */
  var shR = SS.getSheetByName('Registro');
  var nM = 0;
  if (shR && shR.getLastRow() > 1) {
    var rng = shR.getRange(2, 2, shR.getLastRow() - 1, 1);
    var v = rng.getValues();
    var nuovi = v.map(function (x) {
      var m = normalizzaMese(x[0]);
      if (m !== String(x[0])) nM++;
      return [m];
    });
    rng.setNumberFormat('@').setValues(nuovi);
    formuleImporto(shR, shR.getLastRow() - 1);
  }
  colonnaMeseTesto(shR, 2);
  esito.push('Registro: ' + nM + ' mesi riportati a testo.');

  /* --- 6. rifaccio i fogli di riepilogo --- */
  scriviLeggimi(true);
  esito.push('\nOra apri Paghe e Lavoro dal menu per generarli la prima volta.');

  ui.alert('Struttura semplificata', esito.join('\n'), ui.ButtonSet.OK);
}

/**
 * Riscrive il foglio LEGGIMI con le istruzioni aggiornate.
 * Va rilanciato ogni volta che cambia qualcosa nel funzionamento.
 */
function scriviLeggimi(silenzioso) {
  var sh = SS.getSheetByName('LEGGIMI') || SS.insertSheet('LEGGIMI', 0);
  sh.clear();
  sh.setColumnWidth(1, 900);

  var T = [
   ['GESTIONE ORE — istruzioni', 't'],
   ['', ''],
   ['A COSA SERVE', 's'],
   ['I dipendenti inseriscono le ore dal telefono con un link personale.', ''],
   ['Tutto finisce nel foglio Registro, da cui nascono le schede e le paghe.', ''],
   ['', ''],

   ['COSA FAI OGNI MESE', 's'],
   ['1. I compensi fissi si scrivono da soli all\'inizio del mese, per tutti i dipendenti', ''],
   ['   attivi, anche per chi non apre mai l\'app. Per togliere un fisso in un mese', ''],
   ['   mettilo a zero (non torna). Prepara il mese serve solo per i fissi aggiunti', ''],
   ['   in Assegnazioni a mese iniziato: aggiunge quelli mancanti e non tocca gli altri.', ''],
   ['2. Durante il mese i dipendenti compilano dal telefono.', ''],
   ['3. A fine mese: apri il foglio Paghe, scegli il mese e scrivi i bonifici.', ''],
   ['   Il netto in busta si calcola da solo.', ''],
   ['4. Se qualcuno ha dichiarato un lavoro nuovo: Approva i lavori nuovi.', ''],
   ['5. Per archiviare: Crea il file del mese, oppure Esporta le schede in PDF.', ''],
   ['6. Per il titolare: Aggiorna il file del titolare (o accendi l\'aggiornamento', ''],
   ['   automatico, che lo riscrive ogni notte).', ''],
   ['', ''],

   ['I FOGLI, UNO PER UNO', 's'],
   ['', ''],
   ['Conti — quanto si guadagna ogni mese (lo scrive il link master, scheda Lavori).', 'g'],
   ['   Canone: quanto paga il cliente al mese, IVA esclusa, dal mese indicato in poi.', ''],
   ['      Quando cambia si aggiunge una riga: i mesi prima restano com\'erano.', ''],
   ['   Extra: un incasso in piu\' su un lavoro, solo in quel mese. Costo: F24, consulente...', ''],
   ['', ''],
   ['Dipendenti — chi puo\' entrare nell\'app.', 'g'],
   ['   Nome: come compare ovunque nel sistema.', ''],
   ['   Attivo: scrivi NO quando una persona smette di lavorare con te.', ''],
   ['      Sparisce dall\'app e dalle paghe, ma i mesi passati restano.', ''],
   ['      Non cancellare la riga, o perderesti lo storico.', ''],
   ['   Codice: quello delle ore del mese (o degli interventi).', ''],
   ['   Codice timbrature e Codice deposito: uno per parte dell\'app.', ''],
   ['   Timbra: vuota o SI = puo\' timbrare (vale per tutti). Scrivi NO solo per toglierla a qualcuno.', ''],
   ['   Link personale: contiene i tre codici. Va mandato su WhatsApp, solo a quella persona.', ''],
   ['   Bonifico fisso: vuota per quasi tutti. Se ci scrivi un importo (per esempio 350 per chi', ''],
   ['      ha le detrazioni), i bonifici letti dal PDF dei cedolini usano questo e non il netto.', ''],
   ['      Codici e link li crea il comando Crea i link personali. Un codice dato non cambia mai.', ''],
   ['   Gruppo: solo per chi lavora sempre in coppia. Due persone con lo stesso', ''],
   ['      valore condividono le ore: una inserisce, valgono per entrambe,', ''],
   ['      ognuna pagata con la sua tariffa. Per chi lavora da solo resta vuoto.', ''],
   ['   Pagina: vuota per chi segna le ore del mese. Scrivi interventi per chi', ''],
   ['      lavora a chiamata (colonna Pagina = interventi): il suo link apre la pagina a interventi.', ''],
   ['      I suoi costi sui lavori contano come altri servizi, non come pulizia (scheda Margini).', ''],
   ['', ''],
   ['Commesse — elenco dei luoghi di lavoro.', 'g'],
   ['   Se rinomini un nome qui, cambia da solo in Assegnazioni e nel Registro.', ''],
   ['   La voce (voci generali) serve per le spese non legate a un luogo preciso.', ''],
   ['   Categoria: Condominio, Ufficio, Azienda, Privato o Altro. Serve al master per', ''],
   ['      guardare solo i condomini. Se e\' vuota la propone dal nome (Condominio..., Parco...).', ''],
   ['   Lavoro principale: per le sedi di un lavoro unico (es. Fisciano -> Banca Montepruno).', ''],
   ['   Amministratore, Indirizzo, Fatturazione, Note cliente: la scheda del cliente (master > Lavori).', ''],
   ['      Nel master si vedono insieme: una riga, una spunta fatturato, un conto, un margine.', ''],
   ['', ''],
   ['Assegnazioni — il cuore del sistema: chi lavora dove e a quanto.', 'g'],
   ['   Dipendente e Commessa: chi e dove.', ''],
   ['   Voce: cosa fa. Esempi: Ore contratto, Straordinario, Spese, Giardino.', ''],
   ['   Unita\': come si paga.', ''],
   ['      ore            nell\'app compaiono due caselle: ore e paga oraria', ''],
   ['      importo in €   nell\'app compare una casella sola con l\'importo', ''],
   ['      fisso mensile  non si chiede al dipendente, lo genera il sistema', ''],
   ['   Tariffa: euro all\'ora. Per le voci a importo lascia 1.', ''],
   ['   Fisso mensile: l\'importo, solo per le voci con Inserito da = Sistema.', ''],
   ['   Inserito da:', ''],
   ['      Dipendente   la voce compare nell\'app', ''],
   ['      Sistema      compenso fisso, si scrive da solo a inizio mese', ''],
   ['      Riservato    lo genera il sistema ma il dipendente non lo vede', ''],
   ['   Calcolo automatico: riempie da solo la quantita\' col calendario.', ''],
   ['      giorni mese, giorni feriali, giorni festivi.', ''],
   ['', ''],
   ['Registro — ogni voce dichiarata e\' una riga. Non scrivere qui a mano:', 'g'],
   ['   usa la Scheda, che e\' piu\' leggibile e aggiorna il Registro da sola.', ''],
   ['   Colonna Stato: Bozza, Inviato, Automatico (fisso), Riservato,', ''],
   ['   Corretto (modificato da te: l\'app non lo sovrascrive piu\').', ''],
   ['', ''],
   ['Scheda — una persona alla volta. Scegli mese e nome in B1 e B2.', 'g'],
   ['   Le celle gialle si possono correggere: la modifica va subito nel Registro.', ''],
   ['   Il blocco RISERVATO non e\' mai visibile al dipendente.', ''],
   ['', ''],
   ['Paghe — tutti i dipendenti di un mese. Scegli il mese in B1.', 'g'],
   ['   Le colonne gialle Bonifico e Trattenute le compili tu.', ''],
   ['   Netto in busta = Totale meno Bonifico meno Trattenute.', ''],
   ['   La colonna Fissi comprende anche i fissi riservati (rimborsi, detrazioni fisse).', ''],
   ['', ''],
   ['Lavoro — un luogo di lavoro alla volta. Scegli in B1 e B2.', 'g'],
   ['   Mostra chi ci ha lavorato, quante ore, a che costo e con quali spese.', ''],
   ['   Con "tutti i mesi" vedi lo storico completo di quel lavoro.', ''],
   ['', ''],
   ['Festivi — feste locali da aggiungere a quelle nazionali.', 'g'],
   ['   Quelle nazionali e Pasquetta le conosce gia\' il programma.', ''],
   ['   Il sabato e\' considerato feriale.', ''],
   ['', ''],
   ['Controllo commesse — si riempie col comando 1. Serve a sistemare i nomi', 'g'],
   ['   usati in Assegnazioni che non esistono nel foglio Commesse.', ''],
   ['', ''],
   ['Tabella fatture — come il vecchio Excel: un cliente per riga, un mese per colonna.', 'g'],
   ['   Verde pagata, arancione da incassare, rosso da fare, grigio niente da fatturare.', ''],
   ['   Scrivi il numero in una casella per emettere la fattura, P per segnarla pagata.', ''],
   ['   Piu\' caselle: selezionale e usa il menu Fatture: segna pagate. Si rifa\' a ogni apertura.', ''],
   ['   In B2 scegli un amministratore, in B3 un cliente: la tabella mostra solo quelli.', ''],
   ['', ''],
   ['Margini e utile — il conto di ogni mese (ricavi, personale, altri costi, utile)', 'g'],
   ['   e sotto il margine di ogni lavoro. Si calcola da solo: non scriverci.', ''],
   ['   Il mese in corso si vede in grigio e non entra nei totali.', ''],
   ['', ''],
   ['Fatture — una riga per lavoro e mese fatturato (master > Lavori o Fatture).', 'g'],
   ['   Servizio vuoto = pulizia e canone; Derattizzazione o Giardino = fatturati a parte.', ''],
   ['   Numero, Importo, Documento (Fattura, Proforma, Ricevuta), Emessa il, Pagata SI/NO, Pagata il.', ''],
   ['   Una fattura di due mesi = due righe con lo stesso numero.', ''],
   ['', ''],
   ['Servizi — derattizzazioni e giardini a calendario (master > Calendario).', 'g'],
   ['   Ogni (giorni): le trappole, es. 90. Interventi estivi/invernali: i giardini.', ''],
   ['   Prezzo e Prezzo per (intervento, mese, trimestre, anno); Paga operatore a intervento.', ''],
   ['Servizi fatti — ogni ricarica o giardino fatto. Lo scrive l\'operatore col tasto Fatto,', 'g'],
   ['   e la sua paga va da sola nel Registro. Quelli importati dai file non hanno paga.', ''],
   ['', ''],
   ['Importazione — solo per importare una volta i file della cooperativa', 'g'],
   ['   (comandi Importa dai file 1 e 2). Dopo si puo\' cancellare, con i file', ''],
   ['   Importazione e DatiImportazione dello script: i due comandi spariscono dal menu.', ''],
   ['', ''],

   ['COME CAMBIARE LE COSE', 's'],
   ['Aggiungere un dipendente: comando Aggiungi un dipendente.', ''],
   ['   Ti chiede il nome e se lavora in coppia, poi crea riga, codice e link.', ''],
   ['   Resta da fare a mano: i suoi lavori in Assegnazioni.', ''],
   ['Togliere un dipendente: scrivi NO nella colonna Attivo. Non cancellare la riga.', ''],
   ['Cambiare una tariffa: colonna Tariffa in Assegnazioni. Vale dal prossimo invio.', ''],
   ['Aggiungere un luogo di lavoro: riga in Commesse, poi una riga in Assegnazioni', ''],
   ['   per ogni persona che ci lavora.', ''],
   ['Aggiungere la stessa voce a tutti: comando Assegna una voce a tutti.', ''],
   ['Togliere una voce a qualcuno: cancella la sua riga in Assegnazioni.', ''],
   ['Nessuna di queste cose richiede di ripubblicare l\'app.', ''],
   ['', ''],

   ['PAGINA A INTERVENTI (lavori a chiamata)', 's'],
   ['Per chi ha interventi nella colonna Pagina di Dipendenti.', ''],
   ['Registra un intervento alla volta: tipo di lavoro, data, luogo, informazioni, note', ''],
   ['   e il pagamento se lo conosce. Se lo lascia vuoto, la riga e\' DA PREZZARE:', ''],
   ['   la vedi segnata nella Scheda e nella colonna Da controllare delle Paghe.', ''],
   ['   Il prezzo lo scrivi tu nella Scheda, colonna Prezzo.', ''],
   ['I tipi di lavoro si cambiano nel foglio Tipi intervento (NO in Attivo per nasconderne uno).', ''],
   ['Il dipendente puo\' cancellare un suo intervento finche\' non l\'hai corretto tu.', ''],
   ['', ''],

   ['L\'APP UNICA (su GitHub, insieme alle timbrature)', 's'],
   ['Un solo link per persona, con il logo della cooperativa. Dentro sceglie cosa fare:', ''],
   ['   Timbra          entrata e uscita dal cantiere (QR e posizione)', ''],
   ['   Ore del mese    con le ore timbrate gia\' proposte: le controlla e le conferma.', ''],
   ['                   In busta vanno quelle confermate. Chi lavora a chiamata vede Interventi.', ''],
   ['   Deposito        segna il materiale preso, e per quale lavoro', ''],
   ['Ogni parte ha il suo codice: chi non timbra non vede Timbra, e cosi\' via.', ''],
   ['', ''],
   ['UNA LISTA SOLA DI DIPENDENTI', 's'],
   ['L\'elenco vero e\' Dipendenti, qui. Il foglio DIPENDENTI del file Timbrature e\' una copia:', ''],
   ['   Crea i link personali e Aggiungi un dipendente lo aggiornano da soli.', ''],
   ['Il collegamento si fa una volta con Collega le timbrature: abbina persone e cantieri', ''],
   ['   e scrive l\'esito nel foglio Collegamento timbrature, con quello da sistemare a mano.', ''],
   ['Commesse, colonna Codice timbrature: il codice del QR di quel cantiere (es. CON043).', ''],
   ['   Serve a sapere che le ore timbrate su quel QR sono quel lavoro.', ''],
   ['', ''],
   ['LINK MASTER (tu e il titolare)', 's'],
   ['Si crea con Crea il link master. Vede e corregge tutto:', ''],
   ['   ore e prezzi di ogni persona, timbrature (uscite dimenticate, turni da aggiungere),', ''],
   ['   lavori fatturati, deposito (arrivi, conteggi, chi ha preso cosa) e i link personali.', ''],
   ['Le correzioni sono come quelle della Scheda: la riga diventa Corretto.', ''],
   ['Le timbrature non si cancellano mai: quelle sbagliate restano nel foglio come ANNULLATA.', ''],
   ['Rilanciando il comando si crea un link nuovo e quello vecchio smette di funzionare.', ''],
   ['', ''],
   ['DEPOSITO', 's'],
   ['Deposito prodotti: l\'elenco. Si prende a / Si compra a / Quanti in uno servono per', ''],
   ['   i prodotti presi a flaconi e comprati a taniche (5 flaconi = 1 tanica).', ''],
   ['   Scorta minima: facoltativa. Vuota = avvisa quando mancano meno di 3 settimane.', ''],
   ['Deposito movimenti: ogni prelievo, arrivo o conteggio e\' una riga.', ''],
   ['   Un Conteggio fissa la quantita\' vera da quel giorno in poi.', ''],
   ['Il vecchio file Inventario si porta qui con Importa il vecchio inventario (una volta).', ''],
   ['', ''],
   ['FILE DEL TITOLARE', 's'],
   ['E\' un secondo foglio Google, "Riepilogo lavori (titolare)", separato da questo.', ''],
   ['Contiene solo i risultati per luogo di lavoro: chi, quante ore, a che costo, spese.', ''],
   ['Non contiene bonifici, voci riservate, tariffe da configurare o codice.', ''],
   ['Lo crea e lo aggiorna il comando Aggiorna il file del titolare.', ''],
   ['Con l\'aggiornamento automatico acceso si riscrive da solo ogni notte.', ''],
   ['Per darlo al titolare: aprilo dal Drive, Condividi, aggiungi la sua email.', ''],
   ['Attenzione: ogni aggiornamento lo riscrive. Le correzioni si fanno sempre qui.', ''],
   ['', ''],

   ['SE MODIFICHI IL CODICE', 's'],
   ['I comandi del menu funzionano subito dopo aver salvato nell\'editor.', ''],
   ['L\'app dei dipendenti invece va ripubblicata:', ''],
   ['   Deploy > Gestisci deployment > matita > Versione: Nuova > Distribuisci.', ''],
   ['Non usare "Nuovo deployment": creerebbe un link diverso da quello distribuito.', '']
  ];

  var valori = T.map(function (x) { return [x[0]]; });
  sh.getRange(1, 1, valori.length, 1).setValues(valori);

  T.forEach(function (x, i) {
    var c = sh.getRange(i + 1, 1);
    if (x[1] === 't') c.setFontSize(14).setFontWeight('bold');
    else if (x[1] === 's') c.setFontWeight('bold').setBackground('#eeeeea');
    else if (x[1] === 'g') c.setFontWeight('bold');
  });

  if (!silenzioso) SpreadsheetApp.getUi().alert('Foglio LEGGIMI aggiornato.');
}

/* ============================================================================
   NUOVO DIPENDENTE
   ============================================================================ */

/** Codice di 5 caratteri non ancora usato, senza lettere che si confondono (O/0, I/1). */
function generaCodice(usati) {
  var alf = 'ACDEFHJKLMNPRTUVWXY34679', c;
  do {
    c = '';
    for (var j = 0; j < 5; j++) c += alf.charAt(Math.floor(Math.random() * alf.length));
  } while (usati[c]);
  usati[c] = true;
  return c;
}

/** Crea nel foglio Dipendenti le colonne che mancano e dice dove si trova ciascuna. */
function colonneDipendenti(sh, richieste) {
  var testa = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0]
                .map(function (x) { return String(x).trim(); });
  richieste.forEach(function (n) {
    if (testa.indexOf(n) < 0) {
      testa.push(n);
      sh.getRange(1, testa.length).setValue(n).setFontWeight('bold');
    }
  });
  var pos = {};
  testa.forEach(function (t, i) { pos[t] = i + 1; });
  return pos;
}

/** Numero di riga di una persona nel foglio Dipendenti, oppure 0 se non c'e'. */
function rigaDipendente(sh, nome) {
  if (sh.getLastRow() < 2) return 0;
  var nomi = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var i = 1; i < nomi.length; i++) {
    if (semplifica(nomi[i][0]) === semplifica(nome)) return i + 1;
  }
  return 0;
}

/** Ultima parola del nome: serve a dare un nome leggibile al gruppo. */
function cognome(nome) {
  var p = String(nome).trim().split(/\s+/);
  return p[p.length - 1];
}

/**
 * Aggiunge un dipendente in un colpo solo: riga in Dipendenti, codice e link.
 *
 * Se lavora in coppia, scrive lo stesso valore nella colonna Gruppo per le
 * due persone: da quel momento le ore inserite da una valgono anche per
 * l'altra, ognuna pagata con la propria tariffa.
 *
 * Non crea i lavori: quelli vanno aggiunti in Assegnazioni.
 */
function aggiungiDipendente() {
  var ui = SpreadsheetApp.getUi();
  var sh = SS.getSheetByName('Dipendenti');

  /* --- 1. il nome --- */
  var r1 = ui.prompt('Nuovo dipendente — 1 di 2',
    'Nome e cognome, esattamente come vuoi che compaia ovunque.\nEsempio: Anna Scafuri',
    ui.ButtonSet.OK_CANCEL);
  if (r1.getSelectedButton() !== ui.Button.OK) return;
  var nome = r1.getResponseText().trim().replace(/\s+/g, ' ');
  if (!nome) return;

  if (rigaDipendente(sh, nome)) {
    ui.alert(nome + ' e\' gia\' nel foglio Dipendenti.\n\n' +
             'Se non ha ancora il link, lancia "Crea i link personali".');
    return;
  }

  /* --- 2. lavora in coppia? --- */
  var r2 = ui.prompt('Nuovo dipendente — 2 di 2',
    'Lavora sempre in coppia con qualcuno, facendo le stesse ore?\n\n' +
    'Se si\', scrivi il nome della collega: le ore inserite da una varranno ' +
    'anche per l\'altra, ognuna con la sua paga.\n\n' +
    'Se lavora da sola, lascia vuoto e premi OK.', ui.ButtonSet.OK_CANCEL);
  if (r2.getSelectedButton() !== ui.Button.OK) return;
  var collega = r2.getResponseText().trim().replace(/\s+/g, ' ');

  /* --- il link dell'app, salvato la prima volta da "Crea i link personali" --- */
  var props = PropertiesService.getDocumentProperties();
  var url = props.getProperty('urlApp') || '';
  if (url.indexOf('https://') !== 0) {
    var r3 = ui.prompt('Link dell\'app',
      'Incolla il link dell\'app: quello che finisce con /exec, oppure quello della ' +
      'pagina con l\'icona su GitHub Pages.', ui.ButtonSet.OK_CANCEL);
    if (r3.getSelectedButton() !== ui.Button.OK) return;
    url = r3.getResponseText().trim();
    if (url.indexOf('https://') !== 0) { ui.alert('Il link deve iniziare con https://'); return; }
    props.setProperty('urlApp', url);
  }

  var colonne = ['Attivo', 'Codice', 'Link personale', COL_TIMBRA, COL_COD_TIMB, COL_COD_DEP];
  if (collega) colonne.push('Gruppo');
  var col = colonneDipendenti(sh, colonne);

  /* scrive una persona in fondo al foglio. I tre codici e il link li
     aggiunge completaCodici_ qui sotto, come "Crea i link personali". */
  function inserisci(n) {
    var riga = sh.getLastRow() + 1;
    sh.getRange(riga, 1).setValue(n);
    sh.getRange(riga, col['Attivo']).setValue('SI');
    sh.getRange(riga, col[COL_TIMBRA]).setValue('SI');
    return riga;
  }

  var rigaNuova = inserisci(nome);
  var aggiunti = [nome];
  var gruppo = '';

  /* --- la coppia --- */
  if (collega) {
    var rigaCollega = rigaDipendente(sh, collega);
    if (!rigaCollega) {
      if (ui.alert('Collega non trovata',
          collega + ' non e\' nel foglio Dipendenti.\n\nLa aggiungo adesso, con il suo link?',
          ui.ButtonSet.YES_NO) === ui.Button.YES) {
        rigaCollega = inserisci(collega);
        aggiunti.push(collega);
      }
    }
    if (rigaCollega) {
      /* se la collega ha gia' un gruppo lo riuso, altrimenti ne creo uno */
      gruppo = String(sh.getRange(rigaCollega, col['Gruppo']).getValue()).trim() ||
               cognome(collega) + ' / ' + cognome(nome);
      sh.getRange(rigaCollega, col['Gruppo']).setValue(gruppo);
      sh.getRange(rigaNuova, col['Gruppo']).setValue(gruppo);
    }
  }

  completaCodici_(baseLink_() || url);
  var sinc = null;
  try { sinc = sincronizzaTimbrature_(); } catch (err) { sinc = null; }

  sh.autoResizeColumn(col['Link personale']);
  SS.setActiveSheet(sh);
  sh.getRange(rigaNuova, col['Link personale']).activate();

  ui.alert('Fatto: aggiunt' + (aggiunti.length > 1 ? 'e ' : 'a ') + aggiunti.join(' e ') + '.\n\n' +
    'Il link personale e\' nella colonna "Link personale", gia\' selezionato: ' +
    'copialo e mandalo su WhatsApp.\n\n' +
    (sinc ? 'E\' gia\' anche nel file delle timbrature. Per toglierle la timbratura scrivi NO nella colonna Timbra ' +
            'e rilancia "Crea i link personali".\n\n' : '') +
    'ULTIMO PASSO: nel foglio Assegnazioni aggiungi i suoi lavori, una riga per ogni ' +
    'luogo e voce. Finche\' non lo fai, nell\'app vedra\' solo "Aggiungi un lavoro".' +
    (gruppo ? '\n\nLavorando in coppia (gruppo "' + gruppo + '"), le due persone devono avere ' +
              'gli stessi lavori in Assegnazioni, ognuna con la sua tariffa.' : ''));
}


/* ============================================================================
   FILE DEL TITOLARE — un file separato, solo da leggere
   ============================================================================

   E' un secondo foglio Google, creato e riscritto da questo programma.
   Contiene solo i risultati per luogo di lavoro: chi ci ha lavorato, quante
   ore, a che costo, con quali spese. Niente codice, niente bonifici, niente
   tabelle di configurazione.

   Ogni aggiornamento lo RISCRIVE: le modifiche fatte a mano nel file del
   titolare si perdono. Le correzioni vanno fatte sempre qui.

   Fogli che contiene:
     LEGGIMI        due righe di spiegazione
     Cerca lavoro   scegli un luogo e un mese, vedi tutto quello che lo riguarda
     un foglio per ogni mese, con il riepilogo e il dettaglio per luogo
     Dati           nascosto: la base da cui leggono le formule di Cerca lavoro
   ============================================================================ */

var CHIAVE_TITOLARE = 'fileTitolareId';
var NOME_TITOLARE = 'Riepilogo lavori (titolare)';

/** Ordine cronologico di un mese: "agosto 2026" diventa 202608. */
function numeroMese(m) {
  var p = daEtichettaMese(m);
  return p ? p.anno * 100 + p.mese + 1 : 0;
}

/** Nome leggibile di un luogo di lavoro nel file del titolare. */
function nomeLuogo(commessa) {
  return (commessa === '(voci generali)') ? 'Spese generali' : commessa;
}

/** Tipo di una riga, in parole: Ore, Fisso, Importo o Spesa. */
function tipoRiga(x) {
  if (eSpesa(x.voce)) return 'Spesa';
  if (semplifica(x.unita) === 'fisso') return 'Fisso';
  if (aOre(x.unita)) return 'Ore';
  return 'Importo';
}

/** Protezione "solo avviso": si puo' modificare, ma Sheets chiede conferma. */
function proteggiConAvviso(sh) {
  if (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return;
  sh.protect().setWarningOnly(true)
    .setDescription('Dati scritti dal file di gestione: le modifiche fatte qui si perdono');
}

/** Comando del menu. */
function aggiornaFileTitolareDaMenu() { aggiornaFileTitolare(false); }

/** Chiamato ogni notte, se l'aggiornamento automatico e' attivo. */
function aggiornaTitolareAutomatico() { fissiAutomatici_(); aggiornaFileTitolare(true); }

/**
 * Crea il file del titolare la prima volta, e lo riscrive le volte successive.
 * Con silenzioso = true non mostra messaggi (serve per l'aggiornamento notturno).
 */
function aggiornaFileTitolare(silenzioso) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(CHIAVE_TITOLARE);
  var file = null, primaVolta = false;

  /* ritrovo il file creato le volte precedenti; se e' stato cancellato, ne creo uno nuovo */
  if (id) {
    try { file = SpreadsheetApp.openById(id); } catch (e) { file = null; }
  }
  if (!file) {
    file = SpreadsheetApp.create(NOME_TITOLARE);
    props.setProperty(CHIAVE_TITOLARE, file.getId());
    file.getSheets()[0].setName('LEGGIMI');
    primaVolta = true;
  }

  var adesso = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');

  /* --- 1. i dati: solo lavoro vero, niente voci riservate ne' bonifici --- */
  var righe = righeRegistro(TUTTI_I_MESI).filter(function (x) {
    return x.stato !== 'Riservato' && (x.importo || x.q);
  }).map(function (x) {
    var tipo = tipoRiga(x);
    return {
      luogo: nomeLuogo(x.commessa),
      mese: x.mese,
      dipendente: x.dipendente,
      voce: x.voce,
      tipo: tipo,
      ore: (tipo === 'Ore') ? x.q : '',
      prezzo: x.tariffa,
      importo: x.importo || euro(x.q * x.tariffa),
      note: (x.note + (x.nuovo ? ' (da approvare)' : '')).trim()
    };
  });

  /* ordine: luogo, poi dipendente, poi mese dal piu' vecchio */
  righe.sort(function (a, b) {
    var la = semplifica(a.luogo), lb = semplifica(b.luogo);
    if (la !== lb) return la < lb ? -1 : 1;
    var da = semplifica(a.dipendente), db = semplifica(b.dipendente);
    if (da !== db) return da < db ? -1 : 1;
    return numeroMese(a.mese) - numeroMese(b.mese);
  });

  var mesi = [];
  var luoghi = [];
  righe.forEach(function (x) {
    if (mesi.indexOf(x.mese) < 0) mesi.push(x.mese);
    if (luoghi.indexOf(x.luogo) < 0) luoghi.push(x.luogo);
  });
  mesi.sort(function (a, b) { return numeroMese(b) - numeroMese(a); });   /* piu' recente prima */

  /* --- 2. foglio Dati, nascosto --- */
  var shD = file.getSheetByName('Dati') || file.insertSheet('Dati');
  shD.clear();
  var tabella = [['Luogo di lavoro', 'Mese', 'Dipendente', 'Voce', 'Tipo',
                  'Ore', 'Prezzo', 'Importo', 'Note']];
  righe.forEach(function (x) {
    tabella.push([x.luogo, x.mese, x.dipendente, x.voce, x.tipo,
                  x.ore, x.prezzo, x.importo, x.note]);
  });
  shD.getRange(1, 2, tabella.length, 1).setNumberFormat('@');   /* il mese resta testo */
  shD.getRange(1, 1, tabella.length, 9).setValues(tabella);

  /* elenchi per le tendine di "Cerca lavoro" */
  var elencoLuoghi = [['Elenco lavori']].concat(luoghi.map(function (l) { return [l]; }));
  var elencoMesi = [['Elenco mesi'], [TUTTI_I_MESI]].concat(mesi.map(function (m) { return [m]; }));
  shD.getRange(1, 11, elencoLuoghi.length, 1).setValues(elencoLuoghi);
  shD.getRange(1, 12, elencoMesi.length, 1).setNumberFormat('@').setValues(elencoMesi);
  shD.getRange(1, 1, 1, 12).setFontWeight('bold');
  proteggiConAvviso(shD);

  /* --- 3. un foglio per ogni mese --- */
  mesi.forEach(function (mese) {
    scriviMeseTitolare(file, mese, righe.filter(function (x) { return x.mese === mese; }), adesso);
  });

  /* tolgo i fogli dei mesi rimasti senza dati (per esempio ore spostate di mese) */
  file.getSheets().forEach(function (sh) {
    var n = sh.getName();
    if (daEtichettaMese(n) && normalizzaMese(n) === n && mesi.indexOf(n) < 0) file.deleteSheet(sh);
  });

  /* --- 4. Cerca lavoro --- */
  scriviCercaLavoro(file, luoghi, mesi, adesso);

  /* --- 5. LEGGIMI --- */
  var shL = file.getSheetByName('LEGGIMI') || file.insertSheet('LEGGIMI');
  shL.clear();
  shL.setColumnWidth(1, 820);
  var testo = [
    ['RIEPILOGO LAVORI'],
    ['Aggiornato il ' + adesso + '.'],
    [''],
    ['Cerca lavoro: scegli un luogo di lavoro e un mese nelle celle B1 e B2.'],
    ['   Vedi chi ci ha lavorato, quante ore, a che costo e con quali spese.'],
    ['   Scegliendo "tutti i mesi" vedi lo storico completo di quel lavoro.'],
    [''],
    ['Un foglio per ogni mese: in alto il riepilogo di tutti i lavori,'],
    ['   sotto il dettaglio luogo per luogo.'],
    [''],
    ['Questo file si riscrive da solo a partire dal file di gestione.'],
    ['Le modifiche fatte qui vengono perse al prossimo aggiornamento:'],
    ['per correggere un dato, va corretto nel file di gestione.']
  ];
  shL.getRange(1, 1, testo.length, 1).setValues(testo);
  shL.getRange(1, 1).setFontSize(14).setFontWeight('bold');
  shL.getRange(2, 1).setFontColor('#6b6b66');
  proteggiConAvviso(shL);

  /* --- 6. ordine dei fogli: LEGGIMI, Cerca lavoro, i mesi, Dati in fondo e nascosto --- */
  try {
    shD.showSheet();   /* un foglio nascosto non si puo' spostare */
    var ordine = ['LEGGIMI', 'Cerca lavoro'].concat(mesi);
    ordine.forEach(function (n, i) {
      var sh = file.getSheetByName(n);
      if (!sh) return;
      file.setActiveSheet(sh);
      file.moveActiveSheet(i + 1);
    });
    file.setActiveSheet(file.getSheetByName('Dati'));
    file.moveActiveSheet(file.getSheets().length);
    file.setActiveSheet(file.getSheetByName('Cerca lavoro'));
  } catch (e) { /* l'ordine dei fogli non e' essenziale */ }
  shD.hideSheet();

  if (!silenzioso) {
    SpreadsheetApp.getUi().alert(
      (primaVolta ? 'File del titolare creato.' : 'File del titolare aggiornato.') + '\n\n' +
      'Si chiama "' + NOME_TITOLARE + '" ed e\' nel tuo Drive.\n' +
      righe.length + ' righe, ' + luoghi.length + ' luoghi di lavoro, ' + mesi.length + ' mesi.\n\n' +
      'Per darlo al titolare: aprilo, premi Condividi e aggiungi la sua email.\n\n' +
      'Indirizzo del file:\n' + file.getUrl());
  }
}

/** Scrive il foglio di un mese: riepilogo per luogo in alto, dettaglio sotto. */
function scriviMeseTitolare(file, mese, righe, adesso) {
  var sh = file.getSheetByName(mese) || file.insertSheet(mese);
  sh.clear();

  var larghezze = [240, 150, 80, 95, 100, 260];
  for (var i = 0; i < larghezze.length; i++) sh.setColumnWidth(i + 1, larghezze[i]);

  /* raggruppo per luogo */
  var perLuogo = {}, luoghi = [];
  righe.forEach(function (x) {
    if (!perLuogo[x.luogo]) { perLuogo[x.luogo] = []; luoghi.push(x.luogo); }
    perLuogo[x.luogo].push(x);
  });

  var t = [];              /* tutte le righe del foglio, scritte in una volta */
  var titoli = [], intestazioni = [], totali = [];   /* righe da colorare */
  function riga(v) { t.push(v); return t.length; }

  riga(['Lavori di ' + mese, '', '', '', '', '']);
  riga(['Aggiornato il ' + adesso + '. Le correzioni vanno fatte nel file di gestione.',
        '', '', '', '', '']);
  riga(['', '', '', '', '', '']);

  /* --- riepilogo --- */
  intestazioni.push(riga(['Luogo di lavoro', 'Ore', 'Costo lavoro', 'Spese', 'Totale', 'Persone']));
  var inizioRiepilogo = t.length + 1;
  var tOre = 0, tCosto = 0, tSpese = 0;
  luoghi.forEach(function (l) {
    var ore = 0, costo = 0, spese = 0, persone = [];
    perLuogo[l].forEach(function (x) {
      if (x.tipo === 'Ore') ore += Number(x.ore) || 0;
      if (x.tipo === 'Spesa') spese += x.importo; else costo += x.importo;
      if (persone.indexOf(x.dipendente) < 0) persone.push(x.dipendente);
    });
    tOre += ore; tCosto += costo; tSpese += spese;
    riga([l, ore || '', euro(costo) || '', euro(spese) || '', euro(costo + spese), persone.join(', ')]);
  });
  var fineRiepilogo = riga(['TOTALE', tOre, euro(tCosto), euro(tSpese), euro(tCosto + tSpese), '']);
  totali.push(fineRiepilogo);
  riga(['', '', '', '', '', '']);
  riga(['', '', '', '', '', '']);

  /* --- dettaglio luogo per luogo --- */
  var inizioDettaglio = riga(['DETTAGLIO PER LUOGO DI LAVORO', '', '', '', '', '']);
  titoli.push(inizioDettaglio);
  riga(['', '', '', '', '', '']);
  luoghi.forEach(function (l) {
    titoli.push(riga([l, '', '', '', '', '']));
    intestazioni.push(riga(['Dipendente', 'Voce', 'Ore', 'Prezzo', 'Importo', 'Note']));
    var somma = 0;
    perLuogo[l].forEach(function (x) {
      somma += x.importo;
      riga([x.dipendente, x.voce, x.ore, x.prezzo, x.importo, x.note]);
    });
    totali.push(riga(['Totale ' + l, '', '', '', euro(somma), '']));
    riga(['', '', '', '', '', '']);
  });

  sh.getRange(1, 1, t.length, 6).setValues(t);

  /* formati, applicati a blocchi per essere veloci */
  sh.getRange(1, 1).setFontSize(14).setFontWeight('bold');
  sh.getRange(2, 1).setFontColor('#6b6b66').setFontSize(9);
  /* nel riepilogo: B = ore, C-E = euro. Nel dettaglio: C = ore, D-E = euro */
  var nR = fineRiepilogo - inizioRiepilogo + 1;
  sh.getRange(inizioRiepilogo, 2, nR, 1).setNumberFormat('#,##0.##');
  sh.getRange(inizioRiepilogo, 3, nR, 3).setNumberFormat('#,##0.00 €');
  var nD = t.length - inizioDettaglio + 1;
  sh.getRange(inizioDettaglio, 3, nD, 1).setNumberFormat('#,##0.##');
  sh.getRange(inizioDettaglio, 4, nD, 2).setNumberFormat('#,##0.00 €');
  function lista(righe) { return righe.map(function (r) { return 'A' + r + ':F' + r; }); }
  if (intestazioni.length) sh.getRangeList(lista(intestazioni)).setFontWeight('bold').setBackground('#eeeeea');
  if (titoli.length) sh.getRangeList(lista(titoli)).setFontWeight('bold').setBackground('#dde6f0');
  if (totali.length) sh.getRangeList(lista(totali)).setFontWeight('bold');
  sh.setFrozenRows(0);
  proteggiConAvviso(sh);
}

/** Scrive il foglio Cerca lavoro: due tendine e formule che leggono dal foglio Dati. */
function scriviCercaLavoro(file, luoghi, mesi, adesso) {
  var sh = file.getSheetByName('Cerca lavoro') || file.insertSheet('Cerca lavoro');
  var shD = file.getSheetByName('Dati');

  /* tengo la scelta fatta dal titolare, se e' ancora valida */
  var luogo = String(sh.getRange('B1').getValue()).trim();
  var mese = String(sh.getRange('B2').getValue()).trim();
  if (luoghi.indexOf(luogo) < 0) luogo = luoghi[0] || '';
  if (mese !== TUTTI_I_MESI && mesi.indexOf(mese) < 0) mese = mesi[0] || TUTTI_I_MESI;

  sh.clear();
  var larghezze = [150, 190, 150, 80, 70, 90, 100, 240];
  for (var i = 0; i < larghezze.length; i++) sh.setColumnWidth(i + 1, larghezze[i]);

  sh.getRange('A1').setValue('Luogo di lavoro').setFontWeight('bold');
  sh.getRange('A2').setValue('Mese').setFontWeight('bold');
  sh.getRange('B1').setValue(luogo).setBackground('#fffde7');
  sh.getRange('B2').setNumberFormat('@').setValue(mese).setBackground('#fffde7');
  sh.getRange('D1').setValue('Scegli luogo e mese nelle celle gialle: tutto il resto si aggiorna da solo.')
    .setFontColor('#8a6d1a');
  sh.getRange('D2').setValue('Aggiornato il ' + adesso).setFontColor('#6b6b66').setFontSize(9);

  /* le tendine leggono gli elenchi scritti nel foglio Dati */
  sh.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(shD.getRange('K2:K'), true).setAllowInvalid(false).build());
  sh.getRange('B2').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(shD.getRange('L2:L'), true).setAllowInvalid(false).build());

  /* "tutti i mesi" diventa il criterio * , cioe' qualunque mese */
  var criterioMese = 'IF($B$2="' + TUTTI_I_MESI + '","*",$B$2)';

  sh.getRange('A4:A7').setValues([['Ore totali'], ['Costo lavoro'], ['Spese'], ['Totale']])
    .setFontWeight('bold');
  sh.getRange('B4').setFormula('=SUMIFS(Dati!F2:F,Dati!A2:A,$B$1,Dati!B2:B,' + criterioMese + ')');
  sh.getRange('B5').setFormula('=SUMIFS(Dati!H2:H,Dati!A2:A,$B$1,Dati!B2:B,' + criterioMese +
                               ',Dati!E2:E,"<>Spesa")');
  sh.getRange('B6').setFormula('=SUMIFS(Dati!H2:H,Dati!A2:A,$B$1,Dati!B2:B,' + criterioMese +
                               ',Dati!E2:E,"Spesa")');
  sh.getRange('B7').setFormula('=B5+B6');
  sh.getRange('B4').setNumberFormat('#,##0.##');
  sh.getRange('B5:B7').setNumberFormat('#,##0.00 €');
  sh.getRange('A7:B7').setBackground('#dde6f0');

  /* la tabella: tutte le righe di quel luogo, del mese scelto o di tutti i mesi */
  sh.getRange('A9:H9').setValues([['Mese', 'Dipendente', 'Voce', 'Tipo', 'Ore',
                                   'Prezzo', 'Importo', 'Note']])
    .setFontWeight('bold').setBackground('#eeeeea');
  sh.getRange('A10').setFormula('=IFERROR(FILTER(Dati!B2:I,Dati!A2:A=$B$1,' +
    '(Dati!B2:B=$B$2)+($B$2="' + TUTTI_I_MESI + '")),"Nessun dato per questa scelta")');
  sh.getRange('F10:G2000').setNumberFormat('#,##0.00 €');
  sh.setFrozenRows(9);
}

/**
 * Accende o spegne l'aggiornamento notturno del file del titolare.
 * Quando e' acceso, il file si riscrive da solo ogni notte fra le 5 e le 6.
 */
function interruttoreAggiornamentoTitolare() {
  var ui = SpreadsheetApp.getUi();
  var attivi = ScriptApp.getProjectTriggers().filter(function (t) {
    return t.getHandlerFunction() === 'aggiornaTitolareAutomatico';
  });

  if (attivi.length) {
    if (ui.alert('Aggiornamento automatico acceso',
        'Il file del titolare si aggiorna da solo ogni notte.\n\nVuoi spegnerlo?',
        ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    attivi.forEach(function (t) { ScriptApp.deleteTrigger(t); });
    ui.alert('Spento. Da ora il file del titolare si aggiorna solo quando lanci il comando.');
    return;
  }

  if (ui.alert('Aggiornamento automatico',
      'Accendo l\'aggiornamento automatico?\n\n' +
      'Il file del titolare verra\' riscritto da solo ogni notte, fra le 5 e le 6.',
      ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  ScriptApp.newTrigger('aggiornaTitolareAutomatico').timeBased().everyDays(1).atHour(5).create();
  ui.alert('Acceso. Il primo aggiornamento automatico avverra\' questa notte.\n\n' +
           'Se il file del titolare non esiste ancora, lancia prima "Aggiorna il file del titolare".');
}


/** Assegna a ogni dipendente un codice e costruisce il suo link personale. */
function creaLink() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getDocumentProperties();
  var base = props.getProperty('urlApp') || '';

  var risposta = ui.prompt('Link personali',
    'Incolla l\'indirizzo dell\'app su GitHub: lo stesso delle timbrature, ' +
    'per esempio https://nome.github.io/timbrature/\n' +
    'I codici di chi li ha gia\' restano uguali: cambia solo l\'indirizzo dei link.' +
    (base ? '\n\nOra e\':\n' + base + '\n\nPremi OK senza scrivere niente per tenerlo.' : ''),
    ui.ButtonSet.OK_CANCEL);
  if (risposta.getSelectedButton() !== ui.Button.OK) return;

  var url = risposta.getResponseText().trim() || base;
  if (url.indexOf('https://') !== 0) { ui.alert('Il link deve iniziare con https://'); return; }
  props.setProperty('urlApp', url);

  var c = completaCodici_(baseLink_());
  var sinc = null, errore = '';
  try { sinc = sincronizzaTimbrature_(); } catch (err) { errore = err.message; }

  var sh = SS.getSheetByName('Dipendenti');
  var col = colonneDipendenti(sh, ['Link personale']);
  sh.autoResizeColumn(col['Link personale']);

  var testo = 'Fatto. Creati ' + c.nuovi + ' codici nuovi.\n\n' +
    'I link sono nella colonna "Link personale". Ognuno contiene i codici di ore, ' +
    'timbrature e deposito di quella persona: va mandato solo a lei.';
  if (sinc) {
    testo += '\n\nFile delle timbrature aggiornato: ' +
      (sinc.aggiunti.length ? 'aggiunti ' + sinc.aggiunti.join(', ') + '; ' : '') +
      sinc.aggiornati + ' modifiche ai dipendenti, ' + sinc.assegnazioni + ' cantieri resi visibili.';
  } else if (errore) {
    testo += '\n\nNon sono riuscito ad aggiornare il file delle timbrature: ' + errore;
  } else {
    testo += '\n\nLe timbrature non sono ancora collegate (menu: Collega le timbrature).';
  }
  ui.alert(testo);
}

/**
 * Uniforma le spese (menu): una volta sola, dopo l'aggiornamento.
 *  - Assegnazioni: toglie tutte le righe di spese dei dipendenti (Spese,
 *    Spese varie, Spese - Tappeto... su qualunque lavoro). Non servono piu':
 *    la voce Spese c'e' per tutti da sola, in Spese generali.
 *  - Registro, mesi ancora aperti: le spese di ogni persona diventano una
 *    riga sola in Spese generali, con la somma e, nella nota, cosa e dove
 *    ("Tappeto, Del Regno 4,90; Wc e Cif, Igea 6,00"). I mesi chiusi restano
 *    come sono.
 * Le righe riservate non si toccano.
 */
function uniformaSpese() {
  var ui = SpreadsheetApp.getUi();
  var mesi = mesiDisponibili();
  var prova = uniformaSpese_(mesi, true);
  if (!prova.assegnazioni && !prova.persone) {
    ui.alert('Uniforma le spese', 'Le spese sono gia\' tutte in una voce sola. Niente da fare.', ui.ButtonSet.OK);
    return;
  }
  var testo = 'Assegnazioni: tolgo ' + prova.assegnazioni + ' righe di spese (la voce Spese c\'e\' per tutti da sola).\n\n' +
    (prova.persone ? 'Registro, ' + mesi.join(' e ') + ': unisco in una riga sola, in Spese generali, le spese di ' +
      prova.persone + (prova.persone === 1 ? ' persona' : ' persone') + ' (' + prova.nomi.join(', ') + '). ' +
      'Cosa e dove finisce nella nota. I mesi chiusi restano come sono.\n\n' : '') + 'Procedo?';
  if (ui.alert('Uniforma le spese', testo, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var fatto = uniformaSpese_(mesi, false);
  ui.alert('Fatto: tolte ' + fatto.assegnazioni + ' righe da Assegnazioni' +
           (fatto.persone ? ', unite le spese di ' + fatto.persone + (fatto.persone === 1 ? ' persona.' : ' persone.') : '.'));
}

function uniformaSpese_(mesi, soloConta) {
  var esito = { assegnazioni: 0, persone: 0, nomi: [] };
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    /* --- Assegnazioni --- */
    var shA = SS.getSheetByName('Assegnazioni');
    if (shA && shA.getLastRow() > 1) {
      var datiA = shA.getDataRange().getValues();
      var testaA = datiA[0].map(function (x) { return String(x).trim(); });
      var iV = testaA.indexOf('Voce'), iChi = testaA.indexOf('Inserito da');
      var daTogliere = [];
      for (var i = datiA.length - 1; i >= 1; i--) {
        var chi = iChi >= 0 ? String(datiA[i][iChi]).trim() : '';
        if (String(datiA[i][0]).trim() && eSpesa(datiA[i][iV]) && chi !== 'Riservato' && chi !== 'Sistema') daTogliere.push(i + 1);
      }
      esito.assegnazioni = daTogliere.length;
      if (!soloConta) daTogliere.forEach(function (r) { shA.deleteRow(r); });   /* dal basso: i numeri non si spostano */
    }

    /* --- Registro, mesi aperti --- */
    var sh = SS.getSheetByName('Registro');
    var dati = sh.getDataRange().getValues();
    var aperti = {};
    mesi.forEach(function (m) { aperti[m] = true; });
    var gruppi = {};
    for (var j = 1; j < dati.length; j++) {
      var r = dati[j], m = normalizzaMese(r[1]);
      if (!aperti[m] || !String(r[2]).trim() || !eSpesa(r[4])) continue;
      var st = String(r[10]).trim();
      if (st === 'Riservato' || tecnica(r[6])) continue;
      var k = m + '|' + String(r[2]).trim();
      (gruppi[k] = gruppi[k] || []).push(j);
    }
    var via = {}, nuove = [];
    Object.keys(gruppi).forEach(function (k) {
      var righe = gruppi[k];
      var gia = righe.length === 1 && String(dati[righe[0]][3]).trim() === SPESA_UNICA.commessa &&
                String(dati[righe[0]][4]).trim() === SPESA_UNICA.voce;
      if (gia) return;
      var nome = k.slice(k.indexOf('|') + 1);
      if (esito.nomi.indexOf(nome) < 0) esito.nomi.push(nome);
      var somma = 0, note = [], stati = {}, email = '';
      righe.forEach(function (j) {
        var x = dati[j];
        var imp = euro((Number(x[5]) || 0) * euro(x[7]));
        somma += imp;
        stati[String(x[10]).trim()] = true;
        var cosa = String(x[4]).trim().replace(/^spes[ae]\s*(varie)?\s*[-—:]?\s*/i, '');
        var dove = String(x[3]).trim();
        var parti = [cosa, String(x[11] || '').trim()].filter(function (y) { return y; }).join(' ');
        if (imp) note.push((parti ? parti + ', ' : '') + (dove && dove !== SPESA_UNICA.commessa ? dove + ' ' : '') + numeroItaliano_(imp));
        if (!email && !/correzione manuale|inserito da te/i.test(String(x[12]))) email = String(x[12]);
        via[j] = true;
      });
      somma = euro(somma);
      if (!somma) return;
      /* corretta dall'ufficio solo se lo erano tutte: altrimenti il dipendente
         deve poter aggiungere le spese che fara' nel resto del mese */
      var tutteCorrette = Object.keys(stati).every(function (x) { return x === 'Corretto'; });
      var stato = tutteCorrette ? 'Corretto' : (stati['Inviato'] || stati['Corretto']) ? 'Inviato' : 'Bozza';
      var primo = dati[righe[0]];
      nuove.push([new Date(), normalizzaMese(primo[1]), String(primo[2]).trim(), SPESA_UNICA.commessa, SPESA_UNICA.voce,
                  1, SPESA_UNICA.unita, somma, '', 'No', stato, note.join('; ').slice(0, 480), email || 'correzione manuale']);
    });
    esito.persone = esito.nomi.length;
    if (soloConta || !Object.keys(via).length) return esito;

    var tenute = [dati[0]];
    for (var t = 1; t < dati.length; t++) {
      if (via[t] || String(dati[t][2]).trim() === '') continue;
      var rr = dati[t].slice();
      rr[1] = normalizzaMese(rr[1]);
      tenute.push(rr);
    }
    nuove.forEach(function (n) { tenute.push(n); });
    sh.clear();
    colonnaMeseTesto(sh, 2);
    sh.getRange(1, 1, tenute.length, dati[0].length).setValues(tenute.map(function (x) {
      while (x.length < dati[0].length) x.push('');
      return x.slice(0, dati[0].length);
    }));
    formuleImporto(sh, tenute.length - 1);
    sh.setFrozenRows(1);
    return esito;
  } finally {
    dimenticaLetture_();
    lock.releaseLock();
  }
}

function numeroItaliano_(n) { return euro(n).toFixed(2).replace('.', ','); }

/** Mostra i lavori dichiarati che non erano in anagrafica e li aggiunge. */
function approvaNuovi() {
  var ui = SpreadsheetApp.getUi(), nuovi = {};

  leggi('Registro').forEach(function (r) {
    if (String(r['Nuovo']).toUpperCase() !== 'SI') return;
    nuovi[String(r['Commessa']).trim() + '|' + String(r['Dipendente']).trim() + '|' +
          String(r['Voce']).trim() + '|' + (Number(r['Tariffa']) || 0) + '|' +
          String(r['Unità']).trim()] = true;
  });

  var lista = Object.keys(nuovi);
  if (!lista.length) { ui.alert('Nessun lavoro nuovo da approvare.'); return; }

  var elenco = lista.map(function (k) {
    var p = k.split('|');
    return '- ' + p[0] + ' (' + p[1] + ', ' + p[3] + ' euro ' +
           (aOre(p[4]) ? 'all\'ora' : 'a importo') + ')';
  }).join('\n');

  if (ui.alert('Lavori nuovi', 'Li approvo?\n\n' + elenco +
               '\n\nI luoghi nuovi vanno in Commesse. I lavori a ore vanno anche in Assegnazioni, ' +
               'cosi\' il mese dopo la persona li trova gia\' nella sua pagina. I lavori a importo no: ' +
               'di solito sono una tantum, e se servono ancora la persona li aggiunge di nuovo.',
               ui.ButtonSet.YES_NO) !== ui.Button.YES) return;

  var shC = SS.getSheetByName('Commesse');
  var esistenti = elencoCommesse();
  var shA = SS.getSheetByName('Assegnazioni'), n = shC.getLastRow();
  var gia = {}, inAssegnazioni = 0;
  leggi('Assegnazioni').forEach(function (a) {
    gia[String(a['Dipendente']).trim() + '|' + String(a['Commessa']).trim() + '|' + String(a['Voce']).trim()] = true;
  });

  lista.forEach(function (k) {
    var p = k.split('|');
    if (esistenti.indexOf(p[0]) < 0) {
      n++;
      shC.appendRow(['C' + ('000' + n).slice(-3), p[0],
                     aOre(p[4]) ? 'A ore' : 'A importo', 'SI']);
      esistenti.push(p[0]);
    }
    if (!aOre(p[4]) || gia[p[1] + '|' + p[0] + '|' + p[2]]) return;
    gia[p[1] + '|' + p[0] + '|' + p[2]] = true;
    shA.appendRow([p[1], p[0], p[2], p[4] || 'ore', Number(p[3]), '', 'Dipendente']);
    inAssegnazioni++;
  });
  dimenticaLetture_();

  var sh = SS.getSheetByName('Registro');
  var dati = sh.getDataRange().getValues();
  for (var i = 1; i < dati.length; i++) {
    if (String(dati[i][9]).toUpperCase() === 'SI') { dati[i][9] = 'No'; dati[i][10] = 'Inviato'; }
  }
  sh.getRange(1, 1, dati.length, dati[0].length).setValues(dati);
  formuleImporto(sh, dati.length - 1);

  ui.alert('Fatto: ' + lista.length + ' lavori approvati' +
           (inAssegnazioni ? ', ' + inAssegnazioni + ' aggiunti ad Assegnazioni.' : '.'));
}
