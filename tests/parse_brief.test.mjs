import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { parseBrief } from "../scripts/parse_brief.mjs";

const today = "2026-08-10";

test("parses a Chinese ranked-exchange brief and fills non-blocking defaults", () => {
  const brief = parseBrief(
    "用CEX KOL skill抓200个拉美CMC5–20所KOL，排除XT，X和TG优先。",
    { today },
  );

  assert.deepEqual(brief, {
    exchangeScope: {
      type: "ranking",
      provider: "CMC",
      market: "spot",
      startRank: 5,
      endRank: 20,
    },
    region: "Latin America",
    promotionStart: "2025-01-01",
    promotionEnd: today,
    platforms: ["X", "Telegram", "YouTube", "Instagram"],
    followersThreshold: 500,
    strictGreaterThan: true,
    cryptoActiveDays: 180,
    quotaPolicy: "tiered",
    outputMode: "business",
    targetCreators: 200,
    platformMix: { policy: "soft", hardQuota: false, priority: ["X", "Telegram"] },
    exclusions: ["XT.COM"],
    languages: [],
    baselineWorkbook: null,
  });
});

test("parses the exact documented one-line prompt", () => {
  const brief = parseBrief(
    "使用 $cex-kol-research-skill，调研拉美地区不限量的CMC现货5–20名交易所CEX KOL，推广时间2025-01-01至今天；排除XT.COM，优先X和Telegram，按默认规则分级补足并直接输出Excel。",
    { today },
  );

  assert.deepEqual(brief.exchangeScope, {
    type: "ranking",
    provider: "CMC",
    market: "spot",
    startRank: 5,
    endRank: 20,
  });
  assert.equal(brief.region, "Latin America");
  assert.equal(brief.targetCreators, null);
  assert.equal(brief.promotionStart, "2025-01-01");
  assert.equal(brief.promotionEnd, today);
  assert.deepEqual(brief.exclusions, ["XT.COM"]);
  assert.deepEqual(brief.platformMix.priority, ["X", "Telegram"]);
});

test("recognizes common Chinese regions and named exchanges in one-line prompts", () => {
  const regions = [
    ["拉美", "Latin America"],
    ["巴西", "Brazil"],
    ["日本", "Japan"],
    ["欧洲", "Europe"],
    ["MENA", "MENA"],
    ["土耳其", "Turkey"],
    ["CIS", "CIS"],
  ];
  for (const [label, expected] of regions) {
    const brief = parseBrief(`调研${label}地区的Binance、OKX CEX KOL`, { today });
    assert.equal(brief.region, expected);
    assert.deepEqual(brief.exchangeScope, {
      type: "named",
      exchanges: ["Binance", "OKX"],
    });
  }
});

test("explicit JSON overrides defaults and normalizes aliases", () => {
  const brief = parseBrief({
    exchanges: ["Binance", "OKX"],
    region: "Japan",
    promotionStart: "2024-03-01",
    promotionEnd: "2024-12-31",
    platforms: ["TG", "YouTube"],
    followersThreshold: 1000,
    strictGreaterThan: false,
    cryptoActiveDays: 90,
    quotaPolicy: "equal",
    outputMode: "raw",
    targetCreators: 12,
    platformMix: { policy: "hard", priority: ["TG"] },
    exclusions: ["xt", "Gate.io"],
    languages: ["Japanese", "English"],
    baselineWorkbook: "/tmp/baseline.xlsx",
  }, { today });

  assert.deepEqual(brief.exchangeScope, {
    type: "named",
    exchanges: ["Binance", "OKX"],
  });
  assert.equal(brief.region, "Japan");
  assert.equal(brief.promotionStart, "2024-03-01");
  assert.equal(brief.promotionEnd, "2024-12-31");
  assert.deepEqual(brief.platforms, ["Telegram", "YouTube"]);
  assert.equal(brief.followersThreshold, 1000);
  assert.equal(brief.strictGreaterThan, false);
  assert.equal(brief.cryptoActiveDays, 90);
  assert.equal(brief.quotaPolicy, "equal");
  assert.equal(brief.outputMode, "raw");
  assert.equal(brief.targetCreators, 12);
  assert.deepEqual(brief.platformMix, { policy: "hard", hardQuota: false, priority: ["Telegram"] });
  assert.deepEqual(brief.exclusions, ["XT.COM", "Gate.io"]);
  assert.deepEqual(brief.languages, ["Japanese", "English"]);
  assert.equal(brief.baselineWorkbook, "/tmp/baseline.xlsx");
});

test("omitted creator target is unlimited and platform mix remains policy-compatible", () => {
  const brief = parseBrief({
    exchanges: ["OKX"],
    region: "Japan",
    platformMix: { policy: "soft", priority: ["X"] },
  }, { today });

  assert.equal(brief.targetCreators, null);
  assert.deepEqual(brief.platformMix, {
    policy: "soft",
    hardQuota: false,
    priority: ["X"],
  });
  assert.deepEqual(brief.languages, []);
  assert.equal(brief.baselineWorkbook, null);
});

test("explicit hardQuota is preserved independently of legacy policy", () => {
  const brief = parseBrief({
    exchanges: ["OKX"],
    region: "Japan",
    platformMix: { policy: "soft", hardQuota: true, priority: [] },
  }, { today });
  assert.equal(brief.platformMix.policy, "soft");
  assert.equal(brief.platformMix.hardQuota, true);
});

