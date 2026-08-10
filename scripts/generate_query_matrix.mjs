#!/usr/bin/env node

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";

const REGION_LANGUAGES = {
  "latin america": ["Spanish", "Portuguese"],
  japan: ["Japanese"],
  china: ["Chinese"],
  europe: ["English"],
};

function stableId(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}

function normalizedName(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, " ");
}

function orderedPlatforms(brief) {
  const platforms = [...new Set(brief.platforms || [])];
  const priority = [...new Set(brief.platformMix?.priority || [])];
  return [
    ...priority.filter((platform) => platforms.includes(platform)),
    ...platforms.filter((platform) => !priority.includes(platform)),
  ];
}

function selectExchanges(brief, snapshot) {
  const excluded = new Set((brief.exclusions || []).map(normalizedName));
  const scope = brief.exchangeScope;
  if (!scope) throw new Error("Normalized brief is missing exchangeScope.");

  if (scope.type === "named") {
    return scope.exchanges
      .filter((name) => !excluded.has(normalizedName(name)))
      .map((name) => {
        const matches = snapshot
          .filter((row) => (
            normalizedName(row.name) === normalizedName(name)
            && (!scope.provider || normalizedName(row.provider) === normalizedName(scope.provider))
            && (!scope.market || normalizedName(row.market) === normalizedName(scope.market))
          ))
          .sort((left, right) => {
            const leftRank = Number.isFinite(Number(left.rank)) ? Number(left.rank) : Infinity;
            const rightRank = Number.isFinite(Number(right.rank)) ? Number(right.rank) : Infinity;
            return leftRank - rightRank
              || normalizedName(left.provider).localeCompare(normalizedName(right.provider))
              || normalizedName(left.market).localeCompare(normalizedName(right.market));
          });
        const match = matches[0];
        return { name, rank: match?.rank ?? null };
      });
  }

  return snapshot
    .filter((row) => (
      String(row.provider || "").toLowerCase() === String(scope.provider).toLowerCase()
      && String(row.market || "").toLowerCase() === String(scope.market).toLowerCase()
      && Number(row.rank) >= scope.startRank
      && Number(row.rank) <= scope.endRank
      && !excluded.has(normalizedName(row.name))
    ))
    .sort((left, right) => {
      const rankDifference = Number(left.rank) - Number(right.rank);
      if (rankDifference) return rankDifference;
      const leftName = normalizedName(left.name);
      const rightName = normalizedName(right.name);
      if (leftName < rightName) return -1;
      if (leftName > rightName) return 1;
      return String(left.name) < String(right.name) ? -1 : String(left.name) > String(right.name) ? 1 : 0;
    })
    .filter((row, index, rows) => (
      rows.findIndex((candidate) => normalizedName(candidate.name) === normalizedName(row.name)) === index
    ))
    .map((row) => ({ name: row.name, rank: Number(row.rank) }));
}

function localesFor(brief) {
  const languages = brief.languages?.length
    ? [...new Set(brief.languages.map((language) => String(language).trim()).filter(Boolean))]
    : REGION_LANGUAGES[String(brief.region).toLowerCase()] || ["English"];
  return languages.map((language) => ({ region: brief.region, language }));
}

export function generateQueryMatrix(brief, exchangeSnapshot) {
  if (!brief || typeof brief !== "object") throw new Error("brief must be an object.");
  if (!Array.isArray(exchangeSnapshot)) throw new Error("exchangeSnapshot must be an array.");
  if (!brief.region) throw new Error("Normalized brief is missing region.");
  for (const [index, row] of exchangeSnapshot.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Exchange snapshot row ${index + 1} must be an object.`);
    }
    if (typeof row.name !== "string" || !row.name.trim()) {
      throw new Error(`Exchange snapshot name is required at row ${index + 1}.`);
    }
  }

  const exchanges = selectExchanges(brief, exchangeSnapshot);
  const platforms = orderedPlatforms(brief);
  const locales = localesFor(brief);
  const rows = [];
  for (const exchange of exchanges) {
    for (const platform of platforms) {
      for (const locale of locales) {
        const dimensions = {
          exchange: exchange.name,
          exchangeRank: exchange.rank,
          platform,
          ...locale,
        };
        rows.push({
          id: stableId(["query", dimensions]),
          ...dimensions,
          query: `${exchange.name} ${platform} ${locale.region} ${locale.language} KOL promotion`,
        });
      }
    }
  }

  const directions = [
    "creator-to-other-exchanges",
    "exchange-to-related-creators",
  ];
  const reverseExpansionRounds = directions.map((direction, index) => ({
    id: stableId(["reverse-expansion", index + 1, direction, rows.map((row) => row.id)]),
    round: index + 1,
    direction,
  }));

  return { rows, reverseExpansionRounds };
}

function help() {
  return `Usage: node scripts/generate_query_matrix.mjs [envelope.json]
       node scripts/generate_query_matrix.mjs brief.json --snapshot exchanges.json

Input is a JSON envelope with { "brief": <normalized brief>, "exchangeSnapshot": [...] }.
Reads from stdin when input.json is omitted and writes the query matrix as JSON.`;
}

async function readStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}

async function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(help());
    return;
  }
  let snapshotPath;
  const positionals = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--snapshot") {
      snapshotPath = argv[index + 1];
      if (!snapshotPath) throw new Error("--snapshot requires a JSON file.");
      index += 1;
    } else if (value.startsWith("-")) {
      throw new Error(`Unknown option: ${value}`);
    } else {
      positionals.push(value);
    }
  }
  if (positionals.length > 1) throw new Error(help());
  if (snapshotPath && !positionals[0]) throw new Error("--snapshot requires a positional brief JSON file.");
  let envelope;
  if (snapshotPath) {
    envelope = {
      brief: JSON.parse(await fs.readFile(positionals[0], "utf8")),
      exchangeSnapshot: JSON.parse(await fs.readFile(snapshotPath, "utf8")),
    };
  } else {
    const source = positionals[0] ? await fs.readFile(positionals[0], "utf8") : await readStdin();
    envelope = JSON.parse(source);
  }
  const result = generateQueryMatrix(envelope.brief, envelope.exchangeSnapshot);
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 1;
  });
}
