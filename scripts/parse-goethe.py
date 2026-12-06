"""Parse the Goethe-Zertifikat B1 Wortliste PDF into structured entries.

Usage:
    .venv/bin/python -I scripts/parse-goethe.py data-private/Goethe-Zertifikat_B1_Wortliste.pdf data-private/goethe-b1-parsed.json

Layout facts this relies on (checked against the 2016 PDF):
- Alphabetical section = pages 16-103, two columns per page.
- Each column has a headword sub-column and an example sub-column.
- Entries are separated by a blank line (vertical gap ~22pt vs 11pt line spacing).
- Headwords are sometimes right-aligned, so x-indentation means nothing.
- Body text is 8pt; headers, footers, letter headings and margin codes are other sizes.

The output is private (copyrighted source) and must stay in data-private/.
"""

import json
import re
import sys

import pdfplumber

FIRST_PAGE = 16  # 1-based, "2 Alphabetischer Wortschatz"
LAST_PAGE = 103
# (column x-range start, end, x where the example sub-column starts)
COLUMNS = [(0, 300, 128), (300, 600, 407)]
LINE_GAP = 15  # a vertical gap bigger than this starts a new entry block
ARTICLES = ("der", "die", "das")


def body_words(page):
    return [w for w in page.extract_words(extra_attrs=["size"]) if 7.5 < w["size"] < 8.5]


def column_lines(words, lo, hi, bound):
    """Group a column's words into lines: [(top, head_text, example_text)]."""
    # Head and example text on the same visual line can differ by ~2pt in
    # "top" on some pages, so cluster rows with a small tolerance.
    col = sorted((w for w in words if lo <= w["x0"] < hi), key=lambda w: w["top"])
    rows = {}
    anchor = None
    for w in col:
        if anchor is None or w["top"] - anchor > 3:
            anchor = w["top"]
        rows.setdefault(anchor, []).append(w)
    lines = []
    for top in sorted(rows):
        ws = sorted(rows[top], key=lambda w: w["x0"])
        head = [w["text"] for w in ws if w["x0"] < bound]
        ex = [w["text"] for w in ws if w["x0"] >= bound]
        # A headword glued to the example's sense number, e.g. "alltäglich1."
        if head:
            m = re.match(r"^(.*\D)(\d+\.)$", head[-1])
            if m and len(m.group(1)) > 1:
                head[-1] = m.group(1)
                ex.insert(0, m.group(2))
        lines.append((top, " ".join(head), " ".join(ex)))
    return lines


def join_wrapped(parts):
    """Join text lines, undoing end-of-line hyphenation ("Aben-" + "teuer")."""
    out = ""
    for p in parts:
        p = p.strip()
        if not p:
            continue
        if re.search(r"[a-zäöüß]-$", out) and re.match(r"^[a-zäöüß]", p):
            out = out[:-1] + p
        else:
            out = (out + " " + p).strip()
    return out


GENDER_PAIRS = {("Steward", "Stewardess"), ("Coiffeur", "Coiffeuse"), ("Cousin", "Cousine"),
                ("Fachmann", "Fachfrau")}
VERB_DONE = re.compile(r"\b(hat|ist)(/(hat|ist))?\s+\S")


def starts_article(t):
    return re.match(r"^(der|die|das)(/(der|die|das))?\b", t) is not None


def noun_of(t):
    m = re.match(r"^(?:der|die|das)(?:/(?:der|die|das))?\s*(?:\([^)]*\)\s*)?([^\s,/]+)", t)
    return m.group(1) if m else ""


def is_continuation(entry_head, cur):
    """Is head line `cur` part of the entry whose head lines so far are `entry_head`?"""
    prev = entry_head[-1].strip()
    joined = " ".join(entry_head)
    cur = cur.strip()
    if not cur:
        return True
    if joined.count("(") > joined.count(")"):
        return True  # unbalanced parenthesis, e.g. "(hat dürfen" + "als Modalverb)"
    if re.search(r"[,:;/→]$", prev) or cur.startswith(("(", "→", "/")):
        return True
    # Word broken across lines: "trans-" + "portiert"; plural broken: ", -" + "en"
    if re.search(r"[a-zäöüß]-$", prev) and re.match(r"^[a-zäöüß]", cur) and not starts_article(cur):
        return True
    if re.search(r",\s*-$", prev) and re.fullmatch(r"[a-z]{1,3}", cur):
        return True
    # Verb principal parts not finished yet: "lachen, lacht, lachte, hat" + "gelacht"
    first = entry_head[0].strip()
    if not starts_article(first) and "," in joined and not VERB_DONE.search(joined):
        return True
    if re.search(r"\b(hat|ist|es|hat/ist|ist/hat)$", prev):
        return True
    # Gendered pair: "der Arbeiter, -" + "die Arbeiterin, -nen"
    if starts_article(first) and starts_article(cur):
        a, b = noun_of(first), noun_of(cur)
        same = a == b  # der/die Angestellte
        feminine = cur.startswith("die") and b.endswith("in") and b[:3].lower() == a[:3].lower()
        if a and b and (same or feminine or (a, b) in GENDER_PAIRS):
            return True
    return False


