# GrammarLab: English Grammar Study

App per studiare la grammatica inglese (livello B1+), con lezioni, esercizi e correzioni generati da Claude ed esempi presi dal lavoro: nastri adesivi, fustellatura, datasheet, reclami, thermal pad, BESS.

È un sito statico: si apre dal browser (anche dal telefono) e i dati restano salvati nel browser di quel dispositivo. Non ci sono account né server.

## Come si usa

1. Apri il link del sito dal telefono o dal computer.
2. Vai in **Settings** e incolla la tua chiave della Claude API. Se vuoi solo provare l'app, attiva invece **Demo mode**.
3. Dal **Dashboard** premi **Start**.

Sul telefono puoi aggiungere l'app alla schermata Home: in Safari usa Condividi → "Aggiungi a Home", in Chrome il menu ⋮ → "Aggiungi a schermata Home".

## La chiave API

- Si crea nella [Claude Console](https://platform.claude.com), alla voce API Keys.
- Consigliato: crea una chiave usata solo da questa app e imposta un **limite di spesa mensile** nella Console.
- La chiave viene salvata solo nel browser del dispositivo, in chiaro, e viene inviata solo ad api.anthropic.com. Non è nel codice e non finisce nel file di export.

## I tuoi dati

- Sono salvati nel browser di ogni dispositivo. Telefono e computer hanno quindi dati separati.
- Per fare un backup, o per passare i dati da un dispositivo all'altro: **Settings → Export JSON**, poi sull'altro dispositivo **Import JSON**.
- Se cancelli i dati di navigazione del browser, perdi anche i dati dell'app: esporta ogni tanto.

## Contenuto

- 30 lezioni progressive più 3 test di ripasso da 20 frasi (dopo le lezioni 10, 20 e 30).
- Ogni lezione: ripasso (3 frasi) → spiegazione → 10 esercizi → correzione → extra round sulle regole sbagliate → fine.
- Handbook di grammatica che cresce da solo, con ricerca, indice e stampa in PDF.
- Mistake tracker per regola: le regole sbagliate 2 o più volte diventano "recurring" e tornano nei ripassi e nei test.

---

## Per sviluppatori

Solo file statici in `public/` (HTML, CSS e moduli JavaScript, senza build). Il browser chiama direttamente la Claude API (`public/js/core/claude.js`). Modello predefinito: `claude-opus-5-5`, modificabile in Settings.

```
public/js/core/   logica pura, testata in Node: curriculum, grading, tracker, handbook,
                  storage, prompts, schemas (JSON schema + validatore), claude (chiamata API),
                  tasks (prompt → Claude o demo → validazione → pulizia), mock (contenuti demo)
public/js/        lesson-engine.js (flusso della lezione), views/ (pagine), app.js (router)
public/sw.js      service worker (apertura offline, network-first)
scripts/serve.js  piccolo server locale per sviluppo e test
```

```bash
npm start          # http://localhost:8080
npm test           # test unitari (nessuna chiamata API)
npm run test:e2e   # lezione completa in un browser headless, in demo mode
                   # richiede: npm install --no-save playwright && npx playwright install chromium
```

Pubblicazione: il contenuto di `public/` viene pubblicato su GitHub Pages dal branch `gh-pages`.
