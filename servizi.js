/* ================================================================
   SERVIZI A CALENDARIO nella pagina del dipendente
   (Ore del mese e Interventi): trappole e giardini da fare.

   Il foglio manda, insieme ai dati della pagina, "servizi":
     daFare    in ritardo o in scadenza entro fine mese
     prossimi  i prossimi dopo questo mese
     fatti     quelli fatti nel mese mostrato, con la paga
   "Fatto" apre un piccolo modulo (data, postazioni, note) e lo manda
   al foglio, che scrive la paga e calcola la prossima scadenza.
   Serve: comune.js (api, esc, eur, avvisa) e un <div> dove disegnarlo.
   ================================================================ */

var SRV = { box: null, dati: null, opz: null, aperto: null };

/* box: dove disegnare; dati: d.servizi; opz: { codice, mese, dopo(dati) } */
function mostraServizi(box, dati, opz) {
  SRV.box = box; SRV.dati = dati; SRV.opz = opz || {};
  disegnaServizi();
}

var MESI_SRV = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto',
                'settembre', 'ottobre', 'novembre', 'dicembre'];
function ggmm(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] : ''; }
function meseDi(iso) { var p = String(iso || '').split('-'); return MESI_SRV[Number(p[1]) - 1] || ''; }

function disegnaServizi() {
  var s = SRV.dati, box = SRV.box;
  if (!box) return;
  if (!s) { box.innerHTML = ''; return; }
  var h = '<div class="card srv"><h2>Da fare a ' + esc(meseDi(s.oggi)) + '</h2>';
  h += s.daFare.length
    ? '<p class="spiega">Trappole e giardini in scadenza. Appena finisci, tocca «Fatto».</p>'
    : '<p class="spiega">Niente in scadenza questo mese.</p>';
  s.daFare.forEach(function (x) { h += rigaDaFare(x); });

  if (s.prossimi.length) {
    h += '<h3 class="srv-sotto">Più avanti</h3>';
    s.prossimi.forEach(function (x) {
      h += '<div class="srv-poi"><span>' + esc(x.lavoro) + '<small>' + esc(x.tipo) + '</small></span>' +
           '<span class="num">' + esc(ggmm(x.prossimo)) + '</span></div>';
    });
  }
  if (s.fatti.length) {
    h += '<h3 class="srv-sotto">Fatti a ' + esc(s.mese.split(' ')[0]) + '<span class="num">' + eur(s.paga) + '</span></h3>';
    s.fatti.forEach(function (f) {
      h += '<div class="srv-poi"><span>' + esc(f.lavoro) + '<small>' + esc(f.tipo) + ', ' + esc(ggmm(f.data)) +
           (f.postazioni ? ', ' + esc(f.postazioni) + ' postazioni' : '') + (f.note ? ', ' + esc(f.note) : '') + '</small></span>' +
           '<span class="num">' + (f.importato ? '<small>dal file</small>' : eur(f.paga)) +
           (f.annullabile ? '<br><button class="togli" onclick="annullaServizio(\'' + esc(f.id) + '\', this)">Annulla</button>' : '') +
           '</span></div>';
    });
  }
  box.innerHTML = h + '</div>';
}

function rigaDaFare(x) {
  var quando = x.stato === 'ritardo'
    ? '<span class="srv-quando ritardo">In ritardo di ' + (x.ritardoGiorni === 1 ? '1 giorno' : x.ritardoGiorni + ' giorni') + '</span>'
    : '<span class="srv-quando">Entro il ' + esc(ggmm(x.prossimo)) + '</span>';
  var h = '<div class="srv-voce' + (SRV.aperto === x.id ? ' aperta' : '') + '">' +
    '<div class="srv-testa"><div><b>' + esc(x.lavoro) + '</b>' +
    '<span>' + esc(x.tipo) + (x.postazioni ? ', ' + esc(x.postazioni) + ' postazioni' : '') + '</span>' + quando +
    (x.indirizzo ? '<span class="srv-dove">' + esc(x.indirizzo) + '</span>' : '') +
    (x.ultimo ? '<span class="srv-dove">Ultima volta il ' + esc(ggmm(x.ultimo)) + '</span>' : '') + '</div>' +
    (SRV.aperto === x.id ? '' : '<button class="secondo srv-fatto" onclick="apriFatto(\'' + esc(x.id) + '\')">Fatto</button>') + '</div>';
  if (SRV.aperto === x.id) {
    h += '<div class="srv-modulo">' +
      '<label class="campo" for="srv-data">Quando</label>' +
      '<input type="date" id="srv-data" value="' + esc(SRV.dati.oggi) + '" max="' + esc(SRV.dati.oggi) + '">' +
      (x.postazioni !== '' ? '<label class="campo" for="srv-post">Postazioni ricaricate</label>' +
        '<input type="number" id="srv-post" inputmode="numeric" min="0" value="' + esc(String(x.postazioni).replace(/[^\d]/g, '') || '') + '">' : '') +
      '<label class="campo" for="srv-note">Note <span class="facolt">(facoltative)</span></label>' +
      '<input type="text" id="srv-note" placeholder="' + (/derat/i.test(x.tipo) ? 'Trappole mancanti o sostituite' : 'Qualcosa da segnalare') + '">' +
      '<button class="primo srv-conferma" onclick="confermaFatto(\'' + esc(x.id) + '\', this)">Segna fatto</button>' +
      '<button class="leggero" onclick="chiudiFatto()">Annulla</button></div>';
  }
  return h + '</div>';
}

function apriFatto(id) { SRV.aperto = id; disegnaServizi(); var d = document.getElementById('srv-data'); if (d) d.focus(); }
function chiudiFatto() { SRV.aperto = null; disegnaServizi(); }

function confermaFatto(id, b) {
  var x = SRV.dati.daFare.filter(function (y) { return y.id === id; })[0];
  var post = document.getElementById('srv-post');
  var dati = { o: SRV.opz.codice, servizio: id, mese: SRV.opz.mese,
               data: document.getElementById('srv-data').value,
               note: document.getElementById('srv-note').value.trim() };
  if (post) dati.postazioni = post.value.trim();
  b.disabled = true; b.textContent = 'Salvo…';
  api('servizi.fatto', dati).then(function (r) {
    SRV.dati = r; SRV.aperto = null;
    disegnaServizi();
    var dopo = r.daFare.concat(r.prossimi).filter(function (y) { return y.id === id; })[0];
    avvisa('Segnato: ' + (x ? x.lavoro : 'fatto') + '.' + (dopo && dopo.prossimo ? ' La prossima volta è il ' + ggmm(dopo.prossimo) + '.' : ''), true);
    if (SRV.opz.dopo) SRV.opz.dopo(r);
  }).catch(function (e) {
    b.disabled = false; b.textContent = 'Segna fatto';
    avvisa('Non sono riuscito a segnarlo: ' + e.message);
  });
}

function annullaServizio(id, b) {
  var f = SRV.dati.fatti.filter(function (y) { return y.id === id; })[0];
  if (!confirm('Annullo ' + (f ? f.tipo.toLowerCase() + ' a ' + f.lavoro + ' del ' + ggmm(f.data) : 'questo intervento') + '?')) return;
  b.disabled = true;
  api('servizi.annulla', { o: SRV.opz.codice, id: id, mese: SRV.opz.mese }).then(function (r) {
    SRV.dati = r; disegnaServizi();
    avvisa('Annullato.', true);
    if (SRV.opz.dopo) SRV.opz.dopo(r);
  }).catch(function (e) { b.disabled = false; avvisa(e.message); });
}
