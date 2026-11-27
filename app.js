(() => {
  'use strict';
  const symbols = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  const precedence = { '+': 1, '-': 1, '*': 2, '/': 2 };
  const maxDigits = 15;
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
  let calculations = [];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(saved)) calculations = saved.filter(x => x && typeof x.expression === 'string' && Number.isFinite(x.result)).slice(0, 50);
  } catch {}

  function calculate(a, op, b) {
    const value = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? NaN : a / b;
    return Number.isFinite(value) ? Number(value.toPrecision(15)) : NaN;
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

  function formatEntry(value) {
    if (String(value).includes('e')) return String(value).replace('.', ',').replace(/-/g, '−');
    if (!Number.isFinite(Number(value))) return 'Erro';
    const [integer, fraction] = String(value).replace('-', '−').split('.');
    const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return fraction === undefined ? grouped : grouped + ',' + fraction;
  }

  function formatNumber(value) {
    if (!Number.isFinite(value)) return 'Erro';
    if (Object.is(value, -0)) return '−0';
    const text = String(value);
    if (text.includes('e')) return text.replace('.', ',').replace('-', '−');
    return formatEntry(text);
  }

  function formatTerms(tokens) {
    return tokens.map(token => typeof token === 'number' ? formatNumber(token) : symbols[token]).join(' ');
  }

  function current() {
    return entry !== null ? Number(entry) : terms.length ? terms.at(-2) : result;
  }

  function fit(element, container) {
    element.style.fontSize = '';
    const size = parseFloat(getComputedStyle(element).fontSize);
    const available = container.clientWidth;
    if (element.scrollWidth > available && available > 0) {
      element.style.fontSize = Math.max(18, size * available / element.scrollWidth * .98) + 'px';
    }
    container.classList.toggle('clipped', element.scrollWidth > available + 1);
  }

  function render() {
    const pending = terms.length > 0;
    displayText.textContent = pending
      ? formatTerms(terms) + (entry === null ? '' : ' ' + formatEntry(entry))
      : entry === null ? formatNumber(result) : formatEntry(entry);
    exprText.textContent = pending || entry !== null ? '' : previousExpression;
    const canClearEntry = entry !== null && !(entry === '0' && replaceEntry);
    clearKey.textContent = canClearEntry ? 'C' : 'AC';
    clearKey.setAttribute('aria-label', canClearEntry ? 'Limpar entrada' : 'Limpar tudo');
    fit(displayText, display);
    fit(exprText, expression);
  }

  function reset() {
    terms = [];
    entry = null;
    result = 0;
    previousExpression = '';
    repeat = null;
    replaceEntry = false;
  }

  function digit(key) {
    if (entry === null || replaceEntry) {
      if (!terms.length) reset();
      entry = key === '.' ? '0.' : key;
      replaceEntry = false;
      return;
    }
    if (key === '.') {
      if (!entry.includes('.') && !entry.includes('e')) entry += '.';
      return;
    }
    if (entry.replace(/[^0-9]/g, '').length >= maxDigits) return;
    if (entry === '0') entry = key;
    else if (entry === '-0') entry = '-' + key;
    else entry += key;
  }

  function operator(op) {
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

  function record(expr, value) {
    if (!Number.isFinite(value)) return;
    calculations.unshift({ expression: expr, result: value });
    calculations = calculations.slice(0, 50);
    saveHistory();
  }

  function equals() {
    if (terms.length) {
      const operand = current(), op = terms.at(-1);
      const complete = [...terms, operand];
      previousExpression = formatTerms(complete) + ' =';
      result = evaluate(complete);
      repeat = Number.isFinite(result) ? { op, operand } : null;
      record(previousExpression, result);
    } else if (repeat && entry === null) {
      previousExpression = formatTerms([result, repeat.op, repeat.operand]) + ' =';
      result = calculate(result, repeat.op, repeat.operand);
      record(previousExpression, result);
      if (!Number.isFinite(result)) repeat = null;
    } else {
      result = current();
      previousExpression = '';
      repeat = null;
    }
    terms = [];
    entry = null;
    replaceEntry = false;
  }

  function negate() {
    if (entry !== null) entry = entry.startsWith('-') ? entry.slice(1) : '-' + entry;
    else if (terms.length) entry = '-0';
    else if (Number.isFinite(result)) {
      entry = Object.is(result, -0) ? '0' : result === 0 ? '-0' : String(-result);
      previousExpression = '';
      repeat = null;
    }
    replaceEntry = false;
  }

  function percent() {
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
    if (entry !== null && terms.length && !(entry === '0' && replaceEntry)) {
      entry = '0';
      replaceEntry = true;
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
      entry = String(result);
    }
    if (entry.includes('e')) { entry = '0'; return; }
    entry = entry.slice(0, -1);
    if (!entry || entry === '-') entry = '0';
  }

  function press(key) {
    if (/^[0-9.]$/.test(key)) digit(key);
    else if (Object.prototype.hasOwnProperty.call(symbols, key)) operator(key);
    else if (key === '=') equals();
    else if (key === 'negate') negate();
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
      total.textContent = formatNumber(item.result);
      button.append(label, total);
      button.addEventListener('click', () => {
        reset();
        result = item.result;
        previousExpression = item.expression;
        dialog.close();
        render();
      });
      historyList.append(button);
    }
  }

  keypad.addEventListener('click', event => {
    const button = event.target.closest('button[data-key]');
    if (button) press(button.dataset.key);
  });

  document.getElementById('historyBtn').addEventListener('click', () => {
    renderHistory();
    dialog.showModal();
  });
  document.getElementById('modeBtn').addEventListener('click', () => { reset(); render(); });
  document.getElementById('closeHistory').addEventListener('click', () => dialog.close());
  document.getElementById('clearHistory').addEventListener('click', () => {
    calculations = [];
    saveHistory();
    renderHistory();
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });

  document.addEventListener('keydown', event => {
    if (dialog.open || event.ctrlKey || event.metaKey || event.altKey) return;
    const map = { Enter: '=', Backspace: 'bs', Delete: 'clear', Escape: 'clear', ',': '.', '%': 'percent', x: '*', X: '*', '±': 'negate' };
    const key = map[event.key] || event.key;
    if (/^[0-9.+=*/-]$/.test(key) || ['clear', 'bs', 'percent', 'negate'].includes(key)) {
      event.preventDefault();
      press(key);
      const button = [...keypad.querySelectorAll('button')].find(button => button.dataset.key === key);
      if (button) {
        button.classList.add('pressed');
        setTimeout(() => button.classList.remove('pressed'), 120);
      }
    }
  });

  window.addEventListener('resize', render);
  if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('nosw')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  render();
})();
