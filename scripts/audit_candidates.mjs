#!/usr/bin/env node

import fs from "node:fs/promises";

function usage() {
  console.error("Usage: node scripts/audit_candidates.mjs <candidates.json> [--threshold 500] [--start YYYY-MM-DD] [--end YYYY-MM-DD]");
  process.exit(2);
}

const args = process.argv.slice(2);
if (!args.length) usage();
const inputPath = args[0];
const thresholdIndex = args.indexOf("--threshold");
const threshold = thresholdIndex >= 0 ? Number(args[thresholdIndex + 1]) : 500;
const startIndex = args.indexOf("--start");
const endIndex = args.indexOf("--end");
const start = startIndex >= 0 ? args[startIndex + 1] : "";
const end = endIndex >= 0 ? args[endIndex + 1] : "";
if (
  !Number.isFinite(threshold)
  || (start && !/^\d{4}-\d{2}-\d{2}$/.test(start))
  || (end && !/^\d{4}-\d{2}-\d{2}$/.test(end))
  || (start && end && start > end)
) usage();

const rows = JSON.parse(await fs.readFile(inputPath, "utf8"));
if (!Array.isArray(rows)) throw new Error("Input must be a JSON array.");

const required = [
  "name", "followers", "accountType", "comments", "lang", "postDate", "postUrl",
];
const allowedTypes = new Set([
  "个人KOL", "员工型KOL", "AMA/Space营销频道", "社区/Calls频道",
]);
const allowedPlatforms = new Set(["X", "Telegram", "YouTube", "Instagram"]);
const errors = [];
const warnings = [];
const seen = new Map();
const identityBrands = new Map();

function normalized(row) {
  const platform = row.platform || (row.handle ? "X" : "");
  const profileUrl = row.profileUrl
    || (platform === "X" && row.handle ? `https://x.com/${row.handle}` : "");
  const exchange = row.exchange || row.brand || "";
  const identity = row.creatorKey
    ? `creator|${String(row.creatorKey).toLowerCase()}`
    : `${platform}|${profileUrl.toLowerCase().replace(/\/+$/, "")}`;
  return { platform, profileUrl, exchange, identity };
}

function validProfile(platform, url) {
  if (!/^https:\/\//i.test(url)) return false;
  if (platform === "X") return /^https:\/\/(?:www\.)?x\.com\/[A-Za-z0-9_]{1,15}\/?$/i.test(url);
  if (platform === "Telegram") return /^https:\/\/t\.me\/(?:\+|joinchat\/)?[A-Za-z0-9_-]+\/?$/i.test(url);
  if (platform === "YouTube") {
    return /^https:\/\/(?:www\.)?youtube\.com\/(?:channel\/UC[A-Za-z0-9_-]+|@[A-Za-z0-9_.-]+|c\/[A-Za-z0-9_.-]+|user\/[A-Za-z0-9_.-]+)\/?$/i.test(url);
  }
  if (platform === "Instagram") return /^https:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9_.]+\/?$/i.test(url);
  return false;
}

function validEvidence(platform, url, row) {
  if (!/^https:\/\//i.test(url)) return false;
  if (platform === "X") {
    const handle = row.handle
      || row.profileUrl?.match(/^https:\/\/(?:www\.)?x\.com\/([A-Za-z0-9_]+)/i)?.[1]
      || "";
    return new RegExp(`^https://(?:www\\.)?x\\.com/${handle}/status/\\d+/?$`, "i").test(url);
  }
  if (platform === "Telegram") return /^https:\/\/t\.me\/[A-Za-z0-9_]+\/\d+\/?$/i.test(url);
  if (platform === "YouTube") {
    return /^https:\/\/(?:(?:www\.)?youtube\.com\/(?:watch\?v=|shorts\/|live\/)|youtu\.be\/)[A-Za-z0-9_-]+/i.test(url);
  }
  if (platform === "Instagram") return /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[A-Za-z0-9_-]+\/?/i.test(url);
  return false;
}

for (const [index, row] of rows.entries()) {
  const line = index + 1;
  const { platform, profileUrl, exchange, identity } = normalized(row);

  for (const field of required) {
    if (row[field] === undefined || row[field] === null || row[field] === "") {
      errors.push(`row ${line}: missing ${field}`);
    }
  }
  if (!exchange) errors.push(`row ${line}: missing exchange/brand`);
  if (!allowedPlatforms.has(platform)) errors.push(`row ${line}: invalid platform ${platform}`);
  if (!profileUrl) errors.push(`row ${line}: missing profileUrl/legacy X handle`);
  else if (!validProfile(platform, profileUrl)) {
    errors.push(`row ${line}: invalid ${platform} profileUrl ${profileUrl}`);
  }
  if (!validEvidence(platform, row.postUrl || "", { ...row, profileUrl })) {
    errors.push(`row ${line}: invalid or mismatched ${platform} postUrl ${row.postUrl}`);
  }
  if (!Number.isFinite(Number(row.followers)) || Number(row.followers) <= threshold) {
    errors.push(`row ${line}: followers ${row.followers} is not > ${threshold}`);
  }
  if (!allowedTypes.has(row.accountType)) {
    errors.push(`row ${line}: invalid accountType ${row.accountType}`);
  }
  if (row.tg && !/^https:\/\/t\.me\/(?:\+|joinchat\/)?[A-Za-z0-9_-]+\/?$/i.test(row.tg)) {
    errors.push(`row ${line}: invalid TG URL ${row.tg}`);
  }
  if (row.isProject === true) errors.push(`row ${line}: project/official account marked for inclusion`);
  if (row.isPromotional === false) errors.push(`row ${line}: non-promotional evidence`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.postDate || "")) {
    errors.push(`row ${line}: invalid postDate ${row.postDate}`);
  } else {
    if (start && row.postDate < start) errors.push(`row ${line}: postDate ${row.postDate} is before ${start}`);
    if (end && row.postDate > end) errors.push(`row ${line}: postDate ${row.postDate} is after ${end}`);
  }

  const key = `${exchange}|${platform}|${profileUrl.toLowerCase().replace(/\/+$/, "")}`;
  if (seen.has(key)) errors.push(`row ${line}: duplicate ${key}; first seen at row ${seen.get(key)}`);
  else seen.set(key, line);

  const brands = identityBrands.get(identity) || new Set();
  if (exchange) brands.add(exchange);
  identityBrands.set(identity, brands);
}

const crossIdentities = [...identityBrands.entries()]
  .filter(([, exchanges]) => exchanges.size > 1)
  .map(([identity]) => identity)
  .sort();
for (const [index, row] of rows.entries()) {
  const shouldBeCross = crossIdentities.includes(normalized(row).identity);
  if (Boolean(row.isCross) !== shouldBeCross) {
    errors.push(`row ${index + 1}: isCross=${Boolean(row.isCross)} but expected ${shouldBeCross}`);
  }
}

function counts(field) {
  const values = rows.map((row) => field(row) || "UNKNOWN");
  return Object.fromEntries(
    [...new Set(values)].sort().map((value) => [
      value, values.filter((candidate) => candidate === value).length,
    ]),
  );
}

const report = {
  ok: errors.length === 0,
  threshold,
  start: start || null,
  end: end || null,
  rows: rows.length,
  byExchange: counts((row) => row.exchange || row.brand),
  byPlatform: counts((row) => normalized(row).platform),
  byLanguage: counts((row) => row.lang),
  crossIdentities,
  tgLinks: rows.filter((row) => row.tg).length,
  errors,
  warnings,
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
