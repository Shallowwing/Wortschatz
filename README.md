# Wortschatz

A personal German vocabulary trainer: spaced repetition (FSRS). A word only counts as mastered once you can **recognise**, **type** and **say** it.

## Run it

```bash
npm install
npm run dev
```

Then open https://wwortschatz.vercel.app/ in any browser.

## Word lists

Go to **Lists → Import words from a CSV file**. Columns: `german, article, plural, meaning, example, notes`. Only `german` and `meaning` are required. There is a template download in the app.

The Goethe B1 list is copyrighted, so it isn't in this repo. To rebuild your private copy:

1. Download `Goethe-Zertifikat_B1_Wortliste.pdf` into `data-private/`.
2. Run `scripts/parse-goethe.py`, then `scripts/build-goethe-csv.py` (needs `pdfplumber`).
3. Import `data-private/goethe-b1.csv` in the app.

## Your data

Everything is stored in this browser (IndexedDB). Use **Settings → Export backup** now and then.

## Development

- `npm test` runs the unit tests.
- `npm run build` runs the type-check and a production build.
