#!/usr/bin/env node

import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";

const DEFAULT_PLATFORMS = ["X", "Telegram", "YouTube", "Instagram"];
const KNOWN_EXCHANGES = [
  "Binance", "OKX", "Bybit", "MEXC", "Gate.io", "KuCoin", "Bitget", "HTX",
  "Coinbase", "Kraken", "Crypto.com", "XT.COM",
];

function canonicalPlatform(value) {
  const key = String(value).trim().toLowerCase();
  return {
    x: "X",
    twitter: "X",
    tg: "Telegram",
    telegram: "Telegram",
    youtube: "YouTube",
    yt: "YouTube",
    instagram: "Instagram",
    ig: "Instagram",
  }[key] || String(value).trim();
}

function canonicalExchange(value) {
  const name = String(value).trim();
  return /^xt(?:\.com)?$/i.test(name) ? "XT.COM" : name;
}

function canonicalProvider(value) {
  return /^(?:cmc|coinmarketcap)$/i.test(String(value).trim())
    ? "CMC"
    : String(value).trim();
}

function canonicalRegion(value) {
  const region = String(value).trim();
  const mappings = [
    [/^(?:拉美|拉丁美洲|latam|latin america)$/i, "Latin America"],
    [/^(?:巴西|brazil)$/i, "Brazil"],
    [/^(?:日本|japan)$/i, "Japan"],
    [/^(?:欧洲|europe)$/i, "Europe"],
    [/^mena$/i, "MENA"],
    [/^(?:土耳其|turkey|türkiye)$/i, "Turkey"],
    [/^cis$/i, "CIS"],
  ];
  return mappings.find(([pattern]) => pattern.test(region))?.[1] || region;
}

function assertDate(value, field) {
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error(`${field} must be a valid YYYY-MM-DD date.`);
  const [, year, month, day] = match.map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day) {
    throw new Error(`${field} must be a valid YYYY-MM-DD date.`);
  }
}

function localCalendarDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseText(text) {
  const rank = text.match(/CMC\s*(?:现货|spot)?\s*(\d+)\s*[-–—~至到]\s*(\d+)/i);
  const regionMatch = [
    [/拉美|拉丁美洲/i, "Latin America"],
    [/巴西/i, "Brazil"],
    [/日本/i, "Japan"],
    [/欧洲/i, "Europe"],
    [/\bMENA\b/i, "MENA"],
    [/土耳其/i, "Turkey"],
    [/\bCIS\b/i, "CIS"],
  ].find(([pattern]) => pattern.test(text));
  const region = regionMatch?.[1];
  const target = text.match(/(?:抓|找|要)?\s*(\d+)\s*个/);
  const dateRange = text.match(/推广时间\s*(\d{4}-\d{2}-\d{2})\s*至\s*(今天|\d{4}-\d{2}-\d{2})/);
  const exclusions = [];
  const exclusionClause = text.match(/排除\s*([^，,；;.]+)/i)?.[1] || "";
  for (const exchange of KNOWN_EXCHANGES) {
    const alias = exchange === "XT.COM" ? /\bXT(?:\.COM)?\b/i : new RegExp(exchange.replace(".", "\\."), "i");
    if (alias.test(exclusionClause)) exclusions.push(exchange);
  }

  const priority = [];
  if (/(?:优先\s*)?(?:X\s*和\s*(?:TG|Telegram)|(?:TG|Telegram)\s*和\s*X)(?:\s*优先)?/i.test(text)
    && /优先/i.test(text)) {
    priority.push("X", "Telegram");
  } else {
    if (/X\s*优先/i.test(text)) priority.push("X");
    if (/(?:TG|Telegram)\s*优先/i.test(text)) priority.push("Telegram");
  }

  const targetText = text.replace(/排除\s*[^，,；;.]+/gi, "");
  const namedExchanges = KNOWN_EXCHANGES
    .map((exchange) => ({
      exchange,
      index: targetText.search(new RegExp(`(?:^|[^A-Za-z0-9])${exchange.replaceAll(".", "\\.")}(?=$|[^A-Za-z0-9])`, "i")),
    }))
    .filter(({ index }) => index >= 0)
    .sort((left, right) => left.index - right.index)
    .map(({ exchange }) => exchange);

  return {
    exchangeScope: rank ? {
      type: "ranking",
      provider: "CMC",
      market: "spot",
      startRank: Number(rank[1]),
      endRank: Number(rank[2]),
    } : namedExchanges.length ? { type: "named", exchanges: namedExchanges } : undefined,
    region,
    promotionStart: dateRange?.[1],
    promotionEnd: dateRange?.[2] === "今天" ? undefined : dateRange?.[2],
    targetCreators: target ? Number(target[1]) : undefined,
    platformMix: priority.length ? { policy: "soft", priority } : undefined,
    exclusions,
  };
}

