# Dataset and workbook contract

## Dataset object

```json
{
  "brief": {},
  "master": [],
  "relations": [],
  "historical": [],
  "coverage": [],
  "reviewLog": []
}
```

`master` contains one row per unique `creatorKey`. `relations` contains one latest valid `exchange + platform + canonical profile` record. `historical` contains preserved creator keys, not duplicate creator objects.

## Master fields

Required formal fields:

```text
creatorKey, name, country, geoEvidence, language, platform, profileUrl,
followers, followerVerifiedDate, followerSource, accountType, grade, status,
promotedExchanges, latestPromotionDate, latestCryptoDate, activityUrl, comments
```

Optional: `tg`, `tgFollowers`, `relatedProfiles`, `contact`, `priority`.

Historical rows additionally require `preserveReason`.

## Relation fields

```text
creatorKey, exchange, platform, profileUrl, followers, postDate, postUrl,
evidenceType, evidenceSummary, isPromotional, isProject, isNegative,
followerVerifiedDate, followerSource, latestCryptoDate, activityUrl
```

When available, store author verification in `evidenceAuthor`, `profileHandle`, or `channelId`.

## Business workbook

Default sheets:

1. `Summary`: frozen brief, formal/historical counts, target shortfall, grade/platform/exchange totals, and color key.
2. `KOL Master`: formal A/B/C creators only, sorted by evidence-platform followers descending.
3. `Historical Archive`: only when updating a baseline and historical rows exist.
4. One sheet per exchange: latest valid promotion relationship per platform profile.

URLs must appear as their complete original text. Do not replace them with labels such as “点击查看”.

Color precedence:

1. Cross-exchange creator: light red row, dark-red bold font.
2. B grade: yellow row.
3. C grade: light orange row.
4. Historical: gray row.

## Internal review log

Do not show unresolved candidates in the default workbook. Keep an internal `reviewLog` with decision, issue, action, source URL, creator key, and affected relationship count. Include it as a workbook sheet only when `outputMode=audit`.
