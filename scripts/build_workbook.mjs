#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";

const USAGE = "Usage: node scripts/build_workbook.mjs <dataset.json> --output <result.xlsx>";

function fail(message) {
  console.error(message);
  console.error(USAGE);
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}

let input = "";
let output = "";
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--output") {
    output = args[index + 1] || "";
    index += 1;
  } else if (arg.startsWith("-")) {
    fail(`Unknown option: ${arg}`);
  } else if (!input) {
    input = arg;
  } else {
    fail(`Unexpected argument: ${arg}`);
  }
}
if (!input || !output) fail("Input and --output are required.");

let SpreadsheetFile;
let Workbook;
try {
  ({ SpreadsheetFile, Workbook } = await import("@oai/artifact-tool"));
} catch (error) {
  console.error("Workbook runtime unavailable: @oai/artifact-tool is required. Run this command with the Codex bundled runtime.");
  process.exit(1);
}

const data = JSON.parse(await fs.readFile(input, "utf8"));
const brief = data.brief || {};
const sourceMaster = data.master || data.creators || [];
const seenCreatorKeys = new Set();
const allMaster = sourceMaster.filter((row, index) => {
  const key = String(row.creatorKey || "").trim();
  if (!key) return true;
  if (seenCreatorKeys.has(key)) return false;
  seenCreatorKeys.add(key);
  return true;
});
const historicalKeys = new Set((data.historical || []).map((key) => String(key).trim()).filter(Boolean));
const isHistorical = (row) => row.status === "历史保留" || row.grade === "历史保留" || historicalKeys.has(String(row.creatorKey || "").trim());
const formal = allMaster.filter((row) => !isHistorical(row));
const historical = allMaster.filter(isHistorical);
const formalKeys = new Set(formal.map((row) => row.creatorKey));
const masterByKey = new Map(allMaster.map((row) => [row.creatorKey, row]));
const validRelations = (data.relations || [])
  .map((row) => ({ ...row, exchange: String(row.exchange || "").trim() }))
  .filter((row) => row.exchange && formalKeys.has(row.creatorKey));
const latestRelations = new Map();
for (const row of validRelations) {
  const creator = masterByKey.get(row.creatorKey) || {};
  const platform = String(row.platform || creator.platform || "").trim().toLocaleLowerCase();
  const profile = String(row.profileUrl || creator.profileUrl || "").trim().toLocaleLowerCase();
  const key = [row.creatorKey, row.exchange.toLocaleLowerCase(), platform, profile].join("\u0000");
  const previous = latestRelations.get(key);
  if (!previous || String(row.postDate || "").localeCompare(String(previous.postDate || "")) >= 0) latestRelations.set(key, row);
}
const formalRelations = [...latestRelations.values()];
const exchanges = [];
const seenExchanges = new Set();
for (const value of [...(Array.isArray(brief.exchanges) ? brief.exchanges : []), ...formalRelations.map((row) => row.exchange)]) {
  const exchange = String(value ?? "").trim();
  if (!seenExchanges.has(exchange)) {
    seenExchanges.add(exchange);
    exchanges.push(exchange);
  }
}
const exchangeCountByCreator = new Map();
for (const row of formalRelations) {
  const set = exchangeCountByCreator.get(row.creatorKey) || new Set();
  set.add(row.exchange);
  exchangeCountByCreator.set(row.creatorKey, set);
}
const isCross = (key) => (exchangeCountByCreator.get(key)?.size || 0) >= 2;
const hyperlink = (url) => {
  if (!url) return "";
  const escaped = String(url).replaceAll('"', '""');
  return `=HYPERLINK("${escaped}","${escaped}")`;
};

const usedSheetNames = new Set(["summary", "kol master", "historical archive"]);
function uniqueSheetName(rawName) {
  let base = String(rawName ?? "").trim().replace(/[\u0000-\u001f\\/?*\[\]:]/g, "_").replace(/^'+|'+$/g, "");
  if (!base) base = "Exchange";
  if (base.toLocaleLowerCase() === "history") base = "History_Exchange";
  base = base.slice(0, 31);
  let candidate = base;
  let suffix = 2;
  while (usedSheetNames.has(candidate.toLocaleLowerCase())) {
    const marker = `~${suffix}`;
    candidate = `${base.slice(0, 31 - marker.length)}${marker}`;
    suffix += 1;
  }
  usedSheetNames.add(candidate.toLocaleLowerCase());
  return candidate;
}

