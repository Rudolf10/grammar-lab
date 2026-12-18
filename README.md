# GrammarLab: grammatica inglese B1+ per il lavoro tecnico

App web per studiare la grammatica inglese con esempi dal mondo dei nastri adesivi, delle schiume e dei film tecnici (Electronics, Battery/BESS, Automotive).
Funziona nel browser, anche dal telefono, **senza account, senza server e senza intelligenza artificiale**.

## Come si usa

1. Apri il link dell'app (GitHub Pages).
2. Sul telefono puoi aggiungerla alla schermata Home:
   - su iPhone, in Safari, scegli Condividi → "Aggiungi alla schermata Home";
   - su Android, in Chrome, scegli il menu ⋮ → "Aggiungi a schermata Home".
3. Premi **Start**: ogni lezione segue questo ordine.
   - Ripasso: 3 frasi sulla lezione precedente e sugli errori ricorrenti.
   - Spiegazione: regola, tabella, esempi tradotti, errori tipici degli italiani, false friends.
   - 10 esercizi.
   - Correzione con spiegazione e traduzione.
   - Giro extra di 5 frasi sulle regole sbagliate.
   - Fine, con il punteggio.

Contenuti:

- **30 lezioni** già pronte, divise in 3 blocchi da 10. Dopo ogni blocco c'è un **test di ripasso** di 20 frasi.
- **Handbook**: il tuo manuale di grammatica, che cresce da solo a ogni lezione. Puoi cercare e stampare in PDF.
- **Mistakes**: gli errori raggruppati per regola. Da 2 errori sulla stessa regola, la regola diventa "ricorrente" e torna nei ripassi e nei test.

### Dove sono i miei dati?

I dati restano **solo nel browser del dispositivo** che usi (localStorage), quindi telefono e PC non si sincronizzano tra loro.

- Per fare un backup o passare su un altro dispositivo, usa **Settings → Export my data**: scarica un file `.json`.
- Sull'altro dispositivo usa **Import my data**.
- Cancellare i dati di navigazione del browser cancella anche i progressi, quindi conviene esportare ogni tanto.

### Aggiungere lezioni nuove

1. Vai su **Plan → Add lessons → Download the template** (file `lessons/TEMPLATE.json`).
2. Modifica il file con un editor di testo seguendo le istruzioni nel campo `_help`.
3. Caricalo con **Import lesson file**.

Note sull'import:

- Le lezioni importate compaiono in fondo al piano, nel gruppo "My lessons", e si possono rimuovere con ✕.
- Se il file contiene un errore, l'app spiega quale esercizio correggere.

### Limiti da conoscere

- La correzione è automatica ma **non intelligente**: accetta le risposte previste nel file della lezione (spesso più di una), tollera maiuscole, contrazioni (doesn't = does not) e piccoli errori di battitura, che vengono segnalati. Una risposta corretta ma non prevista viene segnata come sbagliata: in quel caso leggi la spiegazione e giudica tu.
- Gli esercizi di ogni lezione sono 15–17: ripetendo una lezione alcune frasi tornano (è voluto, per il ripasso).

## Per sviluppatori

HTML, CSS e JavaScript (moduli ES) senza build e senza dipendenze. Tutto il sito è nella cartella `public/`.

```
public/
  index.html, manifest.webmanifest, sw.js, css/, icons/
  js/app.js            router e avvio (carica le lezioni da lessons/index.json)
  js/lesson-engine.js  flusso della lezione: ripasso, esercizi, correzione, extra, fine
  js/core/             logica pura, testata in Node: content, grading, tracker, handbook, storage, curriculum
  js/views/            pagine: dashboard, plan, lesson, handbook, mistakes, settings
  lessons/             L01.json … L30.json, index.json, TEMPLATE.json
scripts/serve.js       piccolo server statico per provare in locale
test/                  test unitari (node:test) e test end-to-end (Playwright)
```

Comandi (serve Node 18 o successivo):

```bash
npm start          # http://localhost:8080
npm test           # test unitari + validazione di tutte le lezioni
npm run test:e2e   # test nel browser (serve Playwright: npm install --no-save playwright && npx playwright install chromium)
```

Il test `content.test.js` controlla ogni file in `public/lessons/`:

- la spiegazione deve essere completa;
- ci devono essere almeno 15 esercizi, dei 4 tipi;
- ogni regola deve essere usata almeno 2 volte;
- ogni risposta prevista deve essere corretta per il correttore;
- non ci devono essere frasi duplicate tra lezioni.

Per aggiungere una lezione al piano integrato, aggiungi il file e il suo nome in `lessons/index.json`, poi la voce in `js/core/curriculum.js`.

Pubblicazione: il contenuto di `public/` va servito come sito statico (per esempio con GitHub Pages). Non ci sono chiavi né segreti.
