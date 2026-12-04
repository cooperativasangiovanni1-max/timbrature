# Gli script Google (Apps Script)

`gestione-ore/` contiene il programma del foglio **Gestione ore**: lo stesso
codice che gira dentro Google. Non si usa da qui: lo prende il foglio con il
menu *Gestione ore ▸ Aggiorna il programma (da GitHub)* (file `Aggiornamento.gs`).

- `elenco.json` dice quali file installare e la versione. Alzare `versione`
  a ogni aggiornamento e scrivere in `novita` cosa cambia.
- `appsscript.json`: i permessi. Le impostazioni dell'app web (Esegui come,
  Chi ha accesso) restano sempre quelle che ci sono già in Google.
- Qui **non** vanno mai dati: niente `DatiImportazione.gs`, niente nomi di
  persone, clienti, importi, codici o chiavi. Il repository è pubblico.
- Tutti i file `.gs` condividono gli stessi nomi: una funzione o una variabile
  non può stare in due file (l'ultimo vincerebbe).
