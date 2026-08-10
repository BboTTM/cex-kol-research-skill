# Research and qualification rules

## Hard gates

Every new formal creator must satisfy all of these:

1. Evidence-platform followers/subscribers/members are strictly above the threshold at verification time.
2. Direct positive CEX promotion falls within the frozen date range.
3. Crypto activity exists within `cryptoActiveDays` of the cutoff.
4. Region is explicit or the account demonstrably serves the requested language market.
5. Canonical profile, evidence, activity, and follower-source URLs are accessible and author-matched.
6. The account is a creator or creator-operated community, not an official/project/media/bot/company account.

Do not lower a hard gate to meet the requested quantity.

## Grades

- `A级`: explicit geography, direct promotion with CTA/benefit/recommendation, and Crypto activity within 90 days.
- `B级`: explicit geography and all hard gates pass, but Crypto activity is 91–180 days old or promotional benefit language is weaker while the positive recommendation remains unambiguous.
- `C级`: promotion, followers, activity, authorship, and authenticity pass, but only target-language CEX-market service is proven; country is unresolved. Explicit Spain or Portugal accounts are not Latin-American C grade.
- `历史保留`: baseline-only row failing a current hard gate; require `preserveReason` and never count it as formal.

## Promotion decisions

Include referral/register URLs with a benefit, sponsored segments, recommendations, bonuses, cards, Earn, cashback, fee discounts, campaigns, trading competitions, giveaways, ambassador content, tutorials with acquisition CTA, and exchange-hosted AMA/Space promotions.

Exclude passing mentions, venue lists, neutral news, comparisons without recommendation, shutdown/withdrawal/lawsuit/hack/scam/criticism content, competitor replacements, project self-listing announcements, old affiliate links under negative-news content, and inaccessible/private evidence.

## Platform evidence

### X

- Require a canonical `https://x.com/<author>/status/<id>` URL.
- Read the full post/reply/quote, date, author profile, current followers, bio, and recent Crypto post.
- A search/profile URL never substitutes for a status URL.
- Extract TG only when publicly linked by that creator.

### Telegram

- Require a public permanent message URL: `t.me/<channel>/<id>` or `t.me/s/<channel>/<id>`.
- Verify current public members/subscribers and recent Crypto activity.
- Exclude official channels, project channels, private groups, automated feeds, and repost-only news.

### YouTube

- Read title, `shortDescription`, manual/automatic captions, channel identity, publish date, and current subscribers.
- Accept a short sponsor/referral segment or standing description link even when the title omits the exchange.
- Label substantial videos `YouTube视频推广`; label short/description placements `YouTube片中/简介内嵌推广`; add `非主标题推广` when applicable.
- If the brand appears only visually or in uncaptioned audio, do not infer it.

### Instagram

- Require a direct post/Reel permalink, caption/context, author profile, current followers, and recent Crypto Post/Reel.
- Accept collaboration labels, promo codes, referral links, cards, campaigns, and explicit CTA.
- A tag without promotional context is insufficient.

## Identity and account types

Allowed account types:

- `个人KOL`
- `员工型KOL`
- `AMA/Space营销频道`
- `社区/Calls频道`

Merge cross-platform profiles only through explicit profile links or other strong public identity evidence. Otherwise create platform-specific `creatorKey` values. Cross-exchange status requires independently valid evidence for at least two target exchanges.

## Search completion

- Cover every exchange, requested platform, target language, and geography cell in the saved coverage manifest. For a named country, use that country as the single geography cell. For a broad region, freeze an authoritative country-membership list at run start; mark each country separately and record any excluded micro-market. A cell is complete only after the brand aliases and the promotion families in this document have been searched and the returned candidates reviewed.
- Treat the requested creator count as a minimum goal, not an output cap. Complete the matrix and deliver every qualified creator found even after the goal is reached.
- Deduplicate canonical content IDs before enrichment.
- Reverse-search every accepted creator across all other target exchanges.
- Record two reverse-expansion rounds after the main matrix.
- Stop only when both rounds add zero qualified creators.
- Report private, deleted, unindexed, and uncaptioned content as known coverage limitations.
