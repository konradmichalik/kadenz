import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUGGESTED_VIDEOS, parseYouTubeId, pickRate } from '../js/video.js';

const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

test('parseYouTubeId accepts the common link shapes', () => {
  const id = 'U94MF1ZF81o';
  for (const input of [
    id,
    `https://www.youtube.com/watch?v=${id}&t=30s`,
    `youtube.com/watch?v=${id}`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
  ]) assert.equal(parseYouTubeId(input), id, input);
});

test('parseYouTubeId rejects everything else', () => {
  for (const input of ['', null, undefined, 'hallo', 'https://example.com/watch?v=U94MF1ZF81o', 'https://youtu.be/kurz', 'https://www.youtube.com/']) {
    assert.equal(parseYouTubeId(input), null, String(input));
  }
});

test('pickRate follows cadence relative to the reference', () => {
  assert.equal(pickRate(70, 70, RATES), 1);
  assert.equal(pickRate(52, 70, RATES), 0.75);
  assert.equal(pickRate(88, 70, RATES), 1.25);
});

test('pickRate stays within 0.5x to 1.75x and survives an empty rate list', () => {
  assert.equal(pickRate(0, 70, RATES), 0.5);
  assert.equal(pickRate(200, 70, RATES), 1.75);
  assert.equal(pickRate(70, 70, []), 1);
});

test('suggested videos have valid ids and no duplicates', () => {
  const ids = SUGGESTED_VIDEOS.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const v of SUGGESTED_VIDEOS) assert.equal(parseYouTubeId(v.id), v.id);
});

test('start offsets are whole seconds and only set where an intro exists', () => {
  for (const v of SUGGESTED_VIDEOS) {
    if ('start' in v) assert.ok(Number.isInteger(v.start) && v.start > 0, v.id);
  }
  assert.equal(SUGGESTED_VIDEOS.find((v) => v.id === 'U94MF1ZF81o').start, 36);
});
