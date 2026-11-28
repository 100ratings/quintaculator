'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script id="native-startup">([\s\S]*?)<\/script>/)[1];
function startup({ native = true, portrait = true, anchor = true } = {}) {
  const classes = new Set(), frames = new Map(), timers = new Map(), listeners = {};
  let next = 0, top = 0;
  const document = {
    documentElement: { classList: { add: c => classes.add(c), remove: c => classes.delete(c) } },
    getElementById: () => anchor ? { getBoundingClientRect: () => ({top}) } : null,
    addEventListener: (name, f) => { listeners[name] = f; }
  };
  vm.runInNewContext(script, {
    window: { __quintaculatorNativeVersion: native ? '1.0.0' : undefined, matchMedia: () => ({ matches: portrait }) },
    document,
    requestAnimationFrame: f => {const id = ++next; frames.set(id,f); return id;},
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: (f,ms) => {assert.equal(ms,350); const id=++next; timers.set(id,f); return id;},
    clearTimeout: id => timers.delete(id)
  });
  const pending = () => classes.has('native-layout-pending');
  return { pending, frames, timers, listeners,
    start: () => listeners.DOMContentLoaded?.(),
    tick(value) { top=value; const ready=[...frames.values()]; frames.clear(); ready.forEach(f=>f()); },
    timeout() { [...timers.values()].forEach(f=>f()); }
  };
}
test('only the IPA is gated before first paint, PWA stays unchanged', () => {
  const web=startup({native:false});
  assert.equal(web.pending(),false);
  assert.deepEqual(Object.keys(web.listeners),[]);
  assert.match(html, /@media \(orientation: portrait\)\s*\{\s*html\.native-layout-pending \.calc \{ visibility: hidden; \}/);
  const native=startup();
  assert.equal(native.pending(),true);
  native.start();
  native.tick(0);
  assert.equal(native.pending(),true);
  native.tick(47);
  assert.equal(native.pending(),true);
  native.tick(47);
  assert.equal(native.pending(),false);
  assert.equal(native.frames.size,0);
  assert.equal(native.timers.size,0);
});
test('a changing safe area does not release until it settles', () => {
  const x=startup();x.start();
  for(const y of [0,44,47,0,47]) {x.tick(y);assert(x.pending());}
  x.tick(47);assert(!x.pending());
});
test('already-correct safe area reveals on the second animation frame', () => {
  const x=startup();x.start();x.tick(59);assert(x.pending());
  x.tick(59);assert(!x.pending());
});
test('zero safe area has a bounded fallback and never stays hidden', () => {
  const x=startup();x.start();x.tick(0);assert(x.pending());
  x.timeout();assert(!x.pending());assert.equal(x.frames.size,0);
});
test('landscape and missing anchor immediately release', () => {
  for(const o of [{portrait:false},{anchor:false}]) {
    const x=startup(o);x.start();x.tick(0);assert(!x.pending());
  }
});
