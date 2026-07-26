# Research Rules

## Query matrix

For each exchange, combine the brand with two or three terms per language. Prefer several narrow searches over one broad search.

| Region | Languages | Example promotion terms |
|---|---|---|
| Global | English | register, referral, bonus, giveaway, campaign, competition, reward, earn, card, AMA, listing |
| Greater China | Chinese | 注册, 邀请码, 奖励, 活动, 抽奖, 福利, 交易赛, 开卡, 返佣, 上币 |
| Latin America | Spanish | regístrate, registro, bono, sorteo, premio, ganar, código |
| Brazil | Portuguese | cadastre, bônus, sorteio, prêmio, ganhe, código |
| Turkey | Turkish | kayıt ol, bonus, ödül, yarışma, işlem kampanyası |
| Indonesia/Malaysia | Indonesian/Malay | daftar, bonus, hadiah, kompetisi, kode undangan |
| Vietnam | Vietnamese | đăng ký, phần thưởng, cuộc thi, mã giới thiệu |
| CIS | Russian/Ukrainian | регистрация, бонус, розыгрыш, торговый конкурс, реєстрація |
| Central Europe | Polish/Romanian | zarejestruj, nagroda, konkurs, înregistrează, premiu |
| Western Europe | French/German/Italian | inscrivez-vous, concours, gagnez, registrieren, gewinnspiel, registrati, concorso |
| Japan | Japanese | 登録, キャンペーン, 特典, 紹介コード, 取引大会, カード |
| Korea | Korean | 가입, 이벤트, 보상, 추천 코드, 거래대회 |
| MENA | Arabic/Persian | سجل, مكافأة, مسابقة, كود, ثبت نام, جایزه |
| South Asia | Hindi/Bengali/Urdu | रजिस्टर, इनाम, प्रतियोगिता, নিবন্ধন, পুরস্কার, رجسٹر, انعام |
| Thailand/Philippines | Thai/Filipino | สมัคร, รางวัล, แข่งขัน, mag-register, premyo, paligsahan |

Also search product names, regional official handles, employee handles, `"<exchange> partner"`, `"<exchange> ambassador"`, and `from:<candidate> <other exchange>`.

## Promotion decision table

| Post pattern | Decision | Reason |
|---|---|---|
| Referral/register link plus benefit | Include | Direct acquisition promotion |
| Trading campaign, reward pool, card, Earn, or product recommendation | Include | Direct product promotion |
| AMA/Space featuring the exchange | Include | Brand/event promotion |
| Individual KOL promotes a project's listing specifically on the exchange | Include only when the exchange is central to the call to action | Exchange-linked promotion |
| Exchange appears in a list of many venues | Exclude | Passing venue mention |
| Founder quote, fund investment, or market prediction | Exclude | Does not promote the exchange |
| Shutdown, closure, withdrawal, lawsuit, hack, scam, or criticism | Exclude | News/risk content |
| Recommends a competitor after mentioning the target exchange | Exclude | Promotes the competitor |
| Generic reply such as “great rewards” | Exclude | Insufficient independent evidence |
| Official project, protocol, exchange, media, terminal, or bot account | Exclude | Not a KOL |

## Account classification

- `员工型KOL`: personal profile names the exchange employer, role, or `At<Exchange>` identity and posts as an individual.
- `AMA/Space营销频道`: profile sells or hosts AMAs, Spaces, giveaways, or promotional services.
- `社区/Calls频道`: calls group, club, team, alpha community, or announcement channel run as a creator community.
- `个人KOL`: individual creator, analyst, trader, influencer, educator, investor, or ambassador not captured above.

## Candidate JSON schema

The audit script expects an array of objects:

```json
[
  {
    "name": "Example",
    "handle": "example",
    "followers": 12000,
    "tg": "https://t.me/example",
    "tgFollowers": 3400,
    "accountType": "个人KOL",
    "comments": "2026-03-01｜Exchange｜注册链接/返佣推广",
    "lang": "西班牙语",
    "exchange": "Exchange",
    "postDate": "2026-03-01",
    "postUrl": "https://x.com/example/status/1234567890",
    "isProject": false,
    "isPromotional": true,
    "isCross": false
  }
]
```

Use `brand` as an alias for `exchange` if the upstream process already uses that name.

## Review checklist

- Full post read and semantically promotional.
- Current followers verified and strictly above threshold.
- Author is not official/project/media/bot/partner product.
- Exact canonical post link retained.
- Latest valid post chosen for each handle/exchange.
- Telegram derived only from X bio.
- Cross-exchange evidence verified on both sides.
- No unresolved candidates included.
