# The fact pack

The only numbers allowed in generated copy. Built from the database at draft time
and inlined into the pack, so a pack renders the same a month later even as the
corpus grows.

## Corpus facts (no scan id)

| id | meaning |
| --- | --- |
| `registry.total` | site entries in the registry |
| `scans.total` | documents scanned |
| `scans.avgScore` | mean toxicity score, rounded |
| `scans.band.high` | scans scoring 67–100 |
| `scans.band.medium` | scans scoring 34–66 |
| `scans.band.low` | scans scoring 0–33 |
| `scans.worst` | the highest score; `subject` is its domain |
| `scans.best` | the lowest score; `subject` is its domain |
| `findings.high` | high-severity findings across all scans |
| `findings.top1` … `top3` | the three most common finding categories |

## Single-scan facts (`from-scan <id>`)

| id | meaning |
| --- | --- |
| `scan.score` | that document's toxicity score |
| `scan.findings` | total findings |
| `scan.findings.high` / `.medium` / `.low` | findings per band |

## What the validator allows

Every number in the copy must be one of:

1. A fact value from the pack.
2. A structural number of the scale: 0, 33, 34, 66, 67, 100.
3. A four-digit year, 1900–2100.
4. A small ordinal, 1–10 (slide numbers, list positions) — except as the numerator
   of a ratio ("9 out of 10"), which must be grounded like any other figure.

Anything else is `ungrounded-number` and the save is refused. There is exactly one
automatic retry on the fallback model; after that the draft comes back to you.

## Bands

Fixed in `src/lib/types.ts`. ≥67 high (Flag Red), ≥34 medium (Signal Amber), else
low (Verified Teal). These are the scale, not findings — do not write prose facts
about them.
