'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const q = require('../quinta.js');

test('Every count from 1 to 1000, for sizes 2–5, reaches the second item', () => {
  for (let size = 2; size <= 5; size++) {
    for (let n = 1; n <= 1000; n++) {
      const c = q.cueFor(n, size);
      assert(c >= 0 && c <= 3);
      let position = c < 2 ? 0 : size - 1, direction = c < 2 ? 1 : -1;
      for (let k = 0; k < n - (c === 0 || c === 3 ? 1 : 0); k++) {
        if (position === 0) direction = 1;
        if (position === size - 1) direction = -1;
        position += direction;
      }
      assert.equal(position, 1, JSON.stringify({ n, size, c }));
    }
  }
});

test('Cue uses integer magnitude and exact long digit strings', () => {
  assert.equal(q.cueFor(-19.97, 5), q.cueFor(19, 5));
  assert.equal(q.cueFor('123456789012345678901', 5), q.cueFor(5, 5));
  assert.equal(q.cueFor(NaN, 5), null);
});
test('Numeric targets, words, accents and cards', () => {
  assert.equal(q.normalizeTarget('0001089').digits, '1089');
  assert.equal(q.normalizeTarget('BRASIL').digits, '21801190912');
  assert.equal(q.normalizeTarget('São').digits, '190115');
  assert.equal(q.normalizeTarget('CARTA AE').digits, '7');
  assert.equal(q.normalizeTarget('CARD AS').digits, '7');
  assert.equal(q.normalizeTarget('CARTA 10C').digits, '38');
  assert.equal(q.normalizeTarget('CARTA XX'), null);
});
test('Date formats and delayed time, including midnight', () => {
  const day = new Date(2026, 10, 27, 12, 0, 0);
  assert.equal(q.forceValue({ ...q.defaults, forceType: 'date' }, day), '271126');
  assert.equal(q.forceValue({ ...q.defaults, forceType: 'date', dateFormat: 'mdy' }, day), '112726');
  assert.equal(q.forceValue({ ...q.defaults, forceType: 'time', timeOffset: 10 }, new Date(2026, 10, 27, 23, 59, 55)), '5');
});
test('Simulated alerts keep both digits of each group', () => {
  assert.deepEqual(q.notificationTimes('120049'), ['12 min', '00 min']);
  assert.deepEqual(q.notificationTimes('123'), ['1 min', '23 min']);
  assert.deepEqual(q.notificationTimes('7'), ['7 min', '1 h']);
});
test('Circle recognition accepts both directions but rejects incomplete paths', () => {
  const circle = Array.from({ length: 41 }, (_, i) => ({ x: 100 + 50 * Math.cos(i * Math.PI / 20), y: 100 + 50 * Math.sin(i * Math.PI / 20) }));
  assert(q.isCircle(circle));
  assert(q.isCircle([...circle].reverse()));
  assert(!q.isCircle(circle.slice(0, 21)));
});
