#!/usr/bin/env node

import fs from "node:fs/promises";

function usage() {
  console.error("Usage: node scripts/audit_candidates.mjs <candidates.json> [--threshold 500]");
  process.exit(2);
}

const args = process.argv.slice(2);
if (!args.length) usage();
const inputPath = args[0];
const thresholdIndex = args.indexOf("--threshold");
const threshold = thresholdIndex >= 0 ? Number(args[thresholdIndex + 1]) : 500;
if (!Number.isFinite(threshold)) usage();

const rows = JSON.parse(await fs.readFile(inputPath, "utf8"));
if (!Array.isArray(rows)) throw new Error("Input must be a JSON array.");

const required = [
  "name", "handle", "followers", "accountType", "comments",
  "lang", "postDate", "postUrl",
];
const allowedTypes = new Set([
  "个人KOL", "员工型KOL", "AMA/Space营销频道", "社区/Calls频道",
]);
const errors = [];
const warnings = [];
const seen = new Map();
const handleBrands = new Map();

for (const [index, row] of rows.entries()) {
  const line = index + 1;
  const exchange = row.exchange || row.brand || "";
  for (const field of required) {
    if (row[field] === undefined || row[field] === null || row[field] === "") {
      errors.push(`row ${line}: missing ${field}`);
    }
  }
  if (!exchange) errors.push(`row ${line}: missing exchange/brand`);
  if (!Number.isFinite(Number(row.followers)) || Number(row.followers) <= threshold) {
    errors.push(`row ${line}: followers ${row.followers} is not > ${threshold}`);
  }
  if (!allowedTypes.has(row.accountType)) {
    errors.push(`row ${line}: invalid accountType ${row.accountType}`);
  }
  if (!/^[A-Za-z0-9_]{1,15}$/.test(row.handle || "")) {
    errors.push(`row ${line}: invalid X handle ${row.handle}`);
  }
  if (!new RegExp(`^https://x\\.com/${row.handle}/status/\\d+$`, "i").test(row.postUrl || "")) {
    errors.push(`row ${line}: invalid or mismatched postUrl ${row.postUrl}`);
  }
  if (row.tg && !/^https:\/\/t\.me\/[A-Za-z0-9_]+\/?$/i.test(row.tg)) {
    errors.push(`row ${line}: invalid TG URL ${row.tg}`);
  }
  if (row.isProject === true) errors.push(`row ${line}: project/official account marked for inclusion`);
  if (row.isPromotional === false) errors.push(`row ${line}: non-promotional evidence`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.postDate || "")) {
    errors.push(`row ${line}: invalid postDate ${row.postDate}`);
  }

  const handle = String(row.handle || "").toLowerCase();
  const key = `${exchange}|${handle}`;
  if (seen.has(key)) errors.push(`row ${line}: duplicate ${key}; first seen at row ${seen.get(key)}`);
  else seen.set(key, line);
  const brands = handleBrands.get(handle) || new Set();
  if (exchange) brands.add(exchange);
  handleBrands.set(handle, brands);
}

const crossHandles = [...handleBrands.entries()]
  .filter(([, exchanges]) => exchanges.size > 1)
  .map(([handle]) => handle)
  .sort();
for (const [index, row] of rows.entries()) {
  const shouldBeCross = crossHandles.includes(String(row.handle || "").toLowerCase());
  if (Boolean(row.isCross) !== shouldBeCross) {
    warnings.push(`row ${index + 1}: isCross=${Boolean(row.isCross)} but expected ${shouldBeCross}`);
  }
}

const byExchange = Object.fromEntries(
  [...new Set(rows.map((row) => row.exchange || row.brand || "UNKNOWN"))]
    .sort()
    .map((exchange) => [
      exchange,
      rows.filter((row) => (row.exchange || row.brand || "UNKNOWN") === exchange).length,
    ]),
);
const byLanguage = Object.fromEntries(
  [...new Set(rows.map((row) => row.lang || "UNKNOWN"))]
    .sort()
    .map((lang) => [lang, rows.filter((row) => (row.lang || "UNKNOWN") === lang).length]),
);

const report = {
  ok: errors.length === 0,
  threshold,
  rows: rows.length,
  byExchange,
  byLanguage,
  crossHandles,
  tgLinks: rows.filter((row) => row.tg).length,
  errors,
  warnings,
};
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
