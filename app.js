(() => {
  'use strict';
  const symbols = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  const precedence = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const maxDigits = 9;
  const baseFont = 64;
  const minScale = 0.75;
  const storageKey = 'quintaculator-history-v1';
  const display = document.getElementById('display');
  const displayText = document.getElementById('displayText');
  const expression = document.getElementById('expr');
  const exprText = document.getElementById('exprText');
  const clearKey = document.getElementById('clearKey');
  const keypad = document.getElementById('keypad');
  const dialog = document.getElementById('historyDialog');
  const historyList = document.getElementById('historyList');

  let terms = []; // Alternating numbers and operators, ending in an operator.
  let entry = null;
  let result = 0;
  let previousExpression = '';
  let repeat = null;
  let replaceEntry = false;
  let typedSinceResult = false;
  let calculations = [];
  let forcedDisplay = null;
  let addon = null;
  let quantityPeek = false;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) calculations = saved.filter(x => x && typeof x.expression === 'string' && Number.isFinite(x.result)).slice(0, 50);
  } catch {}

  function calculate(a, op, b) {
    const value = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? NaN : a / b;
    return Number.isFinite(value) ? Number(value.toPrecision(9)) : NaN;
  }

  function evaluate(tokens) {
    const values = [], ops = [];
    function reduce() {
      const b = values.pop(), a = values.pop();
      values.push(calculate(a, ops.pop(), b));
    }
    for (const token of tokens) {
      if (typeof token === 'number') values.push(token);
      else {
        while (ops.length && precedence[ops.at(-1)] >= precedence[token]) reduce();
        ops.push(token);
      }
    }
    while (ops.length) reduce();
    return values[0];
  }

  function addThousandsSeparators(intPart) {
        return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  // Format a typed entry string exactly as typed (keeps trailing "." / zeros).
  function formatEntry(s) {
    if (s.includes('e')) return s.replace('.', ',').replace('e+', 'e');
    if (!Number.isFinite(Number(s))) return 'Erro';
    let neg = false;
    if (s[0] === '-') { neg = true; s = s.slice(1); }
    const [i, f] = s.split('.');
    let out = addThousandsSeparators(i || '0');
    if (f !== undefined) out += ',' + f;
    return (neg ? '-' : '') + out;
  }

  // Format a computed number the way iOS does (9 significant digits, commas, e-notation when huge).
  function formatNumber(n) {
    if (Number.isNaN(n) || !isFinite(n)) return 'Erro';
    if (Object.is(n, -0)) return '-0';
    const abs = Math.abs(n);
    if (abs !== 0 && (abs >= 1e9 || abs < 1e-8)) {
      let [m, e] = n.toExponential(8).split('e');
      m = m.replace(/\.?0+$/, '');
      return m.replace('.', ',') + 'e' + (e[0] === '+' ? e.slice(1) : e);
    }
    let s = String(Number(n.toPrecision(9)));
    if (s.includes('e')) s = n.toFixed(9).replace(/\.?0+$/, '');
    let neg = false;
    if (s[0] === '-') { neg = true; s = s.slice(1); }
    const [i, f] = s.split('.');
    let out = addThousandsSeparators(i);
    if (f) out += ',' + f;
    return (neg ? '-' : '') + out;
  }

  function formatTerms(tokens) {
    return tokens.map(token => typeof token === 'number' ? formatNumber(token) : symbols[token]).join('');
  }

  function current() {
    return entry !== null ? Number(entry) : terms.length ? terms.at(-2) : result;
  }

  function fit(element, container) {
    element.style.fontSize = '';
    const size = parseFloat(getComputedStyle(element).fontSize) || baseFont;
    const available = container.clientWidth;
    if (element.scrollWidth > available && available > 0) {
      element.style.fontSize = Math.max(size * minScale, size * available / element.scrollWidth).toFixed(2) + 'px';
    }
    container.classList.toggle('clipped', element.scrollWidth > available + 1);
  }

  function render() {
    const pending = terms.length > 0;
    displayText.textContent = pending
      ? formatTerms(terms) + (entry === null ? '' : formatEntry(entry))
      : entry === null ? formatNumber(result) : formatEntry(entry);
    exprText.textContent = pending || entry !== null ? '' : previousExpression;
    if (!pending && entry === null && forcedDisplay !== null) {
      displayText.textContent = addThousandsSeparators(forcedDisplay);
    }
    if (addon?.settings.stealth) {
      if (pending) displayText.textContent = symbols[terms.at(-1)] + (entry === null ? '' : formatEntry(entry));
      exprText.textContent = '';
    }
    if (quantityPeek && addon) displayText.textContent = String(addon.settings.size);
    const canClearEntry = typedSinceResult;
    clearKey.textContent = canClearEntry ? 'C' : 'AC';
    clearKey.setAttribute('aria-label', canClearEntry ? 'Limpar entrada' : 'Limpar tudo');
    fit(displayText, display);
    fit(exprText, expression);
  }

  function reset() {
    forcedDisplay = null;
    terms = [];
    entry = null;
    result = 0;
    previousExpression = '';
    repeat = null;
    replaceEntry = false;
    typedSinceResult = false;
  }

  function digit(key) {
    if (entry === null || replaceEntry) {
      if (!terms.length) reset();
      entry = key === '.' ? '0.' : key;
      replaceEntry = false;
      typedSinceResult = true;
      return;
    }
    if (key === '.') {
      if (!entry.includes('.') && !entry.includes('e')) { entry += '.'; typedSinceResult = true; }
      return;
    }
    if (entry.replace(/[^0-9]/g, '').length >= maxDigits) return;
    if (entry === '0') entry = key;
    else if (entry === '-0') entry = '-' + key;
    else entry += key;
    typedSinceResult = true;
  }

  function operator(op) {
    forcedDisplay = null;
    if (!Number.isFinite(current())) { reset(); return; }
    repeat = null;
    previousExpression = '';
    if (entry === null && terms.length) terms[terms.length - 1] = op;
    else terms.push(current(), op);
    entry = null;
    replaceEntry = false;
  }

  function saveHistory() {
    try { localStorage.setItem(storageKey, JSON.stringify(calculations)); } catch {}
  }

  function record(expr, value, exact = null) {
    if (!Number.isFinite(value)) return;
    calculations.unshift({ expression: expr, result: value, ...(exact === null ? {} : { exact }) });
    calculations = calculations.slice(0, 50);
    saveHistory();
  }

  function equals() {
    const forced = addon?.takeForce() ?? null;
    const wasEntry = entry !== null;
    let historyExpression = '';
    let recordResult = false;
    if (terms.length) {
      const operand = current(), op = terms.at(-1);
      const complete = [...terms, operand];
      previousExpression = formatTerms(complete);
      historyExpression = previousExpression;
      result = evaluate(complete);
      repeat = Number.isFinite(result) ? { op, operand } : null;
      recordResult = true;
      forcedDisplay = null;
    } else if (repeat && entry === null) {
      previousExpression = formatTerms([result, repeat.op, repeat.operand]);
      historyExpression = previousExpression;
      result = calculate(result, repeat.op, repeat.operand);
      recordResult = true;
      if (!Number.isFinite(result)) repeat = null;
      forcedDisplay = null;
    } else {
      result = current();
      previousExpression = '';
      repeat = null;
      historyExpression = wasEntry ? formatEntry(entry) : forcedDisplay ?? formatNumber(result);
      recordResult = wasEntry;
      if (wasEntry) forcedDisplay = null;
    }
    if (forced !== null) {
      forcedDisplay = forced;
      result = Number(forced);
      previousExpression = '';
      repeat = null;
      recordResult = true;
    }
    if (recordResult) record(historyExpression, result, forcedDisplay);
    if (Number.isFinite(result)) addon?.updateCue(forcedDisplay ?? result);
    terms = [];
    entry = null;
    replaceEntry = false;
    typedSinceResult = false;
  }

  function negate() {
    forcedDisplay = null;
    if (entry !== null) entry = entry.startsWith('-') ? entry.slice(1) : '-' + entry;
    else if (terms.length) entry = '-0';
    else if (Number.isFinite(result)) {
      result = Object.is(result, -0) ? 0 : result === 0 ? -0 : -result;
      if (Object.is(result, -0)) entry = '-0';
      previousExpression = '';
      repeat = null;
    }
    replaceEntry = entry !== null && entry.includes('e');
  }

  function percent() {
    forcedDisplay = null;
    const value = current();
    if (!Number.isFinite(value)) return;
    const op = terms.at(-1);
    const base = (op === '+' || op === '-') ? evaluate(terms.slice(0, -1)) : 1;
    const answer = calculate(value / 100, '*', base);
    if (terms.length) {
      entry = String(answer);
      replaceEntry = true;
    } else {
      result = answer;
      entry = null;
      repeat = null;
      previousExpression = '';
    }
  }

  function clear() {
    if (entry !== null && terms.length) {
      entry = null;
      replaceEntry = false;
      typedSinceResult = false;
    } else reset();
  }

  function backspace() {
    repeat = null;
    previousExpression = '';
    replaceEntry = false;
    if (entry === null) {
      if (terms.length) {
        terms.pop();
        entry = String(terms.pop());
        return;
      }
      if (!Number.isFinite(result)) { reset(); return; }
      entry = forcedDisplay ?? String(result);
      forcedDisplay = null;
    }
    if (entry.includes('e')) { entry = '0'; return; }
    entry = entry.slice(0, -1);
    if (!entry || entry === '-') { entry = null; if (!terms.length) result = 0; }
  }

  function snapshot() {
    return { terms: [...terms], entry, result, previousExpression, repeat, replaceEntry, typedSinceResult, calculations: [...calculations], forcedDisplay, special: addon?.snapshot() };
  }

  function restore(state) {
    ({ terms, entry, result, previousExpression, repeat, replaceEntry, typedSinceResult, calculations, forcedDisplay } = state);
    terms = [...terms]; calculations = [...calculations];
    saveHistory(); addon?.restore(state.special); render();
  }

  function configureQuantityFromEntry() {
    // Only an explicitly typed single digit selects the set size.
    if (!addon || terms.length || entry === null || !/^[2-5]$/.test(entry)) return false;
    addon.setSize(Number(entry));
    reset();
    return true;
  }

  function press(key) {
    if (addon?.beforePress(key)) return;
    if (/^[0-9.]$/.test(key)) digit(key);
    else if (Object.prototype.hasOwnProperty.call(symbols, key)) operator(key);
    else if (key === '=') equals();
    else if (key === 'negate') { if (!configureQuantityFromEntry()) negate(); }
    else if (key === 'percent') percent();
    else if (key === 'clear') clear();
    else if (key === 'bs') backspace();
    render();
  }

  function renderHistory() {
    historyList.replaceChildren();
    document.getElementById('clearHistory').disabled = !calculations.length;
    if (!calculations.length) {
      const message = document.createElement('p');
      message.textContent = 'Nenhuma conta registrada';
      historyList.append(message);
      return;
    }
    for (const item of calculations) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'history-item';
      const label = document.createElement('small');
      label.textContent = item.expression;
      const total = document.createElement('strong');
      total.textContent = typeof item.exact === 'string' ? addThousandsSeparators(item.exact) : formatNumber(item.result);
      button.append(label, total);
      button.addEventListener('click', () => {
        reset();
        result = item.result;
        forcedDisplay = typeof item.exact === 'string' ? item.exact : null;
        previousExpression = item.expression;
        dialog.close();
        render();
      });
      historyList.append(button);
    }
  }

  // Preserve SumDuo's touch response: digits and equals enter on contact,
  // other keys enter on release. Flash for at least 150 ms, then the CSS
  // restores the original color over exactly 100 ms.
  const KEY_HIGHLIGHT_HOLD_MS = 150;
  const LONG_PRESS_MS = 700;
  const activeKeyTouches = new Map();
  const keyHighlightTimers = new Map();
  const pointerKeys = new Map();
  const lastPointerActivation = new Map();

  function startKeyHighlight(key, pointerId) {
    const oldTimer = keyHighlightTimers.get(key);
    if (oldTimer !== undefined) {
      clearTimeout(oldTimer);
      keyHighlightTimers.delete(key);
    }
    activeKeyTouches.set(pointerId, { key, started: performance.now() });
    key.classList.add('pressed');
  }

  function releaseKeyHighlight(event) {
    const touch = activeKeyTouches.get(event.pointerId);
    if (!touch) return;
    activeKeyTouches.delete(event.pointerId);
    const key = touch.key;
    if ([...activeKeyTouches.values()].some(t => t.key === key)) return;
    const delay = Math.max(0, KEY_HIGHLIGHT_HOLD_MS - (performance.now() - touch.started));
    const timer = setTimeout(() => {
      if (![...activeKeyTouches.values()].some(t => t.key === key)) {
        key.classList.remove('pressed');
      }
      if (keyHighlightTimers.get(key) === timer) keyHighlightTimers.delete(key);
    }, delay);
    keyHighlightTimers.set(key, timer);
  }

  function rememberPointerActivation(key) {
    lastPointerActivation.set(key, performance.now());
  }

  function cancelDeleteHold(state) {
    if (state && state.timer !== undefined) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }
    if (state?.peeking) {
      state.peeking = false;
      quantityPeek = false;
      render();
    }
  }

  keypad.addEventListener('pointerdown', event => {
    if (addon?.busy() || event.button !== undefined && event.button !== 0) return;
    const key = event.target.closest('.key');
    if (!key) return;
    const id = event.pointerId;
    const action = key.dataset.key;
    // A new contact cancels an older special hold, never its normal tap.
    for (const old of pointerKeys.values()) if (old.special) cancelDeleteHold(old);
    const duration = addon?.holdMs(action) || 0;
    const prior = duration ? snapshot() : null;
    const state = { key, consumed: false, special: duration > 0, x: event.clientX, y: event.clientY };
    pointerKeys.set(id, state);
    startKeyHighlight(key, id);
    if (/^\d$/.test(action) || action === '=') {
      state.consumed = true;
      rememberPointerActivation(action);
      press(action);
    } else if (action === 'bs') {
      state.timer = setTimeout(() => {
        state.consumed = true;
        rememberPointerActivation(action);
        reset();
        render();
      }, LONG_PRESS_MS);
    }
    if (duration) {
      state.timer = setTimeout(() => {
        state.consumed = true;
        rememberPointerActivation(action);
        if (action === '.') {
          // Only a temporary preview; do not change the calculation or insert a decimal.
          state.peeking = true;
          quantityPeek = true;
          addon.onHold(action);
          render();
        } else {
          restore(prior);
          addon.onHold(action);
        }
      }, duration);
    }
  });

  keypad.addEventListener('pointermove', event => {
    const state = pointerKeys.get(event.pointerId);
    if (state?.special && Math.hypot(event.clientX - state.x, event.clientY - state.y) > 12) cancelDeleteHold(state);
  });

  function consumePointers() {
    for (const [pointerId, state] of pointerKeys) {
      cancelDeleteHold(state);
      state.consumed = true;
      rememberPointerActivation(state.key.dataset.key);
      releaseKeyHighlight({ pointerId });
    }
    pointerKeys.clear();
    swipeStart = null;
  }

  function flash(action) {
    const button = [...keypad.querySelectorAll('.key')].find(b => b.dataset.key === action);
    if (!button) return;
    const id = 'special:' + action;
    startKeyHighlight(button, id);
    releaseKeyHighlight({ pointerId: id });
  }

  keypad.addEventListener('pointerup', event => {
    releaseKeyHighlight(event);
    const state = pointerKeys.get(event.pointerId);
    if (!state) return;
    pointerKeys.delete(event.pointerId);
    cancelDeleteHold(state);
    const key = event.target.closest('.key');
    rememberPointerActivation(state.key.dataset.key);
    if (!state.consumed && key === state.key) press(key.dataset.key);
  });

  function leaveKey(event) {
    releaseKeyHighlight(event);
    cancelDeleteHold(pointerKeys.get(event.pointerId));
  }
  keypad.addEventListener('pointerleave', leaveKey, true);
  keypad.addEventListener('pointerout', leaveKey);
  document.addEventListener('pointerup', event => {
    // A release outside the keypad cancels the pending operator.
    setTimeout(() => {
      releaseKeyHighlight(event);
      const state = pointerKeys.get(event.pointerId);
      if (state) {
        cancelDeleteHold(state);
        pointerKeys.delete(event.pointerId);
      }
    }, 0);
  }, { capture: true });
  document.addEventListener('pointercancel', event => {
    releaseKeyHighlight(event);
    const state = pointerKeys.get(event.pointerId);
    if (state) {
      cancelDeleteHold(state);
      rememberPointerActivation(state.key.dataset.key);
      pointerKeys.delete(event.pointerId);
    }
  }, { capture: true });

  document.addEventListener('visibilitychange', () => {
    for (const state of pointerKeys.values()) cancelDeleteHold(state);
    pointerKeys.clear();
    for (const timer of keyHighlightTimers.values()) clearTimeout(timer);
    keyHighlightTimers.clear();
    activeKeyTouches.clear();
    keypad.querySelectorAll('.pressed').forEach(key => key.classList.remove('pressed'));
  });

  keypad.addEventListener('click', event => {
    const key = event.target.closest('.key');
    if (!key || dialog.open || addon?.busy()) return;
    // Pointer input was processed above; the synthesized click is not a new tap.
    // Keyboard activation (detail 0) and accessible input stay functional.
    if (event.detail !== 0 &&
        performance.now() - (lastPointerActivation.get(key.dataset.key) ?? -Infinity) < 700) return;
    press(key.dataset.key);
  });

  // Preserve ordinary swipe-to-delete and held-backspace reset.
  let swipeStart = null;
  display.addEventListener('pointerdown', event => {
    swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  display.addEventListener('pointerup', event => {
    if (!swipeStart || swipeStart.id !== event.pointerId) return;
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) > 30 && Math.abs(dy) < 50) press('bs');
  });
  display.addEventListener('pointercancel', () => { swipeStart = null; });

  // Apply the reference app's pressed style to the two conventional top buttons.
  for (const id of ['historyBtn', 'modeBtn']) {
    const key = document.getElementById(id);
    key.addEventListener('pointerdown', () => key.classList.add('pressed'));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
      key.addEventListener(type, () => key.classList.remove('pressed'));
    }
  }

  document.addEventListener('contextmenu', event => {
    if (!dialog.open && !addon?.busy()) event.preventDefault();
  });
  document.addEventListener('gesturestart', event => event.preventDefault());
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1) event.preventDefault();
  }, { passive: false });

  function openHistory() {
    if (addon?.busy()) return;
    renderHistory();
    dialog.showModal();
  }
  document.getElementById('historyBtn').addEventListener('click', openHistory);
  document.getElementById('modeBtn').addEventListener('click', () => {
    if (!configureQuantityFromEntry()) reset();
    render();
  });
  document.getElementById('closeHistory').addEventListener('click', () => dialog.close());
  document.getElementById('clearHistory').addEventListener('click', () => {
    calculations = [];
    saveHistory();
    renderHistory();
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  document.addEventListener('keydown', event => {
    if (dialog.open || addon?.busy() || event.ctrlKey || event.metaKey || event.altKey) return;
    const map = { Enter: '=', Backspace: 'bs', Delete: 'clear', Escape: 'clear', ',': '.', '%': 'percent', x: '*', X: '*', '±': 'negate' };
    const key = map[event.key] || event.key;
    if (/^[0-9.+=*/-]$/.test(key) || ['clear', 'bs', 'percent', 'negate'].includes(key)) {
      event.preventDefault();
      press(key);
      const button = [...keypad.querySelectorAll('button')].find(button => button.dataset.key === key);
      if (button) {
        const keyboardPointer = 'keyboard:' + key;
        startKeyHighlight(button, keyboardPointer);
        releaseKeyHighlight({ pointerId: keyboardPointer });
      }
    }
  });

  window.addEventListener('resize', () => { window.scrollTo(0, 0); render(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('nosw')) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  if (window.QuintaAddon) addon = window.QuintaAddon.attach({ snapshot, restore, reset, render, flash, consumePointers, openHistory });
  render();
})();