def entries_from_pdf(path):
    """Return raw entries: [{"head": [lines], "ex": [lines], "page": n}]."""
    entries = []
    with pdfplumber.open(path) as pdf:
        for pno in range(FIRST_PAGE - 1, LAST_PAGE):
            words = body_words(pdf.pages[pno])
            for lo, hi, bound in COLUMNS:
                prev_top = None
                for top, head, ex in column_lines(words, lo, hi, bound):
                    # A blank line always starts a new entry. At the top of a
                    # column, the head may continue from the previous column.
                    gap = prev_top is not None and top - prev_top > LINE_GAP
                    prev_top = top
                    if head:
                        if not entries or gap or not is_continuation(entries[-1]["head"], head):
                            entries.append({"head": [head], "ex": [], "page": pno + 1})
                        else:
                            entries[-1]["head"].append(head)
                    if ex and entries:
                        entries[-1]["ex"].append(ex)
    return entries


UMLAUT = {"a": "ä", "o": "ö", "u": "ü", "A": "Ä", "O": "Ö", "U": "Ü"}


def umlaut(stem):
    """Umlaut the last a/o/u (au -> äu) of a noun stem."""
    for i in range(len(stem) - 1, -1, -1):
        c = stem[i]
        if c in UMLAUT:
            if c in "uU" and i > 0 and stem[i - 1] in "aA":
                return stem[: i - 1] + UMLAUT[stem[i - 1]] + stem[i:]
            if c in "aA" and i > 0 and stem[i - 1] in "aA":  # Saal -> Säle
                return stem[: i - 1] + UMLAUT[c] + stem[i + 1 :]
            return stem[:i] + UMLAUT[c] + stem[i + 1 :]
    return stem


def make_plural(noun, notation):
    notation = notation.strip()
    if not notation:
        return ""
    first = notation.split("/")[0].strip()  # "-s/-e" -> "-s"
    if first.startswith(("¨", "-")):
        um = first.startswith("¨")
        suffix = first.lstrip("¨").lstrip("-").strip()
        base = umlaut(noun) if um else noun
        return base + suffix
    # A full plural form, e.g. "Foren"
    return first


# One-off fixes for typos in the source PDF
OVERRIDES = {"festnehmen nimmt fest": "festnehmen"}

REGION = re.compile(r"\((?:D|A|CH)(?:,\s*(?:D|A|CH))*\)")


def parse_head(head_text):
    """Split a raw headword string into german/article/plural/notes."""
    raw = head_text
    text = raw.split("→")[0]  # drop regional cross-references
    regions = REGION.findall(text)
    regional_only = bool(regions) and not any("D" in r for r in regions)
    plural_only = bool(re.search(r"\((?:nur )?(?:Pl\.|Plural)\)", text))
    text = re.sub(r"\((?:nur )?(?:Pl\.|Plural)\)", "", text)
    text = REGION.sub("", text)
    text = re.sub(r"\s+", " ", text).strip().rstrip(",").strip()
    article = ""
    m = re.match(r"^(der|die|das)(?:\s*/\s*(?:der|die|das))*\s+(.*)$", text)
    if m:
        article = m.group(1)
        text = m.group(2)
    parts = [p.strip() for p in text.split(",")]
    german = parts[0]
    rest = [p for p in parts[1:] if p]
    plural = ""
    notes = ""
    # A second gendered form glued on: "der Arbeiter, - die Arbeiterin, -nen"
    extra = ""
    if article:
        joined = ", ".join(rest)
        m2 = re.search(r"\s(der|die|das)\s", " " + joined + " ")
        if m2:
            idx = (" " + joined).find(m2.group(0))
            extra = joined[idx:].strip()
            joined = joined[:idx].strip().rstrip(",").strip()
        rest = [p.strip() for p in joined.split(",") if p.strip()]
        if plural_only:
            notes = "plural only"
        elif rest:
            plural = make_plural(german, rest[0])
            if len(rest) > 1:
                notes = ", ".join(rest[1:])
        if extra:
            notes = (notes + "; " if notes else "") + extra
    else:
        # verbs: principal parts; adjectives etc: anything else
        notes = ", ".join(rest)
    if plural_only and not article:
        notes = (notes + "; " if notes else "") + "plural only"
    # "Rezeption/Reception": learn the first spelling, keep the rest as a note
    if article and "/" in german:
        first, *others = [g.strip() for g in german.split("/")]
        german = first
        notes = (notes + "; " if notes else "") + "also: " + ", ".join(others)
        if plural:
            plural = make_plural(first, rest[0]) if rest else ""
    german = OVERRIDES.get(german, german)
    return {
        "regional_only": regional_only,
        "german": german.strip(),
        "article": article,
        "plural": plural,
        "notes": notes.strip(),
        "head_raw": raw,
    }


def split_examples(ex_text):
    """Return a list of example sentences, stripping sense numbers."""
    if not ex_text:
        return []
    pieces = re.split(r"(?:^|\s)\d+\.\s", " " + ex_text)
    return [p.strip() for p in pieces if p.strip()]


def main(src, dst):
    raw = entries_from_pdf(src)
    entries = []
    seen = {}
    for b in raw:
        head = join_wrapped(b["head"])
        ex = join_wrapped(b["ex"])
        e = parse_head(head)
        e["examples"] = split_examples(ex)
        e["page"] = b["page"]
        if not e["german"] or e["german"].endswith("-") or "-" in e["german"].split(" ")[0][-1:]:
            continue  # word-formation prefixes like "Ferien-" are not words
        if e["regional_only"] or not e["examples"]:
            continue  # Austrian/Swiss-only words, and cross-reference fragments
        key = (e["article"], e["german"])
        if key in seen:  # duplicate headword: keep the first, merge examples
            seen[key]["examples"] += [x for x in e["examples"] if x not in seen[key]["examples"]]
            continue
        seen[key] = e
        e["id"] = len(entries) + 1
        entries.append(e)
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=1)
    print(f"{len(entries)} entries -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