const exchangeSheets = exchanges.map((exchange) => ({ exchange, sheetName: uniqueSheetName(exchange) }));
const numericFollowers = (relation, creator) => {
  if (relation.followers !== undefined && relation.followers !== null && relation.followers !== "") return Number(relation.followers) || 0;
  return Number(creator.followers || 0);
};

const workbook = Workbook.create();
const hasTarget = brief.targetCreators !== undefined && brief.targetCreators !== null && brief.targetCreators !== "";
const targetCreators = hasTarget ? Number(brief.targetCreators) : null;
const shortfall = hasTarget ? Math.max(0, targetCreators - formal.length) : 0;
const COLORS = {
  title: "#164E63", header: "#0F766E", headerText: "#FFFFFF",
  light: "#F0FDFA", cross: "#FECACA", crossText: "#991B1B",
  b: "#FEF3C7", c: "#FFEDD5", history: "#E5E7EB", grid: "#D1D5DB",
};

function styleSheet(sheet, lastColumn, rowCount, widths = {}) {
  sheet.showGridLines = false;
  sheet.freezePanes.freezeRows(1);
  const header = sheet.getRange(`A1:${lastColumn}1`);
  header.format = { fill: COLORS.header, font: { bold: true, color: COLORS.headerText }, wrapText: true, verticalAlignment: "center" };
  header.format.rowHeight = 30;
  if (rowCount > 1) {
    const body = sheet.getRange(`A2:${lastColumn}${rowCount}`);
    body.format = { wrapText: true, verticalAlignment: "top", borders: { insideHorizontal: { style: "thin", color: COLORS.grid } } };
  }
  for (const [column, width] of Object.entries(widths)) sheet.getRange(`${column}:${column}`).format.columnWidth = width;
}

function applyGradeFill(sheet, row, lastColumn, item) {
  const range = sheet.getRange(`A${row}:${lastColumn}${row}`);
  if (isCross(item.creatorKey)) range.format = { fill: COLORS.cross, font: { bold: true, color: COLORS.crossText }, wrapText: true, verticalAlignment: "top" };
  else if (item.grade === "B级") range.format = { fill: COLORS.b, wrapText: true, verticalAlignment: "top" };
  else if (item.grade === "C级") range.format = { fill: COLORS.c, wrapText: true, verticalAlignment: "top" };
}

const summary = workbook.worksheets.add("Summary");
summary.mergeCells("A1:H1");
summary.getRange("A1").values = [["CEX KOL 调研结果"]];
summary.getRange("A1:H1").format = { fill: COLORS.title, font: { bold: true, color: "#FFFFFF", size: 16 }, horizontalAlignment: "left" };
const byGrade = Object.fromEntries(["A级", "B级", "C级"].map((grade) => [grade, formal.filter((row) => row.grade === grade).length]));
const byPlatform = Object.fromEntries(["X", "Telegram", "YouTube", "Instagram"].map((platform) => [platform, formal.filter((row) => row.platform === platform).length]));
summary.getRange("A3:B14").values = [
  ["指标", "结果"],
  ["地区", brief.region || ""],
  ["推广证据范围", `${brief.promotionStart || ""} 至 ${brief.promotionEnd || ""}`],
  ["正式唯一KOL", formal.length],
  ["推广关系", formalRelations.length],
  ["目标人数", hasTarget ? targetCreators : "不限量"],
  ["数量缺口", shortfall],
  ["A级", byGrade["A级"]], ["B级", byGrade["B级"]], ["C级", byGrade["C级"]],
  ["历史保留", historical.length],
  ["检索说明", "完整公开URL；红=跨交易所，黄=B级，橙=C级，灰=历史保留"],
];
summary.getRange("D3:E7").values = [["平台", "正式KOL"], ...Object.entries(byPlatform)];
summary.getRange("G3:H3").values = [["交易所", "有效关系"]];
if (exchanges.length) summary.getRange(`G4:H${3 + exchanges.length}`).values = exchanges.map((exchange) => [exchange || "未命名交易所", formalRelations.filter((row) => row.exchange === exchange).length]);
summary.getRange("A3:B3").format = { fill: COLORS.header, font: { bold: true, color: "#FFFFFF" } };
summary.getRange("D3:E3").format = { fill: COLORS.header, font: { bold: true, color: "#FFFFFF" } };
summary.getRange("G3:H3").format = { fill: COLORS.header, font: { bold: true, color: "#FFFFFF" } };
summary.showGridLines = false;
summary.freezePanes.freezeRows(3);
summary.getRange("A:A").format.columnWidth = 22; summary.getRange("B:B").format.columnWidth = 50;
summary.getRange("D:D").format.columnWidth = 18; summary.getRange("E:E").format.columnWidth = 16;
summary.getRange("G:G").format.columnWidth = 28; summary.getRange("H:H").format.columnWidth = 16;
summary.getRange("B6:B13").format.numberFormat = "#,##0";
summary.getRange("E4:E7").format.numberFormat = "#,##0";
if (exchanges.length) summary.getRange(`H4:H${3 + exchanges.length}`).format.numberFormat = "#,##0";

