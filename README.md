# Contacal — V1 prototipo funzionale

Contacal è una web app mobile-first in italiano che conserva i dati dell'utente nel browser tramite IndexedDB.
Non usa account, cloud, analytics o backend.

## Funzioni presenti

- Diario con Colazione, Pranzo, Spuntino e Cena.
- Ricerca alimenti con bollino verde/arancio/rosso.
- Quantità in grammi oppure porzioni pratiche convertite automaticamente in grammi.
- Calorie, macro, carboidrati totali, fibre e carboidrati netti.
- Micronutrienti estensibili e indicazione `parziale` quando un dato manca in alcuni alimenti.
- Amminoacidi essenziali e non essenziali registrabili e conteggiati separatamente dalle proteine, per evitare doppi conteggi.
- Aggiunta e modifica di alimenti, porzioni e nutrienti.
- Aggiunta di nuove definizioni di nutrienti senza modificare il codice.
- Integratori personalizzati salvabili con dose abituale (capsula, gocce, misurino ecc.) e somma automatica ai micronutrienti giornalieri.
- Routine di integratori: più prodotti e relative dosi possono essere salvati in un gruppo e aggiunti alla giornata con un solo tocco, mantenendo anche l’inserimento singolo.
- Inserimento flessibile delle unità per integratori: per esempio vitamina D in UI e magnesio in g, con conversione interna nelle unità del database.
- Profilo, metabolismo a riposo, TDEE, dimagrimento/mantenimento/aumento, target manuali.
- Peso, circonferenza vita, BMI e rapporto vita/altezza.
- Home mobile-first con riepilogo giornaliero, accesso rapido alle funzioni e layout progettato per schermi piccoli.
- Grafici di peso, vita, macro giornalieri e minuti di attività.
- Attività fisica con cronometro, conto alla rovescia con avviso acustico, inserimento manuale, MET e calorie stimate.
- Attività ordinate per nome e MET crescente, così le intensità seguono un crescendo coerente.
- Attività personalizzate aggiungibili dal telefono.
- Backup/ripristino JSON completo.
- Esportazione CSV di diario, misure, alimenti e attività.
- Service worker per uso offline dopo il primo caricamento quando pubblicata via HTTPS (per esempio GitHub Pages).

## Struttura

- `index.html` — interfaccia.
- `styles.css` — stile mobile-first.
- `data/seed.js` — piccolo database iniziale di collaudo.
- `js/db.js` — IndexedDB.
- `js/calculations.js` — formule e regole colori.
- `js/charts.js` — grafici Canvas senza librerie esterne.
- `js/app.js` — logica dell'app.
- `manifest.webmanifest`, `sw.js` — supporto offline quando servita via HTTP/HTTPS.

## Avvio

### Metodo consigliato: GitHub Pages

Pubblicare l'intera cartella come sito statico. Il codice viene scaricato dal sito, ma profilo, diario, misure e altri dati restano nell'IndexedDB del browser del singolo telefono.
Dopo il primo caricamento online completato correttamente, il service worker conserva i file essenziali dell'app. Le aperture successive possono quindi funzionare anche senza connessione. GitHub non riceve diario, misure, profilo o integratori: questi dati restano nell'IndexedDB del browser del dispositivo.

### Computer, test locale

Nella cartella del progetto:

```bash
python3 -m http.server 8000
```

Poi aprire `http://localhost:8000`.

### File singolo

È incluso anche `contacal-standalone.html`, che contiene CSS, dati e JavaScript in un solo file. L'apertura diretta tramite `file://` dipende dalle regole del browser per IndexedDB; su telefono è più affidabile usare GitHub Pages.

## Dati nutrizionali iniziali

Gli alimenti inclusi in `data/seed.js` servono a collaudare struttura e interfaccia e non costituiscono un archivio nutrizionale definitivo. Prima dell'uso reale, sostituire o verificare i valori con le fonti scelte.

La struttura distingue sempre un dato assente da un valore pari a zero: un nutriente mancante non viene automaticamente interpretato come `0`.

## Calcoli

- Metabolismo a riposo e TDEE: formula Mifflin–St Jeor + fattore attività del profilo.
- Target automatici iniziali: dimagrimento -15%, mantenimento 0%, aumento +10%; modificabili manualmente.
- Proteine automatiche iniziali: 1,6 g/kg/die; modificabili manualmente.
- Carboidrati netti iniziali: 15% delle calorie; modificabili.
- Carboidrati netti = carboidrati totali - fibre, con minimo 0.
- BMI = peso / altezza².
- Rapporto vita/altezza = circonferenza vita / altezza.
- Attività: MET del Compendium come base e correzione personalizzata del MET mediante RMR previsto; calorie mostrate come stime.

Riferimenti per la parte MET:
- https://pacompendium.com/
- https://pacompendium.com/corrected-mets/

## Regole bollini

- Verde: nessuna regola di avvertimento.
- Arancio: IG 35–50, molto salato in piccola porzione, frutta molto zuccherina, olio da limitare, dolcificante/poliolo non compreso tra le eccezioni eritritolo/stevia.
- Rosso: IG >= 51 oppure ultraprocessato.
- In caso di più condizioni viene mostrato il livello più severo.



### Nota su eritritolo e stevia

Uno studio randomizzato di 12 settimane non ha rilevato alterazioni significative della composizione complessiva del microbiota con stevia; per l’eritritolo esistono dati che indicano scarsa fermentazione da parte del microbiota e una tollerabilità gastrointestinale generalmente migliore di altri polioli alle dosi studiate. Non viene però formulata l’affermazione assoluta che nessuna dose possa mai causare sintomi gastrointestinali: a dosi elevate la tolleranza può variare tra individui.

Riferimenti generali:
- Singh G, et al. *Nutrients*. 2024;16(2):296. DOI: 10.3390/nu16020296.
- Arrigoni E, et al. *Br J Nutr*. 2005;94(5):643-646. PMID: 16277764.
- Storey D, et al. *Eur J Clin Nutr*. 2007;61(3):349-354. PMID: 16988647.


### Amminoacidi e proteine

Contacal conserva gli amminoacidi come nutrienti distinti. Quando un alimento riporta sia le proteine totali sia leucina, lisina, valina ecc., gli amminoacidi **non vengono aggiunti di nuovo** ai grammi di proteine: farlo produrrebbe un doppio conteggio. Anche gli amminoacidi liberi provenienti da integratori restano visibili nel loro totale specifico, senza alterare automaticamente il target di proteine.

## Backup

Fare periodicamente `Backup JSON completo`: IndexedDB è locale al browser e può essere perso cancellando i dati del sito/browser o cambiando dispositivo.

## Versione

Prototipo V1 `0.6.2` — 20 agosto 2026.
