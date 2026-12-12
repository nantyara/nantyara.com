import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { liveCandidates, scheduleExpiry } from './schedule-display.ts';

test('only an explicit end can keep a live active beyond midnight in Japan', () => {
  const date = '2027-01-03 15:45:00 +0900';
  const end = '2027-01-03 22:00:00 +0900';
  assert.equal(scheduleExpiry({ date, end }), Date.parse(end));
  assert.equal(scheduleExpiry({ date }), Date.parse('2027-01-04T00:00:00+09:00'));
  assert.equal(scheduleExpiry({ date: '2027-01-03 08:00:00 +0900' }), Date.parse('2027-01-03T20:00:00+09:00'));
  const overnight = '2027-01-04 05:00:00 +0900';
  assert.equal(scheduleExpiry({ date, end: overnight }), Date.parse(overnight));
});

test('the sixth live is still selectable after five events have ended', () => {
  const events = Array.from({ length: 6 }, (_, i) => ({
    date: `2027-01-0${i + 1} 15:45:00 +0900`, slug: String(i), title: 'test', site: 'venue',
  }));
  const candidates = liveCandidates(events);
  assert.equal(candidates.find(ev => ev.expires > Date.parse('2027-01-06T12:00:00+09:00'))?.sl, '5');
});

test('archive retries HTTP, JSON and schema failures and caches only successful loads', async () => {
  const page = readFileSync(new URL('../pages/index.astro', import.meta.url), 'utf8');
  const loader = page.slice(page.indexOf('let allEvents ='), page.indexOf('const monthPartsFmt', page.indexOf('let allEvents =')));
  const responses = [new Response('[]', { status: 503 }), new Response('{'), new Response('{}'), new Response('[1]')];
  const load = runInNewContext(loader + '\nensureAllEventsLoaded', { fetch: async () => responses.shift() });
  for (let i = 0; i < 3; i++) assert.equal(await load(), null);
  assert.deepEqual(await Promise.all([load(), load()]), [[1], [1]]);
  assert.deepEqual(await load(), [1]);
});
