import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const root = path.resolve(new URL("..", import.meta.url).pathname);

function runBuilder(input, output, ...extraArgs) {
  return spawnSync(process.execPath, [
    path.join(root, "scripts/build_workbook.mjs"),
    input,
    "--output", output,
    ...extraArgs,
  ], { encoding: "utf8" });
}

function rowByLabel(sheet, label) {
  return sheet.getRange("A3:B30").values.find((row) => row[0] === label);
}

async function computedStyle(workbook, sheetName, cell) {
  const result = await workbook.inspect({ kind: "computedStyle", sheetId: sheetName, range: cell, maxChars: 3000 });
  return JSON.parse(result.ndjson.split("\n").find((line) => line.includes('"kind":"computedStyle"'))).style;
}

test("business workbook contains compact sheets, raw URLs, and historical only when present", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "cex-kol-workbook-"));
  const output = path.join(tmp, "sample.xlsx");
  try {
    const result = runBuilder(path.join(root, "tests/fixtures/sample_dataset.json"), output);
    assert.equal(result.status, 0, result.stderr || result.stdout);

    const workbook = await SpreadsheetFile.importXlsx(await FileBlob.load(output));
    const names = workbook.worksheets.items.map((sheet) => sheet.name);
    assert.deepEqual(names, ["Summary", "KOL Master", "Historical Archive", "Bybit", "MEXC"]);

    const summary = workbook.worksheets.getItem("Summary").getRange("A1:H30").values.flat();
    assert.ok(summary.includes(3), "formal creator count should be visible");
    assert.ok(summary.includes(4), "promotion relationship count should be visible");

    const master = workbook.worksheets.getItem("KOL Master").getUsedRange().values.flat();
    assert.ok(master.includes("A级"));
    assert.ok(master.includes("C级"));
    assert.match(
      workbook.worksheets.getItem("KOL Master").getRange("F2").formulas[0][0],
      /^=HYPERLINK\("https:\/\/x\.com\/alicecripto","https:\/\/x\.com\/alicecripto"\)$/,
    );

    const bybit = workbook.worksheets.getItem("Bybit").getUsedRange().values.flat();
    assert.ok(bybit.includes("Alice Cripto"));
    assert.ok(bybit.includes("Bruno Trader"));
    assert.match(
      workbook.worksheets.getItem("Bybit").getRange("M2").formulas[0][0],
      /^=HYPERLINK\("https:\/\/x\.com\/alicecripto\/status\/1001","https:\/\/x\.com\/alicecripto\/status\/1001"\)$/,
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test("CLI help uses stdout and unknown flags fail before workbook loading", () => {
  const help = spawnSync(process.execPath, [path.join(root, "scripts/build_workbook.mjs"), "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage:/);
  assert.equal(help.stderr, "");

  const unknown = spawnSync(process.execPath, [path.join(root, "scripts/build_workbook.mjs"), "--wat"], { encoding: "utf8" });
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown option: --wat/);
  assert.doesNotMatch(unknown.stderr, /artifact-tool|ERR_MODULE_NOT_FOUND/);
});

test("boundary workbook deduplicates entities, sanitizes sheet names, and preserves business semantics", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "cex-kol-workbook-boundary-"));
  const output = path.join(tmp, "boundary.xlsx");
  try {
    const result = runBuilder(path.join(root, "tests/fixtures/workbook_boundary_dataset.json"), output);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const cli = JSON.parse(result.stdout);
    assert.deepEqual(
      { formalCreators: cli.formalCreators, historicalCreators: cli.historicalCreators, relations: cli.relations, targetCreators: cli.targetCreators, shortfall: cli.shortfall },
      { formalCreators: 3, historicalCreators: 2, relations: 4, targetCreators: 5, shortfall: 2 },
    );

    const workbook = await SpreadsheetFile.importXlsx(await FileBlob.load(output));
    assert.deepEqual(workbook.worksheets.items.map((sheet) => sheet.name), [
      "Summary",
      "KOL Master",
      "Historical Archive",
      "Bad_Name",
      "bad_name~2",
      "History_Exchange",
      "Exchange",
      "Quoted",
      "123456789012345678901234567890-",
      "12345678901234567890123456789~2",
    ]);

    const summary = workbook.worksheets.getItem("Summary");
    assert.deepEqual(rowByLabel(summary, "正式唯一KOL"), ["正式唯一KOL", 3]);
    assert.deepEqual(rowByLabel(summary, "推广关系"), ["推广关系", 4]);
    assert.deepEqual(rowByLabel(summary, "目标人数"), ["目标人数", 5]);
    assert.deepEqual(rowByLabel(summary, "数量缺口"), ["数量缺口", 2]);
    assert.deepEqual(rowByLabel(summary, "历史保留"), ["历史保留", 2]);

    const master = workbook.worksheets.getItem("KOL Master");
    const masterRows = master.getUsedRange().values;
    assert.equal(masterRows.length, 4, "master must contain one row per formal creatorKey");
    assert.equal(masterRows.flat().filter((value) => value === "Cross B").length, 1);
    assert.ok(!masterRows.flat().includes("Listed History"), "explicit historical keys cannot remain formal");
    assert.equal(master.getRange("G2").format.numberFormat, "#,##0");
    assert.match(master.getRange("F2:F4").formulas.flat().find(Boolean), /^=HYPERLINK\("https:\/\/example\.com\/.+","https:\/\/example\.com\/.+"\)$/);

    const archive = workbook.worksheets.getItem("Historical Archive");
    assert.deepEqual(new Set(archive.getRange("A2:A3").values.flat()), new Set(["Listed History", "Baseline History"]));
    assert.equal((await computedStyle(workbook, "Historical Archive", "A2")).fill.color.value, "E5E7EB");

    const exchange = workbook.worksheets.getItem("Bad_Name");
    assert.deepEqual(exchange.getRange("A2:A4").values.flat(), ["Fallback A", "Cross B", "Orange C"], "sort uses relation followers then creator fallback");
    assert.match(exchange.getRange("M3").formulas[0][0], /latest\?raw=1&full=yes/);
    assert.doesNotMatch(exchange.getUsedRange().values.flat().join(" "), /old\?raw/);
    assert.equal(exchange.getRange("F2").format.numberFormat, "#,##0");
    assert.equal(exchange.getRange("H2").format.numberFormat, "#,##0");
    assert.equal((await computedStyle(workbook, "KOL Master", "A3")).fill.color.value, "FECACA", "cross-exchange red overrides B yellow");
    assert.equal((await computedStyle(workbook, "KOL Master", "A4")).fill.color.value, "FFEDD5", "C rows remain orange");

    const rawUrlFormula = master.getRange("F2:F4").formulas.flat().find((formula) => formula.includes("raw=1&full=yes"));
    assert.equal(rawUrlFormula, '=HYPERLINK("https://example.com/cross-b?raw=1&full=yes","https://example.com/cross-b?raw=1&full=yes")');

    const builderSource = await import("node:fs/promises").then((fs) => fs.readFile(path.join(root, "scripts/build_workbook.mjs"), "utf8"));
    assert.match(builderSource, /summary\.freezePanes\.freezeRows\(3\)/, "Summary uses the runtime's documented row-3 freeze API");
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
