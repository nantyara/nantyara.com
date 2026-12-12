import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parse } from 'yaml';
import test from 'node:test';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function writeFixture(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

test('sync-timetree follows pagination and safely serializes external text', () => {
  const root = mkdtempSync(join(tmpdir(), 'nantyara-sync-'));
  const binDir = join(root, 'bin');
  const toolsDir = join(root, 'tools');
  mkdirSync(binDir, { recursive: true });
  mkdirSync(toolsDir, { recursive: true });

  const tool = readFileSync(join(repoRoot, 'tools/sync-timetree'), 'utf8');
  writeFileSync(join(toolsDir, 'sync-timetree'), tool);
  chmodSync(join(toolsDir, 'sync-timetree'), 0o755);

  const firstPage = JSON.stringify({
    paging: { next: true, next_cursor: 'page2' },
    public_events: [{
      id: 'event-id-00000001',
      title: '企画: 夏祭り #1',
      note: '詳細未定',
      link_url: '',
      start_at: Date.parse('2026-07-15T19:00:00+09:00'),
      public_calendar_label: { name: 'ソロ: 特別' },
      images: { cover: [{ url: 'https://example.test/not-an-image.jpg' }] },
    }],
  });
  const secondPage = JSON.stringify({
    paging: { next: false, next_cursor: null },
    public_events: [{
      id: 'event-id-00000002',
      title: '二件目',
      note: '',
      link_url: '',
      start_at: Date.parse('2026-07-16T19:00:00+09:00'),
      public_calendar_label: null,
      images: { cover: [] },
    }],
  });

  const fakeCurl = `#!/bin/bash
out=""
url=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
if [[ "$url" == *not-an-image.jpg ]]; then
  printf 'not an image' > "$out"
elif [[ "$url" == *cursor=page2* ]]; then
  printf '%s' '${secondPage}'
else
  printf '%s' '${firstPage}'
fi
`;
  writeFileSync(join(binDir, 'curl'), fakeCurl);
  chmodSync(join(binDir, 'curl'), 0o755);

  const result = spawnSync('bash', [join(toolsDir, 'sync-timetree'), '--from', '2026-07-01', '--months', '1'], {
    cwd: root,
    env: { ...process.env, PATH: `${binDir}:${process.env.PATH}` },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Total events fetched: 2/);

  const schedules = parse(readFileSync(join(root, 'src/data/schedules/2026-07.yml'), 'utf8'));
  assert.equal(schedules.length, 2);
  assert.equal(schedules[0].title, '企画: 夏祭り #1');
  assert.deepEqual(schedules[0].labels, ['ソロ: 特別']);
  assert.equal('images' in schedules[0], false, 'invalid image responses must not be referenced');
});

test('validate-yaml rejects fields that would crash schedule rendering', () => {
  const root = mkdtempSync(join(tmpdir(), 'nantyara-validation-'));
  writeFixture(join(root, 'src/data/schedules/2026-07.yml'), `- id: event-20260715-test
  slug: 20260715-test
  date: 2026-02-30 19:00:00 +2460
  title: test
  site: test venue
  timetree_id: shared
  labels: not-an-array
- id: second
  timetree_id: shared
`);
  writeFixture(join(root, 'src/data/venues.yml'), '- id: test\n  name: test venue\n');
  writeFixture(join(root, 'src/data/releases.yml'), `- id: release-test
  title: test
  release_date: 2026-07-15
  type: single
  links: ""
  tracks: ""
- id: release-empty-link
  title: empty link
  release_date: 2026-02-29
  type: single
  links:
    - platform: ""
      url: ""
`);

  const result = spawnSync(process.execPath, [join(repoRoot, 'scripts/validate-yaml.js')], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /timetree_id/);
  assert.match(result.stderr, /content/);
  assert.match(result.stderr, /labels/);
  assert.match(result.stderr, /日付形式/);
  assert.match(result.stderr, /linksは配列/);
  assert.match(result.stderr, /tracksは文字列の配列/);
  assert.match(result.stderr, /platformとurl/);
});

test('image validation replaces corrupt JPEGs and rejects extension mismatches', () => {
  const root = mkdtempSync(join(tmpdir(), 'nantyara-images-'));
  const binDir = join(root, 'bin');
  const target = join(root, 'event.jpg');
  mkdirSync(binDir, { recursive: true });
  writeFileSync(target, 'corrupt image');

  const fakeCurl = `#!/bin/bash
out=""
url=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
if [[ "$url" == *valid-jpeg* ]]; then
  cp "$TEST_JPEG" "$out"
else
  cp "$TEST_PNG" "$out"
fi
`;
  writeFileSync(join(binDir, 'curl'), fakeCurl);
  chmodSync(join(binDir, 'curl'), 0o755);

  const tool = join(repoRoot, 'tools/sync-timetree');
  const env = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH}`,
    TEST_JPEG: join(repoRoot, 'public/events/20251220-timetree-15615745.jpg'),
    TEST_PNG: join(repoRoot, 'public/pwa-icons/favicon-32x32.png'),
  };
  const replace = spawnSync('bash', ['-c', 'source "$1"; ensure_image https://example.test/valid-jpeg "$2"', '_', tool, target], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  assert.equal(replace.status, 0, replace.stderr || replace.stdout);
  assert.deepEqual(readFileSync(target), readFileSync(env.TEST_JPEG));

  const rejectTarget = join(root, 'wrong-extension.jpg');
  const reject = spawnSync('bash', ['-c', 'source "$1"; ensure_image https://example.test/png "$2"', '_', tool, rejectTarget], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  assert.notEqual(reject.status, 0);
  assert.equal(existsSync(rejectTarget), false);
});

test('breadcrumbs reserve a full row inside the flex main layout', () => {
  const source = readFileSync(join(repoRoot, 'src/components/Breadcrumbs.astro'), 'utf8');
  assert.match(source, /\.breadcrumbs\s*\{[^}]*flex:\s*0\s+0\s+100%/s);
});

function rescheduleFixture() {
  const root = mkdtempSync(join(tmpdir(), 'nantyara-reschedule-'));
  const tool = join(root, 'tools/sync-timetree');
  writeFixture(tool, readFileSync(join(repoRoot, 'tools/sync-timetree'), 'utf8'));
  const curl = join(root, 'bin/curl');
  writeFixture(curl, '#!/bin/bash\nprintf "%s" "$PAGE"\n');
  chmodSync(curl, 0o755);
  const sync = (date: string, note: string, ...args: string[]) => {
    const event = { id: '1234567890123456789', note, title: 'venue', start_at: Date.parse(date + '+09:00') };
    const result = spawnSync('bash', [tool, '--from', '2026-07-01', '--months', '2', ...args], {
      env: { ...process.env, TZ: 'UTC', PATH: join(root, 'bin') + ':' + process.env.PATH,
        PAGE: JSON.stringify({ public_events: [event] }) }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout + result.stderr;
  };
  const july = join(root, 'src/data/schedules/2026-07.yml');
  const august = join(root, 'src/data/schedules/2026-08.yml');
  const read = (file: string) => parse(readFileSync(file, 'utf8'));
  const run = (date: string, ...args: string[]) => sync(date, '', ...args);
  return { july, august, read, run, sync };
}

test('TimeTree reschedules in JST across months without changing URLs or edited entries', () => {
  const { july, august, read, run } = rescheduleFixture();
  run('2026-07-30T19:00');
  const [original] = read(july);
  assert.equal(original.date, '2026-07-30 19:00:00 +0900');
  const imported = readFileSync(july, 'utf8');
  const manualTime = imported.replace('19:00:00', '21:00:00');
  writeFileSync(july, manualTime);
  assert.match(run('2026-07-30T19:00'), /manual review/);
  assert.equal(readFileSync(july, 'utf8'), manualTime);
  // 旧形式は初回の一致を確認できるまで日時変更を保留する。
  const legacy = imported.replace(/^  timetree_synced_.*\n/gm, '');
  writeFileSync(july, legacy);
  assert.match(run('2026-07-31T20:00'), /manual review/);
  assert.equal(readFileSync(july, 'utf8'), legacy);
  run('2026-07-30T19:00', '--dry-run');
  assert.equal(readFileSync(july, 'utf8'), legacy);
  run('2026-07-30T19:00');
  run('2026-07-31T20:00');
  assert.equal(read(july)[0].date, '2026-07-31 20:00:00 +0900');
  run('2026-08-01T01:00', '--dry-run');
  assert.equal(existsSync(august), false);
  assert.equal(read(july).length, 1);
  run('2026-08-01T01:00');
  run('2026-08-01T01:00');
  assert.equal(existsSync(july), false);
  assert.deepEqual(read(august), [{ ...original, date: '2026-08-01 01:00:00 +0900', timetree_synced_date: '2026-08-01 01:00:00 +0900' }]);
  // 末尾だけ違う19桁のIDを含む移動先でも、既存の予定を残して日付順に並べる。
  writeFixture(july, `- id: other
  slug: other
  title: other
  site: other
  date: 2026-07-31 23:00:00 +0900
  timetree_id: "1234567890123456788"
  content: manual
`);
  run('2026-07-31T18:00');
  assert.deepEqual(read(july).map((e: any) => e.id), [original.id, 'other']);
  run('2026-08-01T01:00');
  assert.deepEqual(read(july).map((e: any) => e.id), ['other']);
  const edited = readFileSync(august, 'utf8').replace('TBD', 'manual');
  writeFileSync(august, edited);
  assert.match(run('2026-07-31T19:00'), /manual review/);
  assert.equal(read(july).length, 1);
  assert.equal(readFileSync(august, 'utf8'), edited);
});

test('TimeTree can reschedule a detailed import independently of later note changes', () => {
  const { july, august, read, sync } = rescheduleFixture();
  sync('2026-08-01T01:00', '初回の詳細');
  sync('2026-07-31T18:00', '延期後の詳細');
  assert.equal(read(july)[0].date, '2026-07-31 18:00:00 +0900');
  assert.equal(read(july)[0].content, '初回の詳細');
  assert.equal(existsSync(august), false);
});