const masterHeaders = ["Name", "国家/地区", "地域依据", "语种", "平台", "账号/主页", "Followers", "TG", "TG Followers", "账户类型", "等级", "推广交易所", "最近CEX推广日期", "最近Crypto内容日期", "活跃度核验链接", "Comments", "creatorKey"];
const masterSheet = workbook.worksheets.add("KOL Master");
masterSheet.getRange(`A1:Q1`).values = [masterHeaders];
const formalSorted = [...formal].sort((a, b) => Number(b.followers || 0) - Number(a.followers || 0));
if (formalSorted.length) masterSheet.getRange(`A2:Q${formalSorted.length + 1}`).values = formalSorted.map((row) => [
  row.name || "", row.country || "", row.geoEvidence || "", row.language || row.lang || "", row.platform || "",
  row.profileUrl || "", Number(row.followers || 0), row.tg || "", row.tgFollowers == null ? "" : Number(row.tgFollowers),
  row.accountType || "", row.grade || "", Array.isArray(row.promotedExchanges) ? row.promotedExchanges.join("、") : (row.promoted || ""),
  row.latestPromotionDate || "", row.latestCryptoDate || "", row.activityUrl || "", row.comments || "", row.creatorKey || "",
]);
formalSorted.forEach((row, index) => {
  const excelRow = index + 2;
  if (row.profileUrl) masterSheet.getRange(`F${excelRow}`).formulas = [[hyperlink(row.profileUrl)]];
  if (row.tg) masterSheet.getRange(`H${excelRow}`).formulas = [[hyperlink(row.tg)]];
  if (row.activityUrl) masterSheet.getRange(`O${excelRow}`).formulas = [[hyperlink(row.activityUrl)]];
});
styleSheet(masterSheet, "Q", formalSorted.length + 1, { A: 22, B: 18, C: 36, D: 14, E: 13, F: 42, G: 14, H: 32, I: 14, J: 20, K: 12, L: 28, M: 18, N: 18, O: 42, P: 40, Q: 32 });
masterSheet.getRange(`G2:G${Math.max(2, formalSorted.length + 1)}`).format.numberFormat = "#,##0";
masterSheet.getRange(`I2:I${Math.max(2, formalSorted.length + 1)}`).format.numberFormat = "#,##0";
formalSorted.forEach((row, i) => applyGradeFill(masterSheet, i + 2, "Q", row));

