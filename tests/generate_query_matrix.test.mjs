import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { generateQueryMatrix } from "../scripts/generate_query_matrix.mjs";

const brief = {
  exchangeScope: {
    type: "ranking",
    provider: "CMC",
    market: "spot",
    startRank: 5,
    endRank: 6,
  },
  region: "Latin America",
  platforms: ["X", "Telegram", "YouTube", "Instagram"],
  platformMix: { policy: "soft", priority: ["X", "Telegram"] },
  exclusions: ["XT.COM"],
};

const snapshot = [
  { name: "AlphaEx", provider: "CMC", market: "spot", rank: 5 },
  { name: "XT.COM", provider: "CMC", market: "spot", rank: 6 },
  { name: "BetaEx", provider: "CMC", market: "spot", rank: 6 },
  { name: "WrongMarket", provider: "CMC", market: "derivatives", rank: 5 },
  { name: "OutOfRange", provider: "CMC", market: "spot", rank: 7 },
];

test("creates ranked exchange by preferred platform by regional-language rows", () => {
  const matrix = generateQueryMatrix(brief, snapshot);

  assert.equal(matrix.rows.length, 16);
  assert.deepEqual(
    matrix.rows.slice(0, 8).map((row) => row.platform),
    ["X", "X", "Telegram", "Telegram", "YouTube", "YouTube", "Instagram", "Instagram"],
  );
  assert.deepEqual(
    [...new Set(matrix.rows.map((row) => row.exchange))],
    ["AlphaEx", "BetaEx"],
  );
  assert.deepEqual(
    matrix.rows.slice(0, 2).map(({ region, language }) => ({ region, language })),
    [
      { region: "Latin America", language: "Spanish" },
      { region: "Latin America", language: "Portuguese" },
    ],
  );
  assert.ok(matrix.rows.every((row) => /^[a-f0-9]{16}$/.test(row.id)));
});

test("emits exactly two reverse-expansion round records", () => {
  const matrix = generateQueryMatrix(brief, snapshot);
  assert.deepEqual(
    matrix.reverseExpansionRounds.map(({ round, direction }) => ({ round, direction })),
    [
      { round: 1, direction: "creator-to-other-exchanges" },
      { round: 2, direction: "exchange-to-related-creators" },
    ],
  );
  assert.ok(matrix.reverseExpansionRounds.every((round) => /^[a-f0-9]{16}$/.test(round.id)));
});

test("IDs and ordering are deterministic", () => {
  assert.deepEqual(
    generateQueryMatrix(brief, snapshot),
    generateQueryMatrix(structuredClone(brief), structuredClone(snapshot)),
  );
});

test("equal-ranked exchanges use a normalized-name tie-break independent of snapshot order", () => {
  const first = [
    { name: "zeta EX", provider: "CMC", market: "spot", rank: 5 },
    { name: "AlphaEx", provider: "CMC", market: "spot", rank: 5 },
  ];
  const reversed = [...first].reverse();

  assert.deepEqual(
    generateQueryMatrix(brief, first),
    generateQueryMatrix(brief, reversed),
  );
  assert.deepEqual(
    [...new Set(generateQueryMatrix(brief, first).rows.map((row) => row.exchange))],
    ["AlphaEx", "zeta EX"],
  );
});

test("named exchange scopes work without ranks", () => {
  const matrix = generateQueryMatrix({
    ...brief,
    exchangeScope: { type: "named", exchanges: ["OKX", "Binance"] },
    region: "Japan",
    platforms: ["YouTube"],
    platformMix: { policy: "soft", priority: [] },
    exclusions: [],
  }, [{ name: "Binance" }, { name: "OKX" }]);

  assert.deepEqual(matrix.rows.map((row) => row.exchange), ["OKX", "Binance"]);
  assert.ok(matrix.rows.every((row) => row.language === "Japanese"));
});

test("named snapshot matching honors provider and market with stable rank selection", () => {
  const namedBrief = {
    ...brief,
    exchangeScope: {
      type: "named",
      exchanges: ["OKX"],
      provider: "CMC",
      market: "spot",
    },
    platforms: ["X"],
    languages: ["Spanish"],
  };
  const candidates = [
    { name: "OKX", provider: "CMC", market: "spot", rank: 9 },
    { name: "OKX", provider: "Other", market: "spot", rank: 1 },
    { name: "OKX", provider: "CMC", market: "derivatives", rank: 2 },
    { name: "okx", provider: "CMC", market: "spot", rank: 5 },
  ];
  const first = generateQueryMatrix(namedBrief, candidates);
  const second = generateQueryMatrix(namedBrief, [...candidates].reverse());
  assert.deepEqual(first, second);
  assert.equal(first.rows[0].exchangeRank, 5);
});

test("deduplicates matrix platforms and languages", () => {
  const matrix = generateQueryMatrix({
    ...brief,
    exchangeScope: { type: "named", exchanges: ["OKX"] },
    platforms: ["X", "X", "Telegram"],
    platformMix: { priority: ["X", "X"] },
    languages: ["Spanish", "Spanish", "Portuguese"],
  }, [{ name: "OKX" }]);
  assert.deepEqual(matrix.rows.map((row) => `${row.platform}:${row.language}`), [
    "X:Spanish",
    "X:Portuguese",
    "Telegram:Spanish",
    "Telegram:Portuguese",
  ]);
});

test("rejects malformed snapshot rows and empty names", () => {
  assert.throws(() => generateQueryMatrix(brief, [null]), /snapshot.*row/i);
  assert.throws(() => generateQueryMatrix(brief, [{ name: "" }]), /snapshot.*name/i);
});

test("CLI accepts a normalized brief and snapshot as one JSON envelope", () => {
  const stdout = execFileSync(
    process.execPath,
    ["scripts/generate_query_matrix.mjs"],
    {
      cwd: new URL("..", import.meta.url),
      input: JSON.stringify({ brief, exchangeSnapshot: snapshot }),
      encoding: "utf8",
    },
  );
  const matrix = JSON.parse(stdout);
  assert.equal(matrix.rows.length, 16);
  assert.equal(matrix.reverseExpansionRounds.length, 2);
});

test("CLI accepts documented brief file plus --snapshot file", () => {
  const directory = mkdtempSync(join(tmpdir(), "query-matrix-"));
  const briefPath = join(directory, "brief.json");
  const snapshotPath = join(directory, "exchanges.json");
  writeFileSync(briefPath, JSON.stringify(brief));
  writeFileSync(snapshotPath, JSON.stringify(snapshot));

  const matrix = JSON.parse(execFileSync(
    process.execPath,
    ["scripts/generate_query_matrix.mjs", briefPath, "--snapshot", snapshotPath],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  ));
  assert.equal(matrix.rows.length, 16);
});

test("matrix CLI reports unknown flags clearly", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/generate_query_matrix.mjs", "--wat"],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unknown option: --wat/i);
});

test("CLI exposes help", () => {
  const stdout = execFileSync(
    process.execPath,
    ["scripts/generate_query_matrix.mjs", "--help"],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" },
  );
  assert.match(stdout, /Usage:/);
  assert.match(stdout, /exchangeSnapshot/);
  assert.match(stdout, /--snapshot/);
});
