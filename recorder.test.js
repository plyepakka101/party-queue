import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecordingFilename, formatRecElapsed, pickRecorderMimeType } from './lib/recorder.js';

test('picks best supported recording mime type and extension', () => {
  assert.deepEqual(
    pickRecorderMimeType((m) => m === 'audio/mp4'),
    { mime: 'audio/mp4', ext: 'm4a' },
  );
  assert.deepEqual(
    pickRecorderMimeType(() => false),
    { mime: '', ext: 'webm' },
  );
});

test('formats elapsed recording time and safe filenames', () => {
  assert.equal(formatRecElapsed(0), '0:00');
  assert.equal(formatRecElapsed(75), '1:15');
  assert.equal(buildRecordingFilename('Bodyslam: แสงสุดท้าย / Live', 'webm'), 'party-queue-Bodyslam-แสงสุดท้าย-Live.webm');
  assert.equal(buildRecordingFilename('', 'm4a'), 'party-queue-recording.m4a');
});
