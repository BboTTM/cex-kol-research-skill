# Prompt and parameter contract

## One-line template

```text
使用 $cex-kol-research-skill，调研【地区】的【目标人数或不限量】【交易所名单/排名范围】CEX KOL，推广时间【开始日期】至【结束日期】；排除【交易所，可空】，优先【平台，可空】，按默认规则分级补足并直接输出Excel。
```

Example:

```text
使用 $cex-kol-research-skill，调研拉美地区不限量的CMC现货5–20名交易所CEX KOL，推广时间2025-01-01至今天；排除XT.COM，优先X和Telegram，按默认规则分级补足并直接输出Excel。
```

Minimal form:

```text
用CEX KOL skill抓200个拉美CMC5–20所KOL，排除XT，X和TG优先。
```

## Defaults

| Parameter | Default |
|---|---|
| `promotionStart` | `2025-01-01` |
| `promotionEnd` | execution date |
| `platforms` | X, Telegram, YouTube, Instagram |
| `followersThreshold` | strict `>500` on the evidence platform |
| `cryptoActiveDays` | 180 |
| `quotaPolicy` | `tiered` (A/B formal plus C supplement) |
| `platformMix` | natural distribution; named platforms are soft priority |
| `targetCreators` | unlimited when omitted |
| `outputMode` | `business` |

Only exchange scope and region are blocking. Do not ask about omitted defaults.

## Full JSON override

```json
{
  "exchangeScope": {
    "provider": "CMC",
    "market": "spot",
    "startRank": 5,
    "endRank": 20,
    "snapshotDate": "2026-08-10"
  },
  "exclusions": ["XT.COM"],
  "region": "拉美",
  "languages": ["西班牙语", "葡萄牙语"],
  "targetCreators": 200,
  "promotionStart": "2025-01-01",
  "promotionEnd": "2026-08-10",
  "platforms": ["X", "Telegram", "YouTube", "Instagram"],
  "followersThreshold": 500,
  "cryptoActiveDays": 180,
  "quotaPolicy": "tiered",
  "platformMix": { "priority": ["X", "Telegram"], "hardQuota": false },
  "baselineWorkbook": null,
  "outputMode": "business"
}
```

An explicit JSON value overrides the default. An explicit exchange list replaces ranking scope.

## Interpretation rules

- `200个` means a minimum goal of 200 unique creators after verified cross-platform identity merging. It is not a cap; deliver every qualified creator found after the stop condition is met.
- `X和TG优先` changes search order and effort, not evidence standards or hard quotas.
- `不限量` means finish the matrix and two zero-addition reverse rounds.
- `今天` resolves to the execution date and is frozen in the run brief.
- CMC ranges require a dated spot-ranking snapshot and must not silently change during a run.
- A baseline workbook preserves accepted creator keys; invalid rows become historical rather than formal.
