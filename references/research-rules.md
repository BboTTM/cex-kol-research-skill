# Multi-platform Research Rules

## Query matrix

For each exchange, combine its brand, product, official referral domain, and two or three local terms. Prefer several narrow searches.

| Region | Languages | Promotion terms |
|---|---|---|
| Global | English | sponsor, partner, affiliate, register, referral, bonus, reward, cashback, review, tutorial |
| Greater China | Chinese | 注册, 邀请码, 奖励, 活动, 抽奖, 交易赛, 开卡, 返佣 |
| Latin America | Spanish | regístrate, registro, referido, bono, sorteo, premio, código |
| Brazil | Portuguese | cadastre, indicação, bônus, sorteio, prêmio, código |
| Turkey | Turkish | kayıt ol, referans, bonus, ödül, yarışma |
| Indonesia/Malaysia | Indonesian/Malay | daftar, referral, bonus, hadiah, kode undangan |
| Vietnam | Vietnamese | đăng ký, giới thiệu, phần thưởng, mã |
| CIS | Russian/Ukrainian | регистрация, реферал, бонус, награда, конкурс |
| Europe | Polish/Romanian/French/German/Italian | zarejestruj, înregistrează, inscrivez-vous, registrieren, registrati |
| Japan | Japanese | 登録, 紹介, キャンペーン, 特典, 取引大会 |
| Korea | Korean | 가입, 추천, 이벤트, 보상, 거래대회 |
| MENA | Arabic/Persian | سجل, إحالة, مكافأة, مسابقة, ثبت نام, جایزه |
| South Asia | Hindi/Bengali/Telugu/Urdu | रजिस्टर, নিবন্ধন, బోనస్, رجسٹر, इनाम, পুরস্কার |
| Thailand/Philippines | Thai/Filipino | สมัคร, รางวัล, mag-register, referral, premyo |

Add platform-specific searches:

- X: `from:<handle> <exchange>`, product names, handles, referral domains.
- Telegram: exchange + channel/message keywords and public `t.me` URLs.
- YouTube: exchange + sponsor/referral/review/tutorial and quoted exchange referral domains in every language.
- Instagram: exchange + Reel/caption/collaboration/promo-code/referral searches.

## Evidence decision table

| Pattern | Decision | Reason |
|---|---|---|
| Direct referral/register URL plus benefit | Include | Acquisition promotion |
| Trading campaign, reward pool, card, Earn, or recommendation | Include | Product promotion |
| AMA/Space featuring the exchange | Include | Brand/event promotion |
| YouTube title is unrelated but description embeds a standing referral/discount link | Include | Description placement is promotion |
| YouTube transcript contains a short sponsor/referral segment | Include | In-video placement is promotion |
| Same YouTube video promotes both target exchanges | Include both | Independent evidence exists in one canonical content item |
| Individual KOL makes exchange central to a project-listing call to action | Include cautiously | Exchange-linked promotion |
| Project's own account announces its listing | Exclude | Project party, not KOL |
| Exchange appears only as a venue, hashtag, or historical reference | Exclude | Passing mention |
| Shutdown, closure, withdrawal, lawsuit, hack, scam, criticism | Exclude | News/risk content |
| Old affiliate links remain under a closure-news video | Exclude unless still framed as a current benefit | Current context controls |
| Competitor recommended after target exchange mention | Exclude | Promotes competitor |
| Official exchange/project/protocol/media/bot/company | Exclude | Not a KOL |

## YouTube extraction checklist

1. Retrieve the canonical video ID and channel ID.
2. Read `videoDetails.title` and `videoDetails.shortDescription`.
3. Read each available caption track; use manual captions first, then automatic captions.
4. Scan each target exchange separately.
5. Capture a bounded evidence window around the brand or exchange-owned URL.
6. Require promotional vocabulary/benefit and reject negative vocabulary in the same context.
7. Verify exact publish date through the channel RSS/feed.
8. Verify current subscribers on the channel page.
9. Keep the latest valid item per `channel + exchange`.
10. Manually review every accepted item.

Direct description links are strong evidence, but mere brand hashtags are not. When no caption or description exposes the exchange, note that uncaptioned placements may remain undiscoverable.

## Account classification

- `员工型KOL`: personal profile names an exchange role/employer and operates as an individual.
- `AMA/Space营销频道`: creator channel hosting or selling AMAs, Spaces, giveaways, or promotions.
- `社区/Calls频道`: calls group, club, alpha community, or announcement channel run as a creator community.
- `个人KOL`: individual creator, trader, analyst, educator, investor, or ambassador.

## Candidate JSON schema

The audit script accepts X-style legacy rows and multi-platform rows:

```json
[
  {
    "name": "Example Creator",
    "platform": "YouTube",
    "profileUrl": "https://www.youtube.com/channel/UC...",
    "followers": 12000,
    "tg": "https://t.me/example",
    "tgFollowers": 3400,
    "accountType": "个人KOL",
    "comments": "2026-03-01｜Exchange｜YouTube片中/简介内嵌推广；含 referral",
    "lang": "西班牙语",
    "exchange": "Exchange",
    "postDate": "2026-03-01",
    "postUrl": "https://www.youtube.com/watch?v=...",
    "creatorKey": "optional-explicit-cross-platform-identity",
    "isProject": false,
    "isPromotional": true,
    "isCross": false
  }
]
```

Use `brand` as an alias for `exchange`. For legacy X rows, `handle` may replace `profileUrl`; the audit script derives the X profile URL.

## Review checklist

- Full content context is positively promotional.
- Followers/subscribers are current and strictly above threshold.
- Date is inside the requested range.
- Author is not official/project/media/bot/company.
- Canonical profile and content links are retained.
- Latest valid evidence is selected for each platform profile/exchange.
- TG is exposed by the same creator's profile/content, not guessed.
- Cross-exchange evidence is independently valid on both sides.
- No unresolved candidates are included.
