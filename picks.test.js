import test from 'node:test';
import assert from 'node:assert/strict';
import { QUICK_PICKS, pushRecentSearch } from './lib/picks.js';

test('provides curated unique quick picks', () => {
  assert.ok(QUICK_PICKS.length >= 8);
  assert.equal(new Set(QUICK_PICKS).size, QUICK_PICKS.length);
});

test('maintains deduplicated recent searches and ignores URLs', () => {
  let list = [];
  list = pushRecentSearch(list, 'Bodyslam');
  list = pushRecentSearch(list, 'COCKTAIL');
  list = pushRecentSearch(list, 'bodyslam');
  assert.deepEqual(list, ['bodyslam', 'COCKTAIL']);

  list = pushRecentSearch(list, 'https://youtu.be/abcdefghijk');
  assert.deepEqual(list, ['bodyslam', 'COCKTAIL']);

  list = pushRecentSearch(['a', 'b', 'c', 'd', 'e'], 'f', 5);
  assert.deepEqual(list, ['f', 'a', 'b', 'c', 'd']);
});
