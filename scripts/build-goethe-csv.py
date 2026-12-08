"""Merge the parsed Goethe B1 entries with the English meanings into the import CSV.

Usage:
    .venv/bin/python -I scripts/build-goethe-csv.py

Reads  data-private/goethe-b1-parsed.json + data-private/meanings/*.tsv
       + data-private/extras/*.tsv  (id, word-type code, English translation of the example)
Writes data-private/goethe-b1.csv
       (columns: german,article,plural,meaning,example,notes,type,example_en)

A meaning of "-" marks a parse fragment that is not a real word; those rows are dropped.
"""

import csv
import glob
import json
import os

ROOT = os.path.join(os.path.dirname(__file__), "..", "data-private")

# Fixes for entries the PDF layout merged or garbled (by parsed id).
FIXES = {
    675: {"german": "sich erkälten"},
    725: {"german": "Fachmann", "plural": "Fachleute", "notes": "die Fachfrau, -en"},
    1159: {"german": "irgendein", "meaning": "some; any (at all)"},
    1806: {"german": "rechtzeitig"},
    2335: {"german": "übertreiben"},
    773: {"notes": "nimmt fest, nahm fest, hat festgenommen"},
    231: {"article": "die"},
    1787: {"article": "der"},
    2522: {"article": "der"},
    991: {"article": "das"},
}


TYPES = {
    "n": "noun", "v": "verb", "adj": "adjective", "adv": "adverb", "prep": "preposition",
    "conj": "conjunction", "pron": "pronoun", "art": "article", "num": "number",
    "int": "interjection", "phr": "phrase", "part": "particle",
}


def load_extras():
    extras = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "extras", "*.tsv"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.rstrip("\n")
                if not line.strip():
                    continue
                id_, code, en = line.split("\t", 2)
                if code not in TYPES:
                    raise SystemExit(f"{path}: unknown type {code!r} for id {id_}")
                extras[int(id_)] = (TYPES[code], en.strip())
    return extras


def load_meanings():
    meanings = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "meanings", "*.tsv"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.rstrip("\n")
                if not line.strip():
                    continue
                id_, meaning = line.split("\t", 1)
                meanings[int(id_)] = meaning.strip()
    return meanings


def main():
    with open(os.path.join(ROOT, "goethe-b1-parsed.json"), encoding="utf-8") as f:
        entries = json.load(f)
    meanings = load_meanings()
    extras = load_extras()
    missing = [e["id"] for e in entries if e["id"] not in meanings]
    if missing:
        raise SystemExit(f"missing meanings for ids: {missing[:20]} ... ({len(missing)})")

    rows, dropped = [], 0
    for e in entries:
        fix = FIXES.get(e["id"], {})
        meaning = fix.get("meaning", meanings[e["id"]])
        if meaning == "-":
            dropped += 1
            continue
        if e["id"] not in extras:
            raise SystemExit(f"missing type/translation for id {e['id']}")
        rows.append({
            "german": fix.get("german", e["german"]),
            "article": fix.get("article", e["article"]),
            "plural": fix.get("plural", e["plural"]),
            "meaning": meaning,
            "example": e["examples"][0] if e["examples"] else "",
            "notes": fix.get("notes", e["notes"]).rstrip("."),
            "type": extras[e["id"]][0],
            "example_en": extras[e["id"]][1],
        })

    out = os.path.join(ROOT, "goethe-b1.csv")
    with open(out, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["german", "article", "plural", "meaning", "example", "notes", "type", "example_en"])
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} words written to {out} ({dropped} fragments dropped)")


if __name__ == "__main__":
    main()
