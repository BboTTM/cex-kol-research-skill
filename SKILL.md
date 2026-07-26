---
name: cex-kol-research-skill
description: Research, verify, deduplicate, and deliver multilingual CEX KOL lists from X and Telegram as polished Excel workbooks. Use when Codex needs to find influencers who promoted one or more centralized exchanges within a date range, enforce follower thresholds, exclude official/project/news accounts and passing mentions, classify account types and languages, locate Telegram only from X profiles, split results by exchange, highlight cross-exchange promoters, or review and expand an existing KOL workbook.
---

# CEX KOL Research

Build defensible KOL lists from public social evidence. Optimize for coverage without weakening the definition of promotion.

## Required companion workflows

- Use an available real-time X data tool first. If credentials are unavailable, state the limitation and continue with public X search, search engines, mirrors, and per-post detail endpoints.
- Use the spreadsheet skill and its required runtime for `.xlsx` authoring and verification.
- Browse the internet whenever the request asks for current, comprehensive, or source-linked research.

## Read before execution

- Read [references/research-rules.md](references/research-rules.md) before designing queries or judging candidates.
- Read [references/master-prompt.md](references/master-prompt.md) when the user asks for a reusable prompt, or when translating the workflow into a new research brief.

## Non-negotiable evidence standard

Include a row only when all conditions are true:

1. The author exceeds the requested X follower threshold at verification time.
2. The post falls inside the requested date range.
3. The post explicitly names the target exchange or an unambiguous official handle.
4. The post positively promotes the exchange, its product, campaign, referral, card, trading competition, AMA, listing collaboration, or user benefit.
5. The account is a KOL, creator, trader, analyst, community/AMA channel, or identifiable employee-type KOL—not the exchange, project, protocol, media outlet, automated feed, or corporate partner account.
6. The exact post URL and current profile URL resolve to the claimed author.

Do not count:

- shutdown/closure news, withdrawal warnings, lawsuits, hacks, criticism, or neutral market reporting;
- Arthur Hayes or another founder being mentioned without promoting the exchange;
- a token post that merely lists the exchange among many venues;
- replies that only praise a prize, point, or thread without independently promoting the exchange;
- posts promoting a competing exchange as a replacement;
- official, project, protocol, partner-product, media, bot, or news accounts.

Employee accounts may remain only when they function as personal KOLs. Label them `员工型KOL`.

## Workflow

### 1. Lock the output contract

Record:

- target exchanges;
- start/end dates;
- strict follower threshold (`>` unless the user says otherwise);
- required columns;
- desired workbook/tab structure;
- handling of employee-type KOLs;
- whether an existing workbook is the baseline.

Use the user's latest accepted workbook as the source of truth for style and inclusion logic.

### 2. Preserve the baseline

If a workbook exists:

1. Render every relevant sheet.
2. Read existing rows and hyperlinks.
3. Preserve accepted rows unless current evidence invalidates them.
4. Track net additions and removals separately.

Never edit read-only source material. Save the final workbook in the required output directory.

### 3. Build a multilingual search matrix

Search each exchange across:

- brand names, aliases, regional handles, hashtags, and product names;
- generic promotion verbs;
- local-language registration, bonus, reward, giveaway, competition, card, referral, AMA, and listing terms;
- likely employee/ambassador patterns;
- `from:<handle> <other exchange>` for cross-exchange verification.

Cover English, Chinese, Spanish, Portuguese, Turkish, Indonesian/Malay, Vietnamese, Russian, Ukrainian, Polish, French, German, Italian, Romanian, Japanese, Korean, Arabic, Persian, Thai, Filipino, Hindi, Bengali, and Urdu unless the user narrows geography.

Use multiple discovery paths because any single index is incomplete. Deduplicate candidate post IDs before enrichment.

### 4. Enrich candidates

For each candidate, retrieve:

- display name and handle;
- current X followers;
- profile bio and expanded profile URLs;
- full post text, language, timestamp, and canonical status URL;
- Telegram URL only when explicitly present in the X bio;
- Telegram followers only when publicly visible on the linked channel page.

Do not infer Telegram from the person's name, another website, or search-engine guesses.

### 5. Review semantics in two passes

Pass A — automated prefilter:

- date window;
- follower threshold;
- target brand present;
- promotional vocabulary present;
- negative/closure vocabulary absent;
- official/spam/project patterns absent.

Pass B — full-text human-quality review:

- read the full post, not a truncated snippet;
- decide whether the exchange itself is being promoted;
- inspect bio/name for account identity;
- reject news, criticism, replacements, and venue-only mentions;
- choose the latest valid promotional post per `handle + exchange`.

Never use a “待二次核验” sheet to inflate coverage. Resolve or exclude.

### 6. Classify rows

Use one of:

- `个人KOL`
- `员工型KOL`
- `AMA/Space营销频道`
- `社区/Calls频道`

Normalize the detected post language to a reader-facing Chinese label.

Comments should be concise and auditable:

`YYYY-MM-DD｜Exchange｜Promotion type`

Recommended promotion types:

- `注册链接/返佣推广`
- `奖金/抽奖活动`
- `AMA / Space`
- `产品/交易活动推广`
- `上币/项目联动`
- `品牌/产品宣传`

### 7. Detect cross-exchange promoters

Compute the intersection by lowercase X handle after final filtering. Search the opposite exchange for every new single-exchange candidate.

Only mark a cross-promoter when both sides have independently valid promotional posts. Apply a light-red fill and dark-red bold font to the entire row on every relevant sheet.

### 8. Build the workbook

Create one sheet per exchange and no extra review sheet unless requested.

Default columns:

`Name | X | Followers | TG | Followers | 账户类型 | Comments | 语种 | 最近一条宣传目标交易所的推文链接`

Requirements:

- sort by X followers descending;
- use numeric follower values with `#,##0`;
- make X, TG, and post URLs real clickable hyperlinks;
- freeze the header row;
- use a dark header, readable widths, wrapped text, and alternating light row fills;
- preserve the accepted workbook's visual language when updating it;
- highlight cross-exchange rows after banding so red wins.

### 9. Audit before delivery

Prepare a normalized JSON snapshot and run:

```bash
node scripts/audit_candidates.mjs candidates.json --threshold 500
```

Fix every blocking error:

- duplicate `exchange + handle`;
- followers at or below threshold;
- invalid X/profile/status/TG URLs;
- missing required fields;
- project/official/news leakage;
- cross-exchange flags inconsistent with the final intersection.

Then:

1. inspect representative spreadsheet ranges;
2. scan for formula errors;
3. render and visually review every sheet;
4. verify hyperlink relationships and workbook archive integrity;
5. report final counts, net additions/removals, cross-promoters, TG count, and search cutoff.

## Completion standard

State that the result reflects publicly searchable evidence as of the cutoff date. Do not claim mathematical exhaustiveness because deleted, private, unindexed, or inaccessible posts may exist.

Deliver only the final workbook unless the user requests raw data or methodology files.
