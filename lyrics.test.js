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