function normalizeScope(input) {
  let scope = input.exchangeScope;
  if (!scope && Array.isArray(input.exchanges)) {
    scope = { type: "named", exchanges: input.exchanges };
  } else if (!scope && input.exchanges && typeof input.exchanges === "object") {
    scope = input.exchanges;
  }
  if (!scope) throw new Error("Exchange scope is required.");

  const inferredType = scope.type || (Array.isArray(scope.exchanges) ? "named" : "ranking");
  if (inferredType === "named") {
    const exchanges = [...new Set((scope.exchanges || []).map(canonicalExchange).filter(Boolean))];
    if (!exchanges.length) throw new Error("Exchange scope is required.");
    return {
      type: "named",
      exchanges,
      ...(scope.provider ? { provider: canonicalProvider(scope.provider) } : {}),
      ...(scope.market ? { market: String(scope.market).toLowerCase() } : {}),
    };
  }
  if (inferredType !== "ranking") throw new Error(`Unsupported exchange scope type: ${inferredType}`);

  const startRank = Number(scope.startRank);
  const endRank = Number(scope.endRank);
  if (!Number.isInteger(startRank) || !Number.isInteger(endRank) || startRank < 1 || endRank < startRank) {
    throw new Error("Ranking exchange scope requires valid startRank and endRank.");
  }
  return {
    type: "ranking",
    provider: canonicalProvider(scope.provider || "CMC"),
    market: String(scope.market || "spot").toLowerCase(),
    startRank,
    endRank,
  };
}

export function parseBrief(source, { today = localCalendarDate() } = {}) {
  assertDate(today, "today");
  let input = source;
  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) throw new Error("Input brief is empty.");
    try {
      input = JSON.parse(trimmed);
    } catch {
      input = parseText(trimmed);
    }
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Brief must be a prompt string or JSON object.");
  }

  const region = input.region ? canonicalRegion(input.region) : "";
  if (!region) throw new Error("Region is required.");
  const promotionStart = input.promotionStart ?? "2025-01-01";
  const promotionEnd = input.promotionEnd ?? today;
  assertDate(promotionStart, "promotionStart");
  assertDate(promotionEnd, "promotionEnd");
  if (promotionStart > promotionEnd) throw new Error("promotionStart must not be after promotionEnd.");

  const rawPlatforms = input.platforms ?? DEFAULT_PLATFORMS;
  if (!Array.isArray(rawPlatforms)) throw new Error("platforms must be an array.");
  const platforms = [...new Set(rawPlatforms.map(canonicalPlatform).filter(Boolean))];
  const rawMix = input.platformMix ?? { policy: "soft", priority: [] };
  if (!rawMix || typeof rawMix !== "object" || Array.isArray(rawMix)) {
    throw new Error("platformMix must be an object.");
  }
  const followersThreshold = Number(input.followersThreshold ?? 500);
  const cryptoActiveDays = Number(input.cryptoActiveDays ?? 180);
  const targetCreators = input.targetCreators == null ? null : Number(input.targetCreators);
  if (!Number.isInteger(followersThreshold) || followersThreshold <= 0) {
    throw new Error("followersThreshold must be a positive integer.");
  }
  if (!Number.isInteger(cryptoActiveDays) || cryptoActiveDays <= 0) {
    throw new Error("cryptoActiveDays must be a positive integer.");
  }
  if (targetCreators !== null && (!Number.isInteger(targetCreators) || targetCreators <= 0)) {
    throw new Error("targetCreators must be null or a positive integer.");
  }
  const strictGreaterThan = input.strictGreaterThan ?? true;
  if (typeof strictGreaterThan !== "boolean") throw new Error("strictGreaterThan must be boolean.");
  const hardQuota = rawMix.hardQuota ?? false;
  if (typeof hardQuota !== "boolean") throw new Error("platformMix.hardQuota must be boolean.");
  if (input.languages !== undefined && !Array.isArray(input.languages)) {
    throw new Error("languages must be an array.");
  }

  return {
    exchangeScope: normalizeScope(input),
    region,
    promotionStart,
    promotionEnd,
    platforms,
    followersThreshold,
    strictGreaterThan,
    cryptoActiveDays,
    quotaPolicy: input.quotaPolicy ?? "tiered",
    outputMode: input.outputMode ?? "business",
    targetCreators,
    platformMix: {
      policy: rawMix.policy ?? "soft",
      hardQuota,
      priority: [...new Set((rawMix.priority ?? []).map(canonicalPlatform))],
    },
    exclusions: [...new Set((input.exclusions ?? []).map(canonicalExchange).filter(Boolean))],
    languages: [...new Set((input.languages ?? []).map((language) => String(language).trim()).filter(Boolean))],
    baselineWorkbook: input.baselineWorkbook ?? null,
  };
}

function help() {
  return `Usage: node scripts/parse_brief.mjs [brief.txt|brief.json] [--text '<prompt>'] [--today YYYY-MM-DD]

Reads a Chinese short prompt or JSON object from a file, or from stdin when no file is given.
--text supplies a prompt directly. Writes normalized JSON; --today makes dates deterministic.`;
}

async function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(help());
    return;
  }
  let today;
  let textInput;
  const positionals = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--today") {
      today = argv[index + 1];
      if (!today) throw new Error("--today requires YYYY-MM-DD.");
      index += 1;
    } else if (value === "--text") {
      textInput = argv[index + 1];
      if (!textInput) throw new Error("--text requires a prompt.");
      index += 1;
    } else if (value.startsWith("-")) {
      throw new Error(`Unknown option: ${value}`);
    } else {
      positionals.push(value);
    }
  }
  if (positionals.length > 1) throw new Error(help());
  if (textInput && positionals.length) throw new Error("Use either --text or an input file, not both.");
  const source = textInput ?? (positionals[0]
    ? await fs.readFile(positionals[0], "utf8")
    : await new Promise((resolve, reject) => {
      let data = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { data += chunk; });
      process.stdin.on("end", () => resolve(data));
      process.stdin.on("error", reject);
    }));
  console.log(JSON.stringify(parseBrief(source, { today }), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  });
}
