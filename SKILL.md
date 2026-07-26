---
name: cex-kol-research-skill
description: Research, verify, deduplicate, and deliver multilingual CEX KOL lists across X, Telegram, YouTube, and Instagram as polished Excel workbooks. Use when Codex needs to find creators who promoted one or more exchanges within a date range, detect short or description-only YouTube exchange placements, enforce follower thresholds, exclude official/project/news accounts and passing mentions, classify platforms/account types/languages, split results by exchange, highlight cross-exchange promoters, or expand and review an existing KOL workbook.
---

# CEX KOL Research

Build defensible multi-platform KOL lists from public evidence. Optimize for coverage without weakening the definition of promotion.

## Required companion workflows

- Use available real-time platform tools first; continue with public search, search engines, page metadata, feeds, captions, and canonical content endpoints when credentials are unavailable.
- Use the spreadsheet skill and its required runtime for `.xlsx` authoring and verification.
- Browse the internet for current, comprehensive, or source-linked research.

## Read before execution

- Read [references/research-rules.md](references/research-rules.md) before designing queries or judging candidates.
- Read [references/master-prompt.md](references/master-prompt.md) when the user asks for a reusable prompt or when translating this workflow into a research brief.

## Non-negotiable evidence standard

Include a row only when all conditions are true:

1. The profile exceeds the requested follower/subscriber threshold at verification time.
2. The evidence date falls inside the requested range.
3. The content explicitly names the target exchange, official handle, or direct exchange-owned referral/campaign URL.
4. The content positively promotes the exchange, product, campaign, referral, card, competition, AMA, listing collaboration, or user benefit.
5. The account is a creator, trader, analyst, community/AMA channel, or identifiable employee-type KOL—not the exchange, project, protocol, media outlet, bot, or corporate partner.
6. The exact content URL and profile URL resolve to the claimed author.

YouTube exception: the title does not need to name the exchange. A direct referral/discount/campaign link in the description or a promotional exchange segment in the transcript counts, including a short placement inside an otherwise unrelated video.

Do not count:

- shutdown/closure news, withdrawal warnings, lawsuits, hacks, criticism, scam claims, or neutral reporting;
- founder mentions without exchange promotion;
- venue lists without an acquisition link, benefit, recommendation, or call to action;
- project accounts announcing their own token listing;
- replies/comments that do not independently promote the exchange;
- a competing exchange promoted as a replacement;
- official, project, protocol, media, bot, automated feed, or partner-company accounts.

Employee accounts may remain only when they function as personal KOLs. Label them `员工型KOL`.

## Workflow

### 1. Lock the output contract

Record:

- target exchanges;
- platforms;
- start/end dates;
- strict follower threshold (`>` unless specified otherwise);
- required columns and sheets;
- account-type policy;
- whether an accepted workbook is the baseline.

Use the user's latest accepted workbook as the source of truth for style and inclusion logic.

### 2. Preserve the baseline

If a workbook exists:

1. Render every relevant sheet.
2. Read current rows, styles, hyperlinks, and red cross-promoter rows.
3. Preserve accepted rows unless new verification invalidates them.
4. Track net additions, updates, and removals separately.

Never edit read-only source material. Save the final workbook in the required output directory.

### 3. Build a multilingual search matrix

Search each exchange and platform across:

- brand names, aliases, handles, hashtags, product names, cards, Earn, campaigns, and referral domains;
- sponsor, partner, ambassador, affiliate, referral, register, bonus, reward, giveaway, competition, review, tutorial, and promo terms;
- local-language registration, discount, reward, card, referral, AMA, and listing terms;
- opposite-exchange queries for every accepted creator.

Cover English, Chinese, Spanish, Portuguese, Turkish, Indonesian/Malay, Vietnamese, Russian, Ukrainian, Polish, French, German, Italian, Romanian, Japanese, Korean, Arabic, Persian, Thai, Filipino, Hindi, Bengali, Telugu, and Urdu unless geography is narrowed.

Use several narrow queries rather than one broad query. Deduplicate canonical content IDs before enrichment.

### 4. Discover by platform

#### X

- Search posts, replies, quotes, campaigns, product names, referral links, and employee/ambassador patterns.
- Retrieve the full post, current followers, bio, timestamp, language, and canonical status URL.
- Extract Telegram only when the X bio explicitly contains it.

#### Telegram

- Search public channel names, bios, messages, invite/campaign terms, and exchange-owned URLs.
- Retain the exact public message permalink and visible member/subscriber count.
- Exclude the exchange's official channels, project channels, repost-only news feeds, and inaccessible/private evidence.

#### YouTube

