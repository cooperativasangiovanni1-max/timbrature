# Regole per chi lavora su questo repository

App della Cooperativa San Giovanni: pagine per dipendenti e ufficio (GitHub Pages)
e, in `script/gestione-ore/`, il programma Apps Script del foglio Gestione ore.

- Il repository è **pubblico**: mai dati personali, clienti, importi, codici,
  chiavi o link `/exec` nei file nuovi. `config.js` contiene i link veri: non toccarlo.
- Non cambiare il titolo, le icone e il logo: li ha scelti la cooperativa.
- Prima di pubblicare: prove sul banco (pagine dei dipendenti su telefono,
  master, e nessun nome definito in due file `.gs` o in due script della stessa pagina).
- Le pagine dei dipendenti (Ore, Interventi, Deposito, Timbra) non devono mai
  dipendere dalle parti nuove dell'ufficio: se una parte facoltativa si rompe,
  la pagina si apre lo stesso.
- Ogni aggiornamento degli script: alzare `versione` in `script/gestione-ore/elenco.json`.
  Il foglio lo installa con *Gestione ore ▸ Aggiorna il programma*.
- Si scrive in italiano semplice: chi usa l'app non è un tecnico.
