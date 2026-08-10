import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { auditCandidates } from '../scripts/audit_candidates.mjs';

const SCRIPT = new URL('../scripts/audit_candidates.mjs', import.meta.url).pathname;

function run(input, ...args) {
  const dir = mkdtempSync(join(tmpdir(), 'audit-candidates-'));
  const file = join(dir, 'candidates.json');
  try {
    writeFileSync(file, JSON.stringify(input));
    const result = spawnSync(process.execPath, [SCRIPT, file, '--as-of', '2026-08-10', ...args], {
      encoding: 'utf8',
    });
    assert.equal(result.stdout.trim().startsWith('{'), true, result.stderr || result.stdout);
    return { ...result, report: JSON.parse(result.stdout) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const brief = {
  threshold: 500,
  start: '2026-01-01',
  end: '2026-08-10',
  cryptoActiveDays: 120,
  platforms: ['X', 'Telegram', 'YouTube', 'Instagram'],
  accountTypes: ['personal', 'employee', 'ama', 'community'],
  grades: ['A', 'B', 'C'],
  statuses: ['approved'],
  exchanges: ['AlphaEx', 'BetaEx'],
};

function creator(overrides = {}) {
  return {
    creatorKey: 'youtube:UCvalid',
    name: 'Valid Creator',
    platform: 'YouTube',
    profileUrl: 'https://www.youtube.com/channel/UCvalid',
    profileHandle: '@validcreator',
    channelId: 'UCvalid',
    followers: 501,
    accountType: 'personal',
    grade: 'B',
    status: 'approved',
    isCross: false,
    languageMarket: 'Spanish-speaking Latin America',
    cryptoLastActiveDate: '2026-07-01',
    ...overrides,
  };
}

function relation(overrides = {}) {
  return {
    creatorKey: 'youtube:UCvalid',
    exchange: 'AlphaEx',
    platform: 'YouTube',
    profileUrl: 'https://www.youtube.com/channel/UCvalid',
    postUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
    postDate: '2026-07-02',
    evidenceAuthor: '@validcreator',
    channelId: 'UCvalid',
    isPromotional: true,
    isCross: false,
    ...overrides,
  };
}

function errorsFor(report, key) {
  return report.errors.filter((entry) => entry.creatorKey === key || entry.relationKey === key);
}

test('accepts a YouTube embedded-description promotion and reports counts', () => {
  const { status, report } = run({ brief, creators: [creator()], relations: [relation()] });
  assert.equal(status, 0);
  assert.deepEqual(report.errors, []);
  assert.equal(report.counts.byGrade.B, 1);
  assert.equal(report.counts.byPlatform.YouTube, 1);
  assert.equal(report.counts.byExchange.AlphaEx, 1);
  assert.equal(report.formalUniqueCreators, 1);
  assert.equal(report.historicalCreators, 0);
  assert.equal(report.relations, 1);
  assert.equal(report.crossIdentities, 0);
  assert.equal(report.shortfall, null);
});

test('rejects a non-status X evidence URL', () => {
  const x = creator({ creatorKey: 'x:alice', platform: 'X', profileUrl: 'https://x.com/alice', profileHandle: '@alice', channelId: undefined });
  const rel = relation({ creatorKey: 'x:alice', platform: 'X', profileUrl: x.profileUrl, postUrl: 'https://x.com/alice', evidenceAuthor: '@alice', channelId: undefined });
  const { status, report } = run({ brief, creators: [x], relations: [rel] });
  assert.notEqual(status, 0);
  assert.match(errorsFor(report, 'x:alice').map((e) => e.message).join(' '), /status|evidence URL/i);
});

test('accepts a Telegram /s/ permanent message link', () => {
  const tg = creator({ creatorKey: 'telegram:alpha_calls', platform: 'Telegram', profileUrl: 'https://t.me/alpha_calls', profileHandle: 'alpha_calls', channelId: undefined, accountType: 'community' });
  const rel = relation({ creatorKey: tg.creatorKey, platform: 'Telegram', profileUrl: tg.profileUrl, postUrl: 'https://t.me/s/alpha_calls/123', evidenceAuthor: 'alpha_calls', channelId: undefined });
  const { status, report } = run({ brief, creators: [tg], relations: [rel] });
  assert.equal(status, 0, JSON.stringify(report.errors));
});

test('blocks project accounts and negative/non-promotional evidence', () => {
  const project = creator({ creatorKey: 'youtube:project', channelId: 'project', profileUrl: 'https://youtube.com/channel/project', isProject: true });
  const negative = creator({ creatorKey: 'youtube:negative', channelId: 'negative', profileUrl: 'https://youtube.com/channel/negative' });
  const relations = [
    relation({ creatorKey: project.creatorKey, profileUrl: project.profileUrl, channelId: 'project', postUrl: 'https://youtu.be/abcdefghijk' }),
    relation({ creatorKey: negative.creatorKey, profileUrl: negative.profileUrl, channelId: 'negative', postUrl: 'https://youtube.com/shorts/bcdefghijkl', isPromotional: false }),
  ];
  const { status, report } = run({ brief, creators: [project, negative], relations });
  assert.notEqual(status, 0);
  assert.match(report.errors.map((e) => e.message).join(' '), /project|promotional/i);

  const negativeOnly = run({ brief, creators: [creator()], relations: [relation({ isNegative: true })] });
  assert.notEqual(negativeOnly.status, 0);
  assert.match(negativeOnly.report.errors.map((e) => e.message).join(' '), /negative/i);
});

test('requires followers to be strictly greater than 500', () => {
  const exact = creator({ followers: 500 });
  const { status, report } = run({ brief, creators: [exact], relations: [relation()] });
  assert.notEqual(status, 0);
  assert.match(report.errors.map((e) => e.message).join(' '), /followers|threshold/i);
});

test('rejects crypto activity older than cryptoActiveDays relative to --as-of', () => {
  const stale = creator({ cryptoLastActiveDate: '2026-04-01' });
  const { status, report } = run({ brief, creators: [stale], relations: [relation()] });
  assert.notEqual(status, 0);
  assert.match(report.errors.map((e) => e.message).join(' '), /crypto.*activ|stale/i);
});

test('detects duplicate creator keys and duplicate exchange/platform/profile relations', () => {
  const first = creator();
  const second = creator({ name: 'Duplicate' });
  const r1 = relation();
  const r2 = relation({ postUrl: 'https://youtube.com/live/cdefghijklm' });
  const { status, report } = run({ brief, creators: [first, second], relations: [r1, r2] });
  assert.notEqual(status, 0);
  const messages = report.errors.map((e) => e.message).join(' ');
  assert.match(messages, /duplicate creatorKey/i);
  assert.match(messages, /duplicate.*exchange.*platform.*profile/i);
});

test('allows grade C only for language-market geography and rejects explicit Spain/Portugal', () => {
  const allowed = creator({ creatorKey: 'youtube:latam', channelId: 'latam', profileUrl: 'https://youtube.com/channel/latam', grade: 'C', languageMarket: 'Spanish-speaking Latin America' });
  const blocked = creator({ creatorKey: 'youtube:spain', channelId: 'spain', profileUrl: 'https://youtube.com/channel/spain', grade: 'C', languageMarket: 'Spain' });
  const { status, report } = run({ brief, creators: [allowed, blocked], relations: [
    relation({ creatorKey: allowed.creatorKey, profileUrl: allowed.profileUrl, channelId: 'latam' }),
    relation({ creatorKey: blocked.creatorKey, profileUrl: blocked.profileUrl, channelId: 'spain', postUrl: 'https://youtube.com/watch?v=bcdefghijkl' }),
  ] });
  assert.notEqual(status, 0);
  assert.equal(errorsFor(report, allowed.creatorKey).length, 0);
  assert.match(errorsFor(report, blocked.creatorKey).map((e) => e.message).join(' '), /Spain|Portugal|geograph/i);
  assert.equal(report.counts.byGrade.C, 1);
});

test('preserves invalid historical creators with preserveReason but excludes them from formal counts', () => {
  const old = creator({ creatorKey: 'x:legacy', platform: 'X', profileUrl: 'https://x.com/legacy', profileHandle: '@legacy', followers: 10, cryptoLastActiveDate: '2020-01-01', grade: 'C', status: 'archived', preserveReason: 'Accepted baseline row' });
  const historicalRelation = relation({ creatorKey: old.creatorKey, platform: 'X', profileUrl: old.profileUrl, postUrl: 'https://x.com/legacy/status/123', postDate: '2020-01-01', evidenceAuthor: '@legacy', channelId: undefined });
  const { status, report } = run({ brief, creators: [creator()], relations: [relation()], historical: { creators: [old], relations: [historicalRelation] } });
  assert.equal(status, 0, JSON.stringify(report.errors));
  assert.equal(report.formalUniqueCreators, 1);
  assert.equal(report.historicalCreators, 1);
  assert.equal(report.relations, 1);
  assert.ok(report.warnings.length > 0);

  const missingReason = { ...old };
  delete missingReason.preserveReason;
  const failed = run({ brief, creators: [], relations: [], historical: { creators: [missingReason], relations: [historicalRelation] } });
  assert.notEqual(failed.status, 0);
  assert.match(failed.report.errors.map((e) => e.message).join(' '), /preserveReason/i);
});

test('requires isCross to match distinct valid exchanges and ignores historical relations', () => {
  const cross = creator({ isCross: true });
  const mismatch = run({ brief, creators: [cross], relations: [relation()], historical: {
    creators: [creator({ creatorKey: 'youtube:old-cross', channelId: 'old-cross', profileUrl: 'https://youtube.com/channel/old-cross', preserveReason: 'baseline' })],
    relations: [relation({ creatorKey: cross.creatorKey, exchange: 'BetaEx', postDate: '2020-01-01', postUrl: 'https://youtu.be/bcdefghijkl' })],
  } });
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.report.errors.map((e) => e.message).join(' '), /isCross|cross/i);

  const valid = run({ brief, creators: [cross], relations: [
    relation({ isCross: true }),
    relation({ exchange: 'BetaEx', postUrl: 'https://youtu.be/bcdefghijkl', isCross: true }),
  ] });
  assert.equal(valid.status, 0, JSON.stringify(valid.report.errors));
  assert.equal(valid.report.crossIdentities, 1);
});

test('supports master alias, CLI brief overrides, and --help', () => {
  const report = run({ brief: { ...brief, threshold: 9999 }, master: [creator()], relations: [relation()] }, '--threshold', '500').report;
  assert.deepEqual(report.errors, []);
  const help = execFileSync(process.execPath, [SCRIPT, '--help'], { encoding: 'utf8' });
  assert.match(help, /Usage:/);
  assert.match(help, /--as-of/);
});

test('accepts legacy arrays and enforces author matches and blocked flags', () => {
  const legacy = {
    name: 'Alice', creatorKey: 'x:alice', platform: 'X', profileUrl: 'https://x.com/alice',
    profileHandle: '@alice', followers: 900, accountType: 'personal', comments: 'promo', lang: 'English',
    exchange: 'AlphaEx', postDate: '2026-07-01', postUrl: 'https://x.com/alice/status/123',
    cryptoLastActiveDate: '2026-07-01', grade: 'B', status: 'approved', evidenceAuthor: '@alice',
    isPromotional: true, isCross: false, country: 'Mexico',
  };
  assert.equal(run([legacy], '--start', '2026-01-01', '--end', '2026-08-10', '--crypto-active-days', '120').status, 0);

  const mismatch = run([{ ...legacy, evidenceAuthor: '@mallory' }]);
  assert.notEqual(mismatch.status, 0);
  assert.match(mismatch.report.errors.map((e) => e.message).join(' '), /author|handle/i);

  const profileHandleMismatch = { ...legacy, profileHandle: '@mallory' };
  delete profileHandleMismatch.evidenceAuthor;
  const badHandle = run([profileHandleMismatch]);
  assert.notEqual(badHandle.status, 0);
  assert.match(badHandle.report.errors.map((e) => e.message).join(' '), /author|handle/i);

  const blocked = run([{ ...legacy, isMedia: true }]);
  assert.notEqual(blocked.status, 0);
  assert.match(blocked.report.errors.map((e) => e.message).join(' '), /media/i);
});

test('accepts canonical Instagram username-path evidence with a separate matching author', () => {
  const ig = creator({ creatorKey: 'instagram:ana', platform: 'Instagram', profileUrl: 'https://instagram.com/ana.crypto', profileHandle: '@ana.crypto', channelId: undefined });
  const promo = relation({ creatorKey: ig.creatorKey, platform: 'Instagram', profileUrl: ig.profileUrl, postUrl: 'https://instagram.com/ana.crypto/reel/AbC123', evidenceAuthor: '@ana.crypto', channelId: undefined });
  const { status, report } = run({ brief, creators: [ig], relations: [promo] });
  assert.equal(status, 0, JSON.stringify(report.errors));
});

test('rejects a supplied YouTube channelId that disagrees with a channel profile URL', () => {
  const yt = creator({ channelId: 'UCwrong' });
  const promo = relation({ channelId: 'UCwrong' });
  const { status, report } = run({ brief, creators: [yt], relations: [promo] });
  assert.notEqual(status, 0);
  assert.match(report.errors.map((e) => e.message).join(' '), /channelId/i);
});

test('historical key arrays exclude their relations from formal validation and counts', () => {
  const old = creator({ creatorKey: 'x:old', platform: 'X', profileUrl: 'https://x.com/old', profileHandle: '@old', channelId: undefined, followers: 10, status: 'archived', grade: 'C', cryptoLastActiveDate: '2020-01-01', preserveReason: 'accepted baseline' });
  const oldRelation = relation({ creatorKey: old.creatorKey, platform: 'X', profileUrl: old.profileUrl, postUrl: 'https://x.com/old/status/123', postDate: '2020-01-01', evidenceAuthor: '@old', channelId: undefined });
  const { status, report } = run({ brief, master: [creator(), old], relations: [relation(), oldRelation], historical: [old.creatorKey] });
  assert.equal(status, 0, JSON.stringify(report.errors));
  assert.equal(report.formalUniqueCreators, 1);
  assert.equal(report.historicalCreators, 1);
  assert.equal(report.relations, 1);
  assert.match(report.warnings.map((e) => e.message).join(' '), /historical relation/i);
});

test('blocks creator isNegative even when its relation is promotional', () => {
  const result = run({ brief, creators: [creator({ isNegative: true })], relations: [relation()] });
  assert.notEqual(result.status, 0);
  assert.match(result.report.errors.map((e) => e.message).join(' '), /negative/i);
});

test('rejects non-canonical evidence URL credentials, ports, queries, and fragments', () => {
  const invalidUrls = [
    'https://alice:secret@x.com/alice/status/123',
    'https://x.com:444/alice/status/123',
    'https://x.com/alice/status/123?tracking=1',
    'https://x.com/alice/status/123#reply',
  ];
  for (const postUrl of invalidUrls) {
    const x = creator({ creatorKey: 'x:alice', platform: 'X', profileUrl: 'https://x.com/alice', profileHandle: '@alice', channelId: undefined });
    const promo = relation({ creatorKey: x.creatorKey, platform: 'X', profileUrl: x.profileUrl, postUrl, evidenceAuthor: '@alice', channelId: undefined });
    const result = run({ brief, creators: [x], relations: [promo] });
    assert.notEqual(result.status, 0, postUrl);
  }

  for (const postUrl of [
    'https://youtube.com/watch?v=abcdefghijk&utm_source=x',
    'https://youtube.com/watch?v=abcdefghijk#comments',
    'https://youtu.be/abcdefghijk?si=tracking',
  ]) {
    const result = run({ brief, creators: [creator()], relations: [relation({ postUrl })] });
    assert.notEqual(result.status, 0, postUrl);
  }
});

test('requires isCross on every formal creator and relation', () => {
  const noCreatorFlag = creator();
  delete noCreatorFlag.isCross;
  const missingCreator = run({ brief, creators: [noCreatorFlag], relations: [relation()] });
  assert.notEqual(missingCreator.status, 0);
  assert.match(missingCreator.report.errors.map((e) => e.message).join(' '), /missing isCross/i);

  const noRelationFlag = relation();
  delete noRelationFlag.isCross;
  const missingRelation = run({ brief, creators: [creator()], relations: [noRelationFlag] });
  assert.notEqual(missingRelation.status, 0);
  assert.match(missingRelation.report.errors.map((e) => e.message).join(' '), /missing isCross/i);

  const nonBoolean = run({ brief, creators: [creator({ isCross: null })], relations: [relation({ isCross: '' })] });
  assert.notEqual(nonBoolean.status, 0);
  assert.match(nonBoolean.report.errors.map((e) => e.message).join(' '), /boolean isCross/i);
});

test('requires cryptoActiveDays to be a positive finite integer in brief and CLI', () => {
  for (const cryptoActiveDays of [0, -1, 1.5, 'abc']) {
    const result = run({ brief: { ...brief, cryptoActiveDays }, creators: [creator()], relations: [relation()] });
    assert.notEqual(result.status, 0, String(cryptoActiveDays));
    assert.match(result.report.errors.map((e) => e.message).join(' '), /cryptoActiveDays/i);
  }
  const infinite = auditCandidates({ brief: { ...brief, cryptoActiveDays: Infinity }, creators: [creator()], relations: [relation()] }, { asOf: '2026-08-10' });
  assert.equal(infinite.ok, false);
  assert.match(infinite.errors.map((e) => e.message).join(' '), /cryptoActiveDays/i);

  for (const value of ['0', '-1', '1.5', 'abc']) {
    const dir = mkdtempSync(join(tmpdir(), 'audit-candidates-cli-'));
    const file = join(dir, 'candidates.json');
    try {
      writeFileSync(file, JSON.stringify({ brief, creators: [creator()], relations: [relation()] }));
      const result = spawnSync(process.execPath, [SCRIPT, file, '--crypto-active-days', value], { encoding: 'utf8' });
      assert.equal(result.status, 2, value);
      assert.match(result.stderr, /cryptoActiveDays|crypto-active-days/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('duplicate creator keys do not inflate formal counts or reduce shortfall', () => {
  const one = creator();
  const duplicate = creator({ name: 'Duplicate' });
  const result = run({ brief: { ...brief, targetCreators: 2 }, creators: [one, duplicate], relations: [relation()] });
  assert.notEqual(result.status, 0);
  assert.equal(result.report.formalUniqueCreators, 1);
  assert.equal(result.report.counts.byGrade.B, 1);
  assert.equal(result.report.shortfall, 1);
});

test('grade C accepts language-market signals but rejects a generic audience', () => {
  for (const languageMarket of ['Latin America', 'Spanish market', 'Portuguese-speaking market']) {
    const result = run({ brief, creators: [creator({ grade: 'C', languageMarket })], relations: [relation()] });
    assert.equal(result.status, 0, `${languageMarket}: ${JSON.stringify(result.report.errors)}`);
  }
  const generic = run({ brief, creators: [creator({ grade: 'C', languageMarket: 'crypto audience' })], relations: [relation()] });
  assert.notEqual(generic.status, 0);
  assert.match(generic.report.errors.map((e) => e.message).join(' '), /language-market|geograph/i);
});

test('supplied YouTube evidenceAuthor without a profile handle needs matching channelId evidence', () => {
  const yt = creator();
  delete yt.profileHandle;
  const unverifiable = relation({ channelId: undefined });
  const failed = run({ brief, creators: [yt], relations: [unverifiable] });
  assert.notEqual(failed.status, 0);
  assert.match(failed.report.errors.map((e) => e.message).join(' '), /author.*unverifiable|channelId/i);

  const verified = run({ brief, creators: [yt], relations: [relation({ channelId: 'UCvalid' })] });
  assert.equal(verified.status, 0, JSON.stringify(verified.report.errors));
});

test('explicit empty allow-lists remain empty', () => {
  const result = run({ brief: { ...brief, platforms: [], accountTypes: [], grades: [], statuses: [] }, creators: [creator()], relations: [relation()] });
  assert.notEqual(result.status, 0);
  const messages = result.report.errors.map((e) => e.message).join(' ');
  assert.match(messages, /platform/i);
  assert.match(messages, /accountType/i);
  assert.match(messages, /grade/i);
  assert.match(messages, /status/i);
});

test('validates API threshold and targetCreators without misleading shortfall', () => {
  for (const threshold of [-1, '500', null]) {
    const result = run({ brief: { ...brief, threshold }, creators: [creator()], relations: [relation()] });
    assert.notEqual(result.status, 0, `threshold ${threshold}`);
    assert.match(result.report.errors.map((e) => e.message).join(' '), /threshold/i);
  }
  const infiniteThreshold = auditCandidates({ brief: { ...brief, threshold: Infinity }, creators: [creator()], relations: [relation()] }, { asOf: '2026-08-10' });
  assert.equal(infiniteThreshold.ok, false);
  assert.match(infiniteThreshold.errors.map((e) => e.message).join(' '), /threshold/i);

  const zeroThreshold = run({ brief: { ...brief, threshold: 0 }, creators: [creator()], relations: [relation()] });
  assert.equal(zeroThreshold.status, 0, JSON.stringify(zeroThreshold.report.errors));

  const unlimited = run({ brief: { ...brief, targetCreators: null }, creators: [creator()], relations: [relation()] });
  assert.equal(unlimited.status, 0);
  assert.equal(unlimited.report.shortfall, null);

  for (const targetCreators of [0, -1, 1.5, '2']) {
    const result = run({ brief: { ...brief, targetCreators }, creators: [creator()], relations: [relation()] });
    assert.notEqual(result.status, 0, `targetCreators ${targetCreators}`);
    assert.match(result.report.errors.map((e) => e.message).join(' '), /targetCreators/i);
    assert.equal(result.report.shortfall, null);
  }
  const infiniteTarget = auditCandidates({ brief: { ...brief, targetCreators: Infinity }, creators: [creator()], relations: [relation()] }, { asOf: '2026-08-10' });
  assert.equal(infiniteTarget.ok, false);
  assert.equal(infiniteTarget.shortfall, null);
});

test('excludes creators and relations failing isCross checks from formal counts', () => {
  const missingCreator = creator();
  delete missingCreator.isCross;
  const noCreatorFlag = run({ brief, creators: [missingCreator], relations: [relation()] });
  assert.equal(noCreatorFlag.report.formalUniqueCreators, 0);
  assert.equal(noCreatorFlag.report.relations, 0);
  assert.deepEqual(noCreatorFlag.report.counts.byExchange, {});

  const cross = creator({ isCross: true });
  const partlyWrong = run({ brief, creators: [cross], relations: [
    relation({ exchange: 'AlphaEx', isCross: true }),
    relation({ exchange: 'BetaEx', postUrl: 'https://youtu.be/bcdefghijkl', isCross: false }),
  ] });
  assert.notEqual(partlyWrong.status, 0);
  assert.equal(partlyWrong.report.formalUniqueCreators, 1);
  assert.equal(partlyWrong.report.relations, 1);
  assert.deepEqual(partlyWrong.report.counts.byExchange, { AlphaEx: 1 });
  assert.equal(partlyWrong.report.crossIdentities, 0);
});

test('blocks relation negative alias', () => {
  const result = run({ brief, creators: [creator()], relations: [relation({ negative: true })] });
  assert.notEqual(result.status, 0);
  assert.match(result.report.errors.map((e) => e.message).join(' '), /negative/i);
});

test('requires YouTube author verification and accepts either supported proof path', () => {
  const channelCreator = creator();
  const noProof = relation();
  delete noProof.evidenceAuthor;
  delete noProof.channelId;
  const omitted = run({ brief, creators: [channelCreator], relations: [noProof] });
  assert.notEqual(omitted.status, 0);
  assert.match(omitted.report.errors.map((e) => e.message).join(' '), /author.*verif|channelId/i);

  const handleCreator = creator({ creatorKey: 'youtube:@validcreator', profileUrl: 'https://youtube.com/@validcreator', channelId: undefined, profileHandle: '@validcreator' });
  const handleProof = relation({ creatorKey: handleCreator.creatorKey, profileUrl: handleCreator.profileUrl, channelId: undefined, evidenceAuthor: '@validcreator', profileHandle: '@validcreator' });
  const accepted = run({ brief, creators: [handleCreator], relations: [handleProof] });
  assert.equal(accepted.status, 0, JSON.stringify(accepted.report.errors));

  const unrelatedChannel = { ...handleProof, channelId: 'UCunrelated' };
  delete unrelatedChannel.evidenceAuthor;
  const unmatchable = run({ brief, creators: [handleCreator], relations: [unrelatedChannel] });
  assert.notEqual(unmatchable.status, 0);
  assert.match(unmatchable.report.errors.map((e) => e.message).join(' '), /author.*verif|channelId/i);
});

test('compares YouTube channel IDs case-sensitively', () => {
  const mixed = creator({ creatorKey: 'youtube:UCAbC', profileUrl: 'https://youtube.com/channel/UCAbC', channelId: 'UCAbC' });
  const wrongCase = relation({ creatorKey: mixed.creatorKey, profileUrl: mixed.profileUrl, channelId: 'UCabc' });
  const result = run({ brief, creators: [mixed], relations: [wrongCase] });
  assert.notEqual(result.status, 0);
  assert.match(result.report.errors.map((e) => e.message).join(' '), /channelId/i);
});

test('requires A and B creators to have geography or valid language-market evidence', () => {
  for (const grade of ['A', 'B']) {
    const blank = creator({ grade, languageMarket: undefined, country: undefined, region: undefined, geoEvidence: undefined });
    const result = run({ brief, creators: [blank], relations: [relation()] });
    assert.notEqual(result.status, 0, grade);
    assert.match(result.report.errors.map((e) => e.message).join(' '), /geograph|language-market/i);
  }

  const country = run({ brief, creators: [creator({ languageMarket: undefined, country: 'Mexico' })], relations: [relation()] });
  assert.equal(country.status, 0, JSON.stringify(country.report.errors));
  const generic = run({ brief, creators: [creator({ languageMarket: 'crypto audience' })], relations: [relation()] });
  assert.notEqual(generic.status, 0);
});