Search titles, descriptions, captions, and referral domains. Do not rely on titles alone.

For each candidate video:

1. Read `videoDetails.shortDescription`.
2. Read available manual or automatic caption tracks and flatten them to text.
3. Search each target exchange independently so a single video can qualify for multiple exchanges.
4. Look around the brand mention or direct referral URL for sponsor, partner, referral, registration, bonus, cashback, discount, reward, campaign, or local-language equivalents.
5. Verify the exact publish date from the channel feed and current subscriber count from the channel page.
6. Keep the latest valid promotional video per `channel + exchange`.

Use direct exchange URL patterns where available, such as registration, invite, campaign, card, or referral paths. Reject closure/news context even when old affiliate links remain in the description unless the current video itself still presents the link as a user benefit or standing recommendation.

Classify evidence in Comments:

- `YouTube视频推广`: the video is substantially about the exchange.
- `YouTube片中/简介内嵌推广`: a short spoken segment or description placement promotes the exchange.
- Add `非主标题推广` when the exchange is absent from the title.

If captions and description both omit the brand, report that purely visual or uncaptioned audio placements may remain undiscoverable. Do not claim exhaustiveness.

#### Instagram

- Search captions, Reels, profile bios, tagged collaborations, referral links, cards, campaigns, and promo codes.
- Retain a direct post/Reel permalink and current follower count.
- Exclude brand-owned pages, project pages, aggregators, and posts that only tag the exchange without a call to action.

### 5. Review semantics in two passes

Pass A — automated prefilter:

- date and follower threshold;
- brand or exchange-owned URL present;
- promotional vocabulary or benefit present;
- negative/closure vocabulary absent;
- official/project/media/spam patterns absent.

Pass B — full-context review:

- read the complete post, message, caption, description, or transcript context;
- confirm the exchange itself is promoted;
- inspect profile identity and account type;
- reject news, criticism, replacements, and venue-only mentions;
- select the latest valid evidence per `platform profile + exchange`.

Never use a “待二次核验” sheet to inflate coverage. Resolve or exclude.

### 6. Normalize identity and classify rows

Use one of:

- `个人KOL`
- `员工型KOL`
- `AMA/Space营销频道`
- `社区/Calls频道`

Normalize language to a reader-facing Chinese label.

Treat each platform profile as a distinct row. Merge identities across platforms only when an explicit profile link or other strong public evidence proves they are the same creator. Do not guess from display names.

Comments format:

`YYYY-MM-DD｜Exchange｜Platform evidence type；short evidence summary`

### 7. Detect cross-exchange promoters

Compute the intersection after final filtering using:

1. `creatorKey` when cross-platform identity is explicitly verified; otherwise
2. lowercase `platform + canonical profile URL`.

Only mark a cross-promoter when both exchanges have independently valid evidence. Apply a light-red fill and dark-red bold font to the entire row on every relevant sheet.

### 8. Build the workbook

Create one sheet per exchange and no unresolved-candidate sheet unless requested.

Default columns:

`Name | 平台 | 账号/主页 | Followers | TG | Followers | 账户类型 | Comments | 语种 | 最近一条宣传目标交易所的内容链接`

Requirements:

- sort by profile followers descending;
- store follower values as numbers with `#,##0`;
- make profile, TG, and evidence URLs real clickable hyperlinks;
- freeze the header row;
- use a dark header, readable widths, wrapped text, and alternating light fills;
- preserve the accepted workbook's visual language;
- apply cross-exchange red styling after row banding so red wins.

For TG, use only a Telegram link explicitly exposed by the same creator's profile or content brief. Leave blank when absent; do not infer by name.

### 9. Audit before delivery

Prepare normalized JSON and run:

```bash
node scripts/audit_candidates.mjs candidates.json \
  --threshold 500 --start 2026-01-01 --end 2026-12-31
```

Fix every blocking error:

- duplicate `exchange + platform + profile`;
- followers at or below threshold;
- invalid profile/evidence/TG URLs;
- missing platform, profile, evidence date, or required fields;
- project/official/news leakage;
- cross-exchange flags inconsistent with the final intersection.

Then:

1. inspect representative ranges on every sheet;
2. scan for spreadsheet formula errors;
3. render and visually review every sheet;
4. verify hyperlink relationships and workbook archive integrity;
5. report counts by exchange/platform, net additions/removals, cross-promoters, TG count, and search cutoff.

## Completion standard

State that the result reflects publicly searchable evidence as of the cutoff date. Do not claim mathematical exhaustiveness because deleted, private, unindexed, uncaptioned, or inaccessible content may exist.

Deliver only the final workbook unless raw data, prompts, or methodology files are requested.
