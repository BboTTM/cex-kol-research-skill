#!/usr/bin/env node

import fs from "node:fs/promises";

const DEFAULT_PLATFORMS = ["X", "Telegram", "YouTube", "Instagram"];
const DEFAULT_TYPES = [
  "个人KOL", "员工型KOL", "AMA/Space营销频道", "社区/Calls频道",
  "personal", "employee", "ama", "community",
];
const DEFAULT_GRADES = ["A", "B", "C", "A级", "B级", "C级"];
const DEFAULT_STATUSES = ["approved", "formal", "正式"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function printHelp(stream = process.stdout) {
  stream.write(`Usage: node scripts/audit_candidates.mjs <candidates.json> [options]

Audit either a legacy JSON row array or an object containing:
  { brief, creators (or master), relations, historical }

Options:
  --threshold N       Strict follower/subscriber threshold (overrides brief)
  --start YYYY-MM-DD  Promotion start date (overrides brief)
  --end YYYY-MM-DD    Promotion end date (overrides brief)
  --as-of YYYY-MM-DD  Date used for crypto activity recency (default: today)
  --crypto-active-days N
                      Maximum age of crypto activity (overrides brief)
  --help              Show this help
`);
}

function failUsage(message) {
  if (message) process.stderr.write(`${message}\n`);
  printHelp(process.stderr);
  process.exit(2);
}

function readOptions(argv) {
  if (argv.includes("--help")) {
    printHelp();
    process.exit(0);
  }
  if (!argv.length || argv[0].startsWith("--")) failUsage("An input JSON file is required.");
  const options = { inputPath: argv[0] };
  const known = new Map([
    ["--threshold", "threshold"],
    ["--start", "start"],
    ["--end", "end"],
    ["--as-of", "asOf"],
    ["--crypto-active-days", "cryptoActiveDays"],
  ]);
  for (let index = 1; index < argv.length; index += 2) {
    const key = known.get(argv[index]);
    const value = argv[index + 1];
    if (!key || value === undefined) failUsage(`Invalid option: ${argv[index]}`);
    options[key] = value;
  }
  for (const key of ["threshold", "cryptoActiveDays"]) {
    if (options[key] !== undefined) {
      options[key] = Number(options[key]);
      const invalid = !Number.isFinite(options[key]) || options[key] < 0
        || (key === "cryptoActiveDays" && (!Number.isInteger(options[key]) || options[key] <= 0));
      if (invalid) failUsage(`Invalid ${key}.`);
    }
  }
  for (const key of ["start", "end", "asOf"]) {
    if (options[key] !== undefined && !validDate(options[key])) failUsage(`Invalid ${key} date.`);
  }
  if (options.start && options.end && options.start > options.end) failUsage("Start must not be after end.");
  return options;
}

function validDate(value) {
  if (!DATE_RE.test(value || "")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function canonicalUrl(value) {
  try {
    const url = new URL(value);
    url.hostname = url.hostname.toLowerCase();
    url.pathname = url.pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "") || "/";
    url.hash = "";
    return url.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return String(value || "").trim().toLowerCase().replace(/\/+$/, "");
  }
}

function cleanHandle(value) {
  return String(value || "").trim().replace(/^@/, "").toLowerCase();
}

function parseProfile(platform, value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (url.search || url.hash) return null;
  if (platform === "X" && host === "x.com" && parts.length === 1 && /^[\w]{1,15}$/.test(parts[0])) {
    return { handle: cleanHandle(parts[0]) };
  }
  if (platform === "Telegram" && host === "t.me" && parts.length === 1 && /^[A-Za-z0-9_]{4,}$/.test(parts[0])) {
    return { handle: cleanHandle(parts[0]) };
  }
  if (platform === "YouTube" && host === "youtube.com" && (
    (parts.length === 2 && ["channel", "c", "user"].includes(parts[0].toLowerCase()) && /^[\w.-]+$/.test(parts[1]))
    || (parts.length === 1 && /^@[\w.-]+$/.test(parts[0]))
  )) {
    return parts[0].toLowerCase() === "channel"
      ? { channelId: parts[1] }
      : { handle: cleanHandle(parts.at(-1)) };
  }
  if (platform === "Instagram" && host === "instagram.com" && parts.length === 1 && /^[\w.]+$/.test(parts[0])) {
    return { handle: cleanHandle(parts[0]) };
  }
  return null;
}

function parseEvidence(platform, value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  if (platform === "X" && host === "x.com" && parts.length === 3
      && !url.search && parts[1].toLowerCase() === "status" && /^\d+$/.test(parts[2])) {
    return { handle: cleanHandle(parts[0]), contentId: parts[2] };
  }
  if (platform === "Telegram" && host === "t.me" && !url.search) {
    const offset = parts[0]?.toLowerCase() === "s" ? 1 : 0;
    if (parts.length === offset + 2 && /^[A-Za-z0-9_]{4,}$/.test(parts[offset]) && /^\d+$/.test(parts[offset + 1])) {
      return { handle: cleanHandle(parts[offset]), contentId: parts[offset + 1] };
    }
  }
  if (platform === "YouTube") {
    if (host === "youtu.be" && !url.search && parts.length === 1 && /^[\w-]+$/.test(parts[0])) return { contentId: parts[0] };
    if (host === "youtube.com") {
      if (parts.length === 1 && ["shorts", "live"].includes(parts[0]?.toLowerCase())) return null;
      if (!url.search && parts.length === 2 && ["shorts", "live"].includes(parts[0].toLowerCase()) && /^[\w-]+$/.test(parts[1])) return { contentId: parts[1] };
      const queryKeys = [...url.searchParams.keys()];
      if (url.pathname === "/watch" && queryKeys.length === 1 && queryKeys[0] === "v" && /^[\w-]+$/.test(url.searchParams.get("v") || "")) return { contentId: url.searchParams.get("v") };
    }
  }
  if (platform === "Instagram" && host === "instagram.com" && !url.search) {
    if (parts.length === 2 && ["p", "reel", "tv"].includes(parts[0].toLowerCase()) && /^[\w-]+$/.test(parts[1])) {
      return { contentId: parts[1], needsSeparateAuthor: true };
    }
    if (parts.length === 3 && ["p", "reel", "tv"].includes(parts[1].toLowerCase()) && /^[\w.]+$/.test(parts[0]) && /^[\w-]+$/.test(parts[2])) {
      return { handle: cleanHandle(parts[0]), contentId: parts[2], needsSeparateAuthor: true };
    }
  }
  return null;
}

function push(list, severity, message, context = {}) {
  list.push({ severity, message, ...context });
}

function asSet(value, fallback) {
  return new Set(Array.isArray(value) ? value.map(String) : fallback);
}

function gradeLetter(value) {
  const match = String(value || "").toUpperCase().match(/^[ABC]/);
  return match?.[0] || "";
}

function hasLanguageMarketEvidence(value) {
  return /(?:\blat(?:in)? america\b|\blatam\b|am[ée]rica latina|\b(?:spanish|portuguese)[ -](?:speaking|language|market)\b|\b(?:spanish|portuguese) market\b|西语市场|葡语市场|地区未明确|语言市场)/i.test(value);
}

function mapCount(items, field) {
  const values = items.map(field).filter((value) => value !== undefined && value !== null && value !== "").map(String);
  const result = {};
  for (const value of [...new Set(values)].sort()) result[value] = values.filter((candidate) => candidate === value).length;
  return result;
}

function legacyEnvelope(rows) {
  const creators = rows.map((row, index) => {
    const platform = row.platform || (row.handle ? "X" : "");
    const profileUrl = row.profileUrl || (platform === "X" && row.handle ? `https://x.com/${String(row.handle).replace(/^@/, "")}` : "");
    return {
      ...row,
      creatorKey: row.creatorKey || `legacy:${index + 1}`,
      platform,
      profileUrl,
      cryptoLastActiveDate: row.cryptoLastActiveDate || row.latestCryptoDate || row.postDate,
      grade: row.grade || "B",
      status: row.status || "approved",
    };
  });
  const relations = rows.map((row, index) => ({
    ...row,
    creatorKey: creators[index].creatorKey,
    exchange: row.exchange || row.brand,
    platform: creators[index].platform,
    profileUrl: creators[index].profileUrl,
  }));
  return { brief: {}, creators, relations, historical: [] };
}

export function auditCandidates(input, cli = {}) {
  const envelope = Array.isArray(input) ? legacyEnvelope(input) : input;
  if (!envelope || typeof envelope !== "object") throw new TypeError("Input must be a JSON array or object.");
  const brief = envelope.brief && typeof envelope.brief === "object" ? envelope.brief : {};
  const creators = envelope.creators ?? envelope.master;
  const relations = envelope.relations ?? [];
  if (!Array.isArray(creators)) throw new TypeError("creators/master must be an array.");
  if (!Array.isArray(relations)) throw new TypeError("relations must be an array.");

  const threshold = cli.threshold !== undefined
    ? cli.threshold
    : Object.hasOwn(brief, "threshold")
      ? brief.threshold
      : Object.hasOwn(brief, "followersThreshold") ? brief.followersThreshold : 500;
  const thresholdValid = typeof threshold === "number" && Number.isFinite(threshold) && threshold >= 0;
  const start = cli.start ?? brief.start ?? brief.promotionStart ?? "";
  const end = cli.end ?? brief.end ?? brief.promotionEnd ?? "";
  const asOf = cli.asOf ?? brief.asOf ?? new Date().toISOString().slice(0, 10);
  const cryptoActiveDays = cli.cryptoActiveDays ?? brief.cryptoActiveDays ?? null;
  const cryptoActiveDaysValid = cryptoActiveDays === null
    || (Number.isFinite(Number(cryptoActiveDays)) && Number.isInteger(Number(cryptoActiveDays)) && Number(cryptoActiveDays) > 0);
  const targetValue = Object.hasOwn(brief, "targetCreators") ? brief.targetCreators : null;
  const targetCreatorsValid = targetValue === null
    || (typeof targetValue === "number" && Number.isFinite(targetValue) && Number.isInteger(targetValue) && targetValue > 0);
  const targetCreators = targetCreatorsValid && targetValue !== null ? targetValue : null;
  const allowedPlatforms = asSet(brief.platforms, DEFAULT_PLATFORMS);
  const allowedTypes = asSet(brief.accountTypes ?? brief.allowedAccountTypes, DEFAULT_TYPES);
  const allowedGrades = asSet(brief.grades ?? brief.allowedGrades, DEFAULT_GRADES);
  const allowedStatuses = asSet(brief.statuses ?? brief.allowedStatuses, DEFAULT_STATUSES);
  const exchangeValues = brief.exchanges ?? brief.exchangeScope?.exchanges;
  const allowedExchanges = Array.isArray(exchangeValues) ? new Set(exchangeValues.map(String)) : null;
  const errors = [];
  const warnings = [];

  if (!thresholdValid) push(errors, "error", "threshold must be a finite nonnegative number");
  if (!targetCreatorsValid) push(errors, "error", "targetCreators must be null or a positive integer");
  if (start && !validDate(start)) push(errors, "error", `invalid start date ${start}`);
  if (end && !validDate(end)) push(errors, "error", `invalid end date ${end}`);
  if (!validDate(asOf)) push(errors, "error", `invalid as-of date ${asOf}`);
  if (start && end && start > end) push(errors, "error", "start date is after end date");
  if (!cryptoActiveDaysValid) push(errors, "error", "cryptoActiveDays must be a positive finite integer");

  let historicalCreators = [];
  let historicalRelations = [];
  let historicalKeys = new Set();
  if (Array.isArray(envelope.historical)) {
    historicalKeys = new Set(envelope.historical.map((item) => typeof item === "string" ? item : item.creatorKey).filter(Boolean));
    historicalCreators = creators.filter((item) => historicalKeys.has(item.creatorKey));
  } else if (envelope.historical && typeof envelope.historical === "object") {
    historicalCreators = Array.isArray(envelope.historical.creators) ? envelope.historical.creators : [];
    historicalRelations = Array.isArray(envelope.historical.relations) ? envelope.historical.relations : [];
    historicalKeys = new Set(historicalCreators.map((item) => item.creatorKey).filter(Boolean));
  }
  const formalCreators = creators.filter((item) => !historicalKeys.has(item.creatorKey));
  const keyedHistoricalRelations = relations.filter((relation) => historicalKeys.has(relation.creatorKey));
  const formalRelations = relations.filter((relation) => !historicalKeys.has(relation.creatorKey));
  historicalRelations = [...historicalRelations, ...keyedHistoricalRelations];
  const allCreators = [...creators, ...historicalCreators.filter((item) => !creators.includes(item))];

  const duplicateKeys = new Map();
  for (const [index, creator] of allCreators.entries()) {
    const key = String(creator.creatorKey || "");
    if (!key) push(errors, "error", "missing creatorKey", { creatorIndex: index });
    else if (duplicateKeys.has(key)) push(errors, "error", `duplicate creatorKey ${key}`, { creatorKey: key, creatorIndex: index });
    else duplicateKeys.set(key, index);
  }

  for (const creator of historicalCreators) {
    const context = { creatorKey: creator.creatorKey };
    if (!String(creator.preserveReason || "").trim()) push(errors, "error", "historical creator requires preserveReason", context);
    else push(warnings, "warning", `historical creator preserved: ${creator.preserveReason}`, context);
    const profile = parseProfile(creator.platform, creator.profileUrl);
    if (!profile) push(warnings, "warning", `historical creator has invalid ${creator.platform} profile URL`, context);
    if (!(Number(creator.followers) > Number(threshold))) push(warnings, "warning", `historical creator followers are not > ${threshold}`, context);
  }

  const creatorByKey = new Map(formalCreators.map((creator) => [creator.creatorKey, creator]));
  const creatorHardValid = new Map();
  for (const [index, creator] of formalCreators.entries()) {
    const before = errors.length;
    const context = { creatorKey: creator.creatorKey, creatorIndex: index };
    if (!allowedPlatforms.has(String(creator.platform || ""))) push(errors, "error", `invalid or disallowed platform ${creator.platform}`, context);
    const profile = parseProfile(creator.platform, creator.profileUrl);
    if (!profile) push(errors, "error", `invalid canonical ${creator.platform} profile URL ${creator.profileUrl || ""}`, context);
    const followers = Number(creator.followers);
    if (!Number.isFinite(followers) || followers <= Number(threshold)) push(errors, "error", `followers ${creator.followers} is not > threshold ${threshold}`, context);
    if (!allowedTypes.has(String(creator.accountType || ""))) push(errors, "error", `invalid or disallowed accountType ${creator.accountType}`, context);
    if (!allowedGrades.has(String(creator.grade || ""))) push(errors, "error", `invalid or disallowed grade ${creator.grade}`, context);
    if (!allowedStatuses.has(String(creator.status || ""))) push(errors, "error", `invalid or disallowed status ${creator.status}`, context);
    for (const flag of ["isOfficial", "isProject", "isMedia", "isBot", "isCompany", "isNegative", "official", "project", "media", "bot", "company", "negative"]) {
      if (creator[flag] === true) push(errors, "error", `${flag.replace(/^is/, "").toLowerCase()} account is blocked`, context);
    }
    const activityDate = creator.cryptoLastActiveDate ?? creator.latestCryptoDate ?? creator.cryptoActivityDate;
    if (cryptoActiveDays !== null && cryptoActiveDaysValid) {
      if (!validDate(activityDate)) push(errors, "error", "missing or invalid crypto activity date", context);
      else {
        const age = (Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${activityDate}T00:00:00Z`)) / 86_400_000;
        if (age < 0 || age > Number(cryptoActiveDays)) push(errors, "error", `stale crypto activity (${activityDate}) exceeds ${cryptoActiveDays} days`, context);
      }
    }
    const geography = [creator.country, creator.region, creator.geoEvidence, creator.languageMarket].filter(Boolean).join(" ");
    if (gradeLetter(creator.grade) === "C") {
      if (/\b(?:spain|portugal)\b|西班牙|葡萄牙/i.test(geography)) {
        push(errors, "error", "grade C geography must not be explicit Spain or Portugal", context);
      } else if (!hasLanguageMarketEvidence(geography)) {
        push(errors, "error", "grade C requires language-market region evidence", context);
      }
    } else if (["A", "B"].includes(gradeLetter(creator.grade))) {
      const explicitGeography = [creator.country, creator.region].some((value) => String(value || "").trim());
      if (!explicitGeography && !hasLanguageMarketEvidence(geography)) {
        push(errors, "error", `grade ${gradeLetter(creator.grade)} requires explicit geography or valid language-market evidence`, context);
      }
    }
    creatorHardValid.set(creator.creatorKey, errors.length === before);
  }

  const seenRelations = new Map();
  const validRelations = [];
  for (const [index, relation] of formalRelations.entries()) {
    const before = errors.length;
    const context = { relationKey: relation.creatorKey, relationIndex: index };
    const creator = creatorByKey.get(relation.creatorKey);
    if (!creator) push(errors, "error", `relation references missing formal creator ${relation.creatorKey || ""}`, context);
    const platform = relation.platform || creator?.platform || "";
    const profileUrl = relation.profileUrl || creator?.profileUrl || "";
    const exchange = relation.exchange || relation.brand || "";
    if (!exchange) push(errors, "error", "missing exchange/brand", context);
    else if (allowedExchanges && !allowedExchanges.has(String(exchange))) push(errors, "error", `disallowed exchange ${exchange}`, context);
    if (!allowedPlatforms.has(String(platform))) push(errors, "error", `invalid or disallowed platform ${platform}`, context);
    if (creator && platform !== creator.platform) push(errors, "error", `evidence platform ${platform} does not match creator platform ${creator.platform}`, context);
    const profile = parseProfile(platform, profileUrl);
    const creatorProfile = creator ? parseProfile(creator.platform, creator.profileUrl) : null;
    if (!profile) push(errors, "error", `invalid canonical ${platform} profile URL ${profileUrl}`, context);
    if (creator && canonicalUrl(profileUrl) !== canonicalUrl(creator.profileUrl)) push(errors, "error", "relation profile does not match creator profile", context);
    if (platform === "YouTube" && profile?.channelId && creatorProfile?.channelId && profile.channelId !== creatorProfile.channelId) push(errors, "error", "relation channel profile ID does not match creator profile", context);
    const evidence = parseEvidence(platform, relation.postUrl || relation.evidenceUrl);
    if (!evidence) push(errors, "error", `invalid canonical ${platform} evidence URL ${relation.postUrl || relation.evidenceUrl || ""}`, context);
    const evidenceAuthor = cleanHandle(relation.evidenceAuthor);
    const declaredHandle = cleanHandle(relation.profileHandle || creator?.profileHandle || profile?.handle);
    const declaredChannel = String(relation.channelId || "");
    const creatorChannel = String(creator?.channelId || profile?.channelId || "");
    if (evidence?.handle && profile?.handle && evidence.handle !== profile.handle) push(errors, "error", "content author does not match profile handle", context);
    if (declaredHandle && profile?.handle && declaredHandle !== profile.handle) push(errors, "error", "profileHandle does not match profile URL", context);
    if (evidence?.handle && declaredHandle && evidence.handle !== declaredHandle) push(errors, "error", "content author does not match profileHandle", context);
    if (evidenceAuthor && declaredHandle && evidenceAuthor !== declaredHandle) push(errors, "error", "evidenceAuthor does not match profileHandle", context);
    if (evidenceAuthor && profile?.handle && evidenceAuthor !== profile.handle) push(errors, "error", "evidenceAuthor does not match profile URL", context);
    if (creator?.channelId && creatorProfile?.channelId && String(creator.channelId) !== creatorProfile.channelId) push(errors, "error", "creator channelId does not match channel profile URL", context);
    if (declaredChannel && profile?.channelId && declaredChannel !== profile.channelId) push(errors, "error", "relation channelId does not match channel profile URL", context);
    if (declaredChannel && creatorChannel && declaredChannel !== creatorChannel) push(errors, "error", "channelId does not match creator channelId", context);
    if (platform === "YouTube") {
      const channelProof = Boolean(relation.channelId && profile?.channelId && String(relation.channelId) === profile.channelId);
      const handleProof = Boolean(evidenceAuthor && declaredHandle);
      if (!channelProof && !handleProof) push(errors, "error", "YouTube relation requires author verification through channelId or evidenceAuthor + profileHandle", context);
    }
    if (platform === "Instagram" && evidence && !evidenceAuthor) push(errors, "error", "Instagram evidence requires separately supplied evidenceAuthor", context);
    if (platform === "Instagram" && evidence?.handle && evidenceAuthor && evidence.handle !== evidenceAuthor) push(errors, "error", "Instagram username path does not match evidenceAuthor", context);
    const followers = Number(relation.followers ?? (platform === creator?.platform ? creator?.followers : NaN));
    if (!Number.isFinite(followers) || followers <= Number(threshold)) push(errors, "error", `evidence-platform followers ${relation.followers ?? creator?.followers} is not > threshold ${threshold}`, context);
    if (relation.isPromotional !== true) push(errors, "error", "isPromotional must be true", context);
    for (const flag of ["isOfficial", "isProject", "isMedia", "isBot", "isCompany", "official", "project", "media", "bot", "company", "isNegative", "negative"]) {
      if (relation[flag] === true) push(errors, "error", `${flag.replace(/^is/, "").toLowerCase()} evidence is blocked`, context);
    }
    if (!validDate(relation.postDate)) push(errors, "error", `invalid promotion date ${relation.postDate || ""}`, context);
    else {
      if (start && relation.postDate < start) push(errors, "error", `promotion date ${relation.postDate} is before ${start}`, context);
      if (end && relation.postDate > end) push(errors, "error", `promotion date ${relation.postDate} is after ${end}`, context);
    }
    const duplicateKey = `${String(exchange).toLowerCase()}|${String(platform).toLowerCase()}|${canonicalUrl(profileUrl)}`;
    if (seenRelations.has(duplicateKey)) push(errors, "error", `duplicate exchange + platform + profile ${duplicateKey}`, context);
    else seenRelations.set(duplicateKey, index);
    if (errors.length === before && creatorHardValid.get(relation.creatorKey)) validRelations.push({ ...relation, exchange, platform, profileUrl, _formalIndex: index });
  }

  for (const [index, relation] of historicalRelations.entries()) {
    push(warnings, "warning", "historical relation excluded from formal validation and counts", { relationKey: relation.creatorKey, historicalRelationIndex: index });
  }

  const exchangesByCreator = new Map();
  for (const relation of validRelations) {
    const values = exchangesByCreator.get(relation.creatorKey) || new Set();
    values.add(String(relation.exchange));
    exchangesByCreator.set(relation.creatorKey, values);
  }
  const crossKeys = [...exchangesByCreator].filter(([, values]) => values.size > 1).map(([key]) => key).sort();
  const crossInvalidCreators = new Set();
  const crossInvalidRelations = new Set();
  for (const creator of formalCreators) {
    const expected = crossKeys.includes(creator.creatorKey);
    if (creator.isCross === undefined) {
      push(errors, "error", "missing isCross on formal creator", { creatorKey: creator.creatorKey });
      crossInvalidCreators.add(creator.creatorKey);
    } else if (typeof creator.isCross !== "boolean") {
      push(errors, "error", "formal creator requires boolean isCross", { creatorKey: creator.creatorKey });
      crossInvalidCreators.add(creator.creatorKey);
    } else if (creator.isCross !== expected) {
      push(errors, "error", `isCross=${creator.isCross} but expected ${expected} from distinct valid exchanges`, { creatorKey: creator.creatorKey });
      crossInvalidCreators.add(creator.creatorKey);
    }
  }
  for (const [index, relation] of formalRelations.entries()) {
    const expected = crossKeys.includes(relation.creatorKey);
    if (relation.isCross === undefined) {
      push(errors, "error", "missing isCross on formal relation", { relationKey: relation.creatorKey, relationIndex: index });
      crossInvalidRelations.add(index);
    } else if (typeof relation.isCross !== "boolean") {
      push(errors, "error", "formal relation requires boolean isCross", { relationKey: relation.creatorKey, relationIndex: index });
      crossInvalidRelations.add(index);
    } else if (relation.isCross !== expected) {
      push(errors, "error", `isCross=${relation.isCross} but expected ${expected} from distinct valid exchanges`, { relationKey: relation.creatorKey, relationIndex: index });
      crossInvalidRelations.add(index);
    }
  }

  const countedRelations = validRelations.filter((relation) => !crossInvalidCreators.has(relation.creatorKey) && !crossInvalidRelations.has(relation._formalIndex));
  const countedExchangesByCreator = new Map();
  for (const relation of countedRelations) {
    const values = countedExchangesByCreator.get(relation.creatorKey) || new Set();
    values.add(String(relation.exchange));
    countedExchangesByCreator.set(relation.creatorKey, values);
  }
  const countedCrossKeys = [...countedExchangesByCreator]
    .filter(([, values]) => values.size > 1)
    .map(([key]) => key)
    .sort();
  const validCreatorKeys = new Set(countedRelations.map((relation) => relation.creatorKey));
  const countedKeys = new Set();
  const countedCreators = formalCreators.filter((creator) => {
    if (countedKeys.has(creator.creatorKey) || !creatorHardValid.get(creator.creatorKey) || !validCreatorKeys.has(creator.creatorKey)) return false;
    countedKeys.add(creator.creatorKey);
    return true;
  });
  const counts = {
    byGrade: mapCount(countedCreators, (creator) => creator.grade),
    byPlatform: mapCount(countedCreators, (creator) => creator.platform),
    byExchange: mapCount(countedRelations, (relation) => relation.exchange),
  };
  return {
    ok: errors.length === 0,
    threshold: Number(threshold),
    start: start || null,
    end: end || null,
    asOf,
    cryptoActiveDays: cryptoActiveDays === null ? null : Number(cryptoActiveDays),
    errors,
    warnings,
    counts,
    byGrade: counts.byGrade,
    byPlatform: counts.byPlatform,
    byExchange: counts.byExchange,
    formalUniqueCreators: countedCreators.length,
    historicalCreators: historicalCreators.length,
    relations: countedRelations.length,
    crossIdentities: countedCrossKeys.length,
    crossIdentityKeys: countedCrossKeys,
    shortfall: targetCreators === null ? null : Math.max(0, targetCreators - countedCreators.length),
  };
}

const isMain = process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url;
if (isMain) {
  const options = readOptions(process.argv.slice(2));
  try {
    const input = JSON.parse(await fs.readFile(options.inputPath, "utf8"));
    const report = auditCandidates(input, options);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    const report = { ok: false, errors: [{ severity: "error", message: error.message }], warnings: [] };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = 1;
  }
}
