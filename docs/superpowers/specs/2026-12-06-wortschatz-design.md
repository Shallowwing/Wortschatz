# Wortschatz: design (basic version)

## Why
A personal German vocabulary trainer for one learner whose vocabulary is the weak spot. ToWords only covers English, and general flashcard apps don't drill German-specific things like der/die/das and plurals. The goal is learning, not revenue.

## Goals
- Teach the official **Goethe B1 Wortliste** with spaced repetition, a few new words per day.
- A word counts as **mastered** only when it can be **recognised, typed (with article) and spoken**.
- Let the learner **create lists and import their own CSV word lists**.

## Non-goals (for now)
B2 list (comes after B1), sync and login, phone app, conjugation and separable-verb drills, AI-generated sentences, streaks and charts.

## Anti-goals
- Shipping the copyrighted Goethe content. The PDF and the CSV derived from it stay in `data-private/` (gitignored) and are loaded only through the app's own Import screen.
- Being so harsh that typing is a chore: `ae/oe/ue/ss` count as ä/ö/ü/ß.

## Decided with the learner
- Meanings in **English**.
- **Laptop browser** first (Chrome), with data stored locally plus a JSON backup export/import.
- Colours from colorhunt `5D866C · C2A68C · E6D8C3 · F5F5F0`. Everything else is left to the builder.

## Approaches considered
1. **Local web app (chosen)**: Vite + React + TS, IndexedDB storage. $0, no accounts, fastest to daily use.
2. Hosted app with login and sync: more setup and more moving parts before any learning happens.
3. Native phone app: much more work, and the speech and typing drills suit a laptop keyboard better.

## How it works
- **Word**: german, article, plural, meaning, example, notes.
- **Three skill cards per word**, each with its own FSRS schedule (`ts-fsrs`):
  - **Recognise**: German word plus audio, choose the meaning from 4. Right counts as Good, wrong as Again.
  - **Type**: English meaning plus the example with the word blanked out, type the German.
    - Correct counts as Good.
    - Case-only errors or a missing "sich" count as Hard.
    - A wrong or missing article, or a wrong spelling, counts as Again.
  - **Speak**: meaning plus the blanked example, then speak.
    - Uses Chrome `SpeechRecognition` (de-DE). A match counts as Good.
    - On a miss, the learner can retry, choose "I said it right" (Hard) or "Wrong" (Again).
    - Without a mic, or once it fails, the card switches to reveal-and-self-grade: Good, Hard or Again.
- **Daily queue**, in priority order:
  1. Due cards
  2. A new word, limited by new-words-per-day (default 10)
  3. Cards coming due within 15 minutes
  4. Done
- A new word gets a "meet" card first. Its three skill cards then follow in order.
- **Mastered**: all three cards are in the Review state with an interval of at least 21 days.
- **Screens**:
  - Today: due count, new words left, progress.
  - Session.
  - Lists: create, rename, delete, search and edit words, import CSV, download a template, export CSV.
  - Settings: new words per day, German voice, mic test, backup export/import, delete all data.
- Keyboard: Enter for the main action, 1–4 for choices, Esc to end the session.

## Builder's calls
- Text is `#2E3B33`. Buttons are white bold text on the primary colour. The "wrong" colour is `#B5654A`. Light mode only.
- Importing into a list skips words already in it, matched on article plus word.
- Goethe parsing (`scripts/parse-goethe.py`, `scripts/build-goethe-csv.py`):
  - Skips the Wortgruppen section, prefixes, regional-only (A/CH) words and entries without examples.
  - Result: 2,752 words. English glosses written by Claude.