if (historical.length) {
  const sheet = workbook.worksheets.add("Historical Archive");
  const headers = ["Name", "国家/地区", "平台", "账号/主页", "Followers", "历史推广交易所", "最近推广日期", "最近Crypto日期", "保留原因", "creatorKey"];
  sheet.getRange("A1:J1").values = [headers];
  sheet.getRange(`A2:J${historical.length + 1}`).values = historical.map((row) => [row.name || "", row.country || "", row.platform || "", row.profileUrl || "", Number(row.followers || 0), Array.isArray(row.promotedExchanges) ? row.promotedExchanges.join("、") : (row.promoted || ""), row.latestPromotionDate || "", row.latestCryptoDate || "", row.preserveReason || "", row.creatorKey || ""]);
  historical.forEach((row, index) => {
    if (row.profileUrl) sheet.getRange(`D${index + 2}`).formulas = [[hyperlink(row.profileUrl)]];
  });
  styleSheet(sheet, "J", historical.length + 1, { A: 22, B: 18, C: 14, D: 44, E: 14, F: 28, G: 18, H: 18, I: 48, J: 32 });
  sheet.getRange(`A2:J${historical.length + 1}`).format = { fill: COLORS.history, wrapText: true, verticalAlignment: "top" };
  sheet.getRange(`E2:E${historical.length + 1}`).format.numberFormat = "#,##0";
}

const relationHeaders = ["Name", "国家/地区", "地域依据", "平台", "账号/主页", "Followers", "TG", "TG Followers", "账户类型", "等级", "Comments", "语种", "最近一条宣传该交易所的内容链接", "creatorKey"];
for (const { exchange, sheetName } of exchangeSheets) {
  const sheet = workbook.worksheets.add(sheetName);
  sheet.getRange("A1:N1").values = [relationHeaders];
  const rows = formalRelations.filter((row) => row.exchange === exchange).sort((a, b) => {
    const followerDifference = numericFollowers(b, masterByKey.get(b.creatorKey) || {}) - numericFollowers(a, masterByKey.get(a.creatorKey) || {});
    return followerDifference || String(a.creatorKey || "").localeCompare(String(b.creatorKey || ""));
  });
  if (rows.length) sheet.getRange(`A2:N${rows.length + 1}`).values = rows.map((relation) => {
    const creator = masterByKey.get(relation.creatorKey) || {};
    return [creator.name || relation.name || "", creator.country || relation.country || "", creator.geoEvidence || relation.geoEvidence || "", relation.platform || creator.platform || "", relation.profileUrl || creator.profileUrl || "", numericFollowers(relation, creator), creator.tg || "", creator.tgFollowers == null ? "" : Number(creator.tgFollowers), creator.accountType || relation.accountType || "", creator.grade || relation.grade || "", `${relation.postDate || ""}｜${exchange}｜${relation.evidenceType || "平台推广"}；${relation.evidenceSummary || ""}`, creator.language || creator.lang || relation.language || relation.lang || "", relation.postUrl || "", relation.creatorKey || ""];
  });
  rows.forEach((relation, index) => {
    const excelRow = index + 2;
    const creator = masterByKey.get(relation.creatorKey) || {};
    if (relation.profileUrl || creator.profileUrl) sheet.getRange(`E${excelRow}`).formulas = [[hyperlink(relation.profileUrl || creator.profileUrl)]];
    if (creator.tg) sheet.getRange(`G${excelRow}`).formulas = [[hyperlink(creator.tg)]];
    if (relation.postUrl) sheet.getRange(`M${excelRow}`).formulas = [[hyperlink(relation.postUrl)]];
  });
  styleSheet(sheet, "N", rows.length + 1, { A: 22, B: 18, C: 36, D: 14, E: 42, F: 14, G: 32, H: 14, I: 20, J: 12, K: 52, L: 14, M: 48, N: 32 });
  if (rows.length) sheet.getRange(`F2:H${rows.length + 1}`).format.numberFormat = "#,##0";
  rows.forEach((row, i) => applyGradeFill(sheet, i + 2, "N", masterByKey.get(row.creatorKey) || row));
}

await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
const originalConsoleLog = console.log;
try {
  console.log = () => {};
  const xlsx = await SpreadsheetFile.exportXlsx(workbook);
  await xlsx.save(path.resolve(output));
} finally {
  console.log = originalConsoleLog;
}
console.log(JSON.stringify({ output: path.resolve(output), sheets: workbook.worksheets.items.map((sheet) => sheet.name), formalCreators: formal.length, historicalCreators: historical.length, relations: formalRelations.length, targetCreators, shortfall }, null, 2));
