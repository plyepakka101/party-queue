import test from 'node:test';
import assert from 'node:assert/strict';
import { activeLyricLine, cleanSongTitle, fetchSyncedLyrics, parseLrc } from './lib/lyrics.js';

test('cleans noisy YouTube titles for lyric lookup', () => {
  assert.equal(cleanSongTitle('Bodyslam - แสงสุดท้าย [Official MV] | Genierock'), 'Bodyslam - แสงสุดท้าย');
  assert.equal(cleanSongTitle('COCKTAIL - คู่ชีวิต (Official Audio) คาราโอเกะ'), 'COCKTAIL - คู่ชีวิต');
});

test('parses LRC timestamps and picks active and next lines', () => {
  const lines = parseLrc('[00:10.50]บรรทัดแรก\n[00:15.00][00:30.00]ท่อนฮุค\n');
  assert.equal(lines.length, 3);
  assert.deepEqual(activeLyricLine(lines, 5), { current: '', next: 'บรรทัดแรก' });
  assert.deepEqual(activeLyricLine(lines, 11), { current: 'บรรทัดแรก', next: 'ท่อนฮุค' });
  assert.deepEqual(activeLyricLine(lines, 14.6, 0.5), { current: 'ท่อนฮุค', next: 'ท่อนฮุค' });
});

test('fetches synced lyrics from LRCLIB safely', async () => {
  const fakeFetch = async () => ({
    ok: true,
    async json() {
      return [{ trackName: 'Test', artistName: 'Band', syncedLyrics: '[00:01.00]Hello\n[00:04.00]World' }];
    },
  });
  const res = await fetchSyncedLyrics('Band - Test [Official MV]', fakeFetch);
  assert.equal(res.found, true);
  assert.equal(res.lines.length, 2);
  assert.equal(res.lines[0].text, 'Hello');
});

test('lyricProgress wipes across a line and caps long gaps', async () => {
  const { lyricProgress } = await import('./lib/lyrics.js');
  const lines = parseLrc('[00:10.00]ท่อนแรก\n[00:14.00]ท่อนสอง\n[01:00.00]ท่อนสาม');
  assert.equal(lyricProgress(lines, 5).progress, 0);
  assert.equal(lyricProgress(lines, 5).next, 'ท่อนแรก');
  const mid = lyricProgress(lines, 11.84);
  assert.equal(mid.current, 'ท่อนแรก');
  assert.ok(Math.abs(mid.progress - 0.5) < 0.01);
  // 46s gap before line 3: wipe finishes within 7s instead of crawling
  assert.equal(lyricProgress(lines, 21.5).progress, 1);
  assert.equal(lyricProgress([], 3).progress, 0);
});

test('parses enhanced LRC word timings and wipes word by word', async () => {
  const { lyricProgress } = await import('./lib/lyrics.js');
  const lines = parseLrc('[00:10.00]<00:10.00>ab <00:11.00>cd\n[00:20.00]next');
  assert.equal(lines[0].text, 'ab cd');
  assert.deepEqual(lines[0].words.map((w) => w.time), [10, 11]);
  assert.equal(lyricProgress(lines, 10).progress, 0);
  assert.ok(Math.abs(lyricProgress(lines, 11).progress - 3 / 5) < 0.01);
  assert.equal(lyricProgress(lines, 15).progress, 1);
  assert.equal(lines[1].words, undefined);
});