test("deduplicates normalized platforms and explicit languages", () => {
  const brief = parseBrief({
    exchanges: ["OKX"],
    region: "Japan",
    platforms: ["X", "twitter", "TG", "Telegram", "YouTube"],
    languages: ["Japanese", " Japanese ", "English", "English"],
  }, { today });
  assert.deepEqual(brief.platforms, ["X", "Telegram", "YouTube"]);
  assert.deepEqual(brief.languages, ["Japanese", "English"]);
});

test("rejects impossible dates and invalid scalar types", () => {
  const base = { exchanges: ["OKX"], region: "Japan" };
  assert.throws(() => parseBrief({ ...base, promotionStart: "2025-02-30" }, { today }), /promotionStart/i);
  for (const [field, value] of [
    ["followersThreshold", 0],
    ["followersThreshold", 1.5],
    ["cryptoActiveDays", -2],
    ["cryptoActiveDays", 3.2],
    ["targetCreators", 0],
    ["targetCreators", -1],
    ["targetCreators", 2.5],
  ]) {
    assert.throws(() => parseBrief({ ...base, [field]: value }, { today }), new RegExp(field, "i"));
  }
  assert.throws(() => parseBrief({ ...base, strictGreaterThan: "true" }, { today }), /strictGreaterThan/i);
  assert.throws(() => parseBrief({
    ...base,
    platformMix: { priority: [], hardQuota: "false" },
  }, { today }), /hardQuota/i);
});

test("default end date uses the local calendar rather than the UTC date", () => {
  const NativeDate = globalThis.Date;
  globalThis.Date = class extends NativeDate {
    constructor(...args) {
      super(...(args.length ? args : ["2026-01-01T23:30:00.000Z"]));
    }
  };
  try {
    const brief = parseBrief({ exchanges: ["OKX"], region: "Japan" });
    assert.equal(brief.promotionEnd, "2026-01-02");
  } finally {
    globalThis.Date = NativeDate;
  }
});

test("accepts an explicit ranking exchangeScope", () => {
  const brief = parseBrief({
    exchangeScope: {
      type: "ranking",
      provider: "CoinMarketCap",
      market: "spot",
      startRank: 2,
      endRank: 7,
    },
    region: "Europe",
  }, { today });

  assert.deepEqual(brief.exchangeScope, {
    type: "ranking",
    provider: "CMC",
    market: "spot",
    startRank: 2,
    endRank: 7,
  });
});

test("blocks when exchange scope is missing", () => {
  assert.throws(
    () => parseBrief({ region: "Latin America" }, { today }),
    /exchange scope is required/i,
  );
});

test("blocks when region is missing", () => {
  assert.throws(
    () => parseBrief({ exchanges: ["OKX"] }, { today }),
    /region is required/i,
  );
});

test("CLI reads JSON from stdin and honors deterministic --today", () => {
  const stdout = execFileSync(
    process.execPath,
    ["scripts/parse_brief.mjs", "--today", today],
    {
      cwd: new URL("..", import.meta.url),
      input: JSON.stringify({ exchanges: ["OKX"], region: "Japan" }),
      encoding: "utf8",
    },
  );
  const brief = JSON.parse(stdout);
  assert.equal(brief.promotionEnd, today);
  assert.deepEqual(brief.exchangeScope.exchanges, ["OKX"]);
});

test("CLI accepts a prompt through --text", () => {
  const stdout = execFileSync(
    process.execPath,
    [
      "scripts/parse_brief.mjs",
      "--text",
      "用CEX KOL skill抓200个拉美CMC5–20所KOL，排除XT，X和TG优先。",
      "--today",
      today,
    ],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  );
  const brief = JSON.parse(stdout);
  assert.equal(brief.targetCreators, 200);
  assert.equal(brief.promotionEnd, today);
});

test("CLI accepts a positional JSON file with and without --today", () => {
  const directory = mkdtempSync(join(tmpdir(), "parse-brief-"));
  const inputPath = join(directory, "brief.json");
  writeFileSync(inputPath, JSON.stringify({ exchanges: ["OKX"], region: "Japan" }));

  const withoutOptions = JSON.parse(execFileSync(
    process.execPath,
    ["scripts/parse_brief.mjs", inputPath],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  ));
  const withToday = JSON.parse(execFileSync(
    process.execPath,
    ["scripts/parse_brief.mjs", inputPath, "--today", today],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  ));

  assert.deepEqual(withoutOptions.exchangeScope.exchanges, ["OKX"]);
  assert.equal(withToday.promotionEnd, today);
});

test("CLI rejects combining --text with a positional file", () => {
  const directory = mkdtempSync(join(tmpdir(), "parse-brief-"));
  const inputPath = join(directory, "brief.json");
  writeFileSync(inputPath, JSON.stringify({ exchanges: ["OKX"], region: "Japan" }));
  const result = spawnSync(
    process.execPath,
    [
      "scripts/parse_brief.mjs",
      inputPath,
      "--text",
      "用CEX KOL skill抓200个拉美CMC5–20所KOL。",
    ],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /either --text or an input file/i);
});

test("CLI reports unknown flags clearly", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/parse_brief.mjs", "--wat"],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unknown option: --wat/i);
});

test("CLI exposes help", () => {
  const stdout = execFileSync(
    process.execPath,
    ["scripts/parse_brief.mjs", "--help"],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  );
  assert.match(stdout, /Usage:/);
  assert.match(stdout, /--today/);
  assert.match(stdout, /--text/);
});
