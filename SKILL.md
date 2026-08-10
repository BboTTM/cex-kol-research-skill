---
name: cex-kol-research-skill
description: Use when researching, expanding, refreshing, reviewing, or delivering CEX KOL and influencer lists across X, Telegram, YouTube, or Instagram for specified exchanges, ranking ranges, regions, languages, dates, follower thresholds, platform preferences, or creator counts.
---

# CEX KOL Research

Produce a defensible CEX KOL workbook from public promotion evidence. Apply defaults consistently so a short brief can run without repeated clarification.

## Start from a normalized brief

Read [references/master-prompt.md](references/master-prompt.md). Normalize the request before searching:

```bash
node scripts/parse_brief.mjs --text '<user request>' --today YYYY-MM-DD
```

Ask only when `exchanges`/ranking scope or `region` is missing. Apply every other default without asking. A target count means unique `creatorKey` values, not promotion rows. Treat it as a minimum coverage goal, never as an output cap: finish the required search and deliver every qualified creator found.

If the request names a ranking range, retrieve and record the authoritative ranking snapshot at the search cutoff before building the matrix. Apply exclusions after resolving the snapshot.

## Execute the full search

Read [references/research-rules.md](references/research-rules.md) before judging candidates. Generate the coverage manifest:

```bash
node scripts/generate_query_matrix.mjs brief.json --snapshot exchanges.json
```

Complete every `exchange × platform × language/region` cell. Prefer requested platforms in ordering only; never use a soft platform preference as a quality exception.

Use current platform tools first, then a logged-in browser when authorized, followed by public search, canonical pages, feeds, metadata, descriptions, and captions. Never store passwords, cookies, API keys, or authentication artifacts in the skill or outputs.

For every accepted creator:

1. Verify the current evidence-platform audience is strictly above the threshold.
2. Verify direct positive promotion inside the requested date range.
3. Verify current Crypto activity inside `cryptoActiveDays`.
4. Verify geography or target-language-market evidence.
5. Verify the content belongs to the claimed profile and retain the canonical URL.
6. Reverse-search all other target exchanges.

After the matrix, run two reverse-expansion rounds. Stop only after both rounds add zero qualified creators. Do not lower the follower, promotion, activity, geography, or authenticity gates to hit a number.

## Normalize, grade, and audit

Read [references/output-schema.md](references/output-schema.md) before producing JSON.

- Keep the latest valid `exchange + platform + canonical profile` relationship.
- Merge platforms into one `creatorKey` only with explicit public identity evidence.
- Put new A/B/C creators in the formal list.
- Use `历史保留` only when updating an accepted baseline; require a preservation reason and exclude it from formal totals.
- Resolve or exclude uncertain candidates. Do not create a pending-review sheet to inflate coverage.

Run the blocking audit:

```bash
node scripts/audit_candidates.mjs dataset.json \
  --threshold 500 --start 2025-01-01 --end YYYY-MM-DD \
  --as-of YYYY-MM-DD --activity-days 180 --target 200
```

Fix every error. Warnings may remain only for historical rows or explicitly documented limitations.

## Build and verify the workbook

Use the spreadsheet skill and its bundled runtime. Build the default business workbook:

```bash
node scripts/build_workbook.mjs dataset.json --output result.xlsx
```

Default sheets are `Summary`, `KOL Master`, and one sheet per exchange. Add `Historical Archive` only when a baseline supplies preserved rows. Generate the audit-oriented sheets only when the user explicitly requests `outputMode=audit`.

Keep every URL as complete visible text so it remains recognizable after copying to Lark. Format cross-exchange creators red, B grade yellow, C grade light orange, and historical rows gray; red overrides all other fills.

Before delivery:

1. reconcile Summary, Master, historical, and exchange counts;
2. inspect representative values and formulas;
3. scan for formula errors and duplicate relationships;
4. render every sheet and check clipping, colors, and blank sheets;
5. verify workbook archive integrity and URL completeness.

Deliver the final workbook and a short count/shortfall summary. State the public-search cutoff and do not claim mathematical exhaustiveness.
