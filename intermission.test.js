import test from 'node:test';
import assert from 'node:assert/strict';
import { intermissionBadge, normalizeIntermission } from './lib/intermission.js';

test('normalizes intermission seconds including Start-in-Pause (-1)', () => {
  assert.equal(normalizeIntermission(0), 0);
  assert.equal(normalizeIntermission(8), 8);
  assert.equal(normalizeIntermission(99), 30);
  assert.equal(normalizeIntermission(-5), -1);
  assert.equal(normalizeIntermission('bad'), 0);
});

test('formats intermission status badge', () => {
  assert.equal(intermissionBadge(0), '');
  assert.equal(intermissionBadge(5), '⏳ พักคั่น 5 วิ');
  assert.equal(intermissionBadge(-1), '⏸ รอกดพร้อมก่อนเริ่ม');
});
