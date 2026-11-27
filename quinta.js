/* Quinta calculations, presentation shortcuts and settings, separate from the calculator engine. */
(function (root) {
  'use strict';
  const keys = ['negate', '0', '.', '='];
  const stack = '4C 2H 7D 3C 4H 6D AS 5H 9S 2S QH 3D QC 8H 6S 5S 9H KC 2D JH 3S 8S 6H XC 5D KD 2C 3H 8D 5C KS JD 8C XS KH JC 7S XH AD 4S 7H 4D AC 9C JS QD 7C QS XD 6C AH 9D'.split(' ');
  const defaults = { size: 5, dotSize: 4, dotColor: '#515151', operationDotSize: 4, operationDotColor: '#515151', stealth: false, fingers: 2, forceType: 'number', target: '1089', dateFormat: 'dmy', timeOffset: 0 };

  // A count follows a reflected line of positions, without repeating endpoints.
  function cueFor(value, size) {
    let n;
    try {
      n = typeof value === 'string' && /^-?\d+$/.test(value) ? BigInt(value) : BigInt(Math.trunc(Number(value)));
    } catch { return null; }
    if (n < 0n) n = -n;
    if (size <= 3) return Number(n % 2n);
    const steps = BigInt(2 * (size - 1));
    const pos = v => {
      const i = ((v % steps) + steps) % steps;
      return i < BigInt(size) ? i : steps - i;
    };
    // The indices are respectively items-left, moves-left, moves-right, items-right.
    const starts = [n - 1n, n, BigInt(size - 1) + n, BigInt(size - 2) + n];
    return starts.findIndex(v => pos(v) === 1n);
  }

  function normalizeTarget(raw) {
    const input = String(raw).trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    if (!input) return null;
    const card = input.match(/^(CARD|CARTA)\s+(10|[2-9AXKQJRDV])\s*([SHDCEOP])$/);
    if (card) {
      const rank = ({ '10': 'X', R: 'K', D: 'Q', V: 'J' })[card[2]] || card[2];
      const suit = card[1] === 'CARTA' ? ({ E: 'S', C: 'H', O: 'D', P: 'C' })[card[3]] || card[3] : card[3];
      const index = stack.indexOf(rank + suit);
      return index >= 0 ? { digits: String(index + 1), card: true } : null;
    }
    if (/^(CARD|CARTA)\s/.test(input)) return null;
    const clean = input.replace(/[\s.,\-']/g, '');
    if (!/^[A-Z0-9]+$/.test(clean)) return null;
    const digits = [...clean].map(c => /\d/.test(c) ? c : String(c.charCodeAt(0) - 64).padStart(2, '0')).join('');
    return { digits: digits.replace(/^0+(?=\d)/, ''), word: /[A-Z]/.test(clean) };
  }

  function forceValue(settings, now = new Date()) {
    const pad = v => String(v).padStart(2, '0');
    if (settings.forceType === 'number') return normalizeTarget(settings.target)?.digits ?? null;
    const date = new Date(now.getTime() + (settings.forceType === 'time' ? settings.timeOffset * 1000 : 0));
    const day = pad(date.getDate()), month = pad(date.getMonth() + 1), year = pad(date.getFullYear() % 100);
    const digits = settings.forceType === 'date'
      ? (settings.dateFormat === 'mdy' ? month + day : day + month) + year
      : pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds());
    return digits.replace(/^0+(?=\d)/, '');
  }

  function notificationTimes(value) {
    // The simulated alerts communicate digits, not actual notification times.
    let digits = String(value ?? '').replace(/^-/, '').split(/[.,]/)[0];
    if (/e/i.test(String(value)) && Number.isFinite(Number(value))) digits = BigInt(Math.abs(Math.trunc(Number(value)))).toString();
    if (!/^\d+$/.test(digits) || /^0+$/.test(digits)) return ['2 min', '14 min'];
    if (digits.length >= 4) return [digits.slice(0, 2) + ' min', digits.slice(2, 4) + ' min'];
    if (digits.length === 3) return [digits[0] + ' min', digits.slice(1) + ' min'];
    return [Number(digits) + ' min', '1 h'];
  }

  function isCircle(points) {
    if (points.length < 10) return false;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (Math.min(w, h) < 45 || w / h < .45 || w / h > 2.2) return false;
    const center = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 };
    const radius = (w + h) / 4;
    if (Math.hypot(points[0].x - points.at(-1).x, points[0].y - points.at(-1).y) > radius * .85) return false;
    let turn = 0, total = 0;
    for (let i = 1; i < points.length; i++) {
      let d = Math.atan2(points[i].y - center.y, points[i].x - center.x) - Math.atan2(points[i-1].y - center.y, points[i-1].x - center.x);
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turn += d; total += Math.abs(d);
    }
    return Math.abs(turn) >= Math.PI * 1.55 && Math.abs(turn) / total >= .82;
  }

  function attach(api) {
    const $ = id => document.getElementById(id);
    const settingsDialog = $('quintaSettings'), dotDialog = $('hintSettings'), clock = $('quintaClock'), history = $('historyDialog');
    const calc = document.querySelector('.calc'), keypad = $('keypad');
    const prefix = 'quintaculator-quinta-v1';
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(prefix) || '{}') || {}; } catch {}
    const settings = { ...defaults };
    const accepted = { size: [2,3,4,5], stealth: [true,false], fingers: [1,2], forceType: ['number','date','time'], dateFormat: ['dmy','mdy'], timeOffset: [0,5,10] };
    for (const [k, values] of Object.entries(accepted)) if (values.includes(saved.settings?.[k])) settings[k] = saved.settings[k];
    if (Number.isInteger(saved.settings?.dotSize)) settings.dotSize = Math.max(1, Math.min(12, saved.settings.dotSize));
    if (/^#[\da-f]{6}$/i.test(saved.settings?.dotColor || '')) settings.dotColor = saved.settings.dotColor.toUpperCase();
    // Preserve the existing preferences on upgrade; initialize the new group from them.
    settings.operationDotSize = Number.isInteger(saved.settings?.operationDotSize)
      ? Math.max(1, Math.min(12, saved.settings.operationDotSize)) : settings.dotSize;
    settings.operationDotColor = /^#[\da-f]{6}$/i.test(saved.settings?.operationDotColor || '')
      ? saved.settings.operationDotColor.toUpperCase() : settings.dotColor;
    if (typeof saved.settings?.target === 'string' && normalizeTarget(saved.settings.target)) settings.target = saved.settings.target.slice(0, 60);
    let cue = [0,1,2,3].includes(saved.cue) ? saved.cue : null;
    let lastResult = typeof saved.lastResult === 'string' ? saved.lastResult : '';
    let armed = false, triple = null, installPrompt = null, clockTimer, dimTimer;
    let suppressRelease = false;
    let dotGroup = 'numbers';
    let wakeLock = null;
    const keyEl = k => [...keypad.querySelectorAll('.key')].find(el => el.dataset.key === k);
    function persist() {
      try { localStorage.setItem(prefix, JSON.stringify({ settings, cue, lastResult })); } catch {}
    }
    function showCue() {
      document.documentElement.style.setProperty('--quinta-dot-size', settings.dotSize + 'px');
      document.documentElement.style.setProperty('--quinta-dot-color', settings.dotColor);
      document.documentElement.style.setProperty('--quinta-operation-dot-size', settings.operationDotSize + 'px');
      document.documentElement.style.setProperty('--quinta-operation-dot-color', settings.operationDotColor);
      keys.forEach((k, i) => keyEl(k).classList.toggle('quinta-cue', cue === i));
      [...clock.querySelectorAll('.quinta-clock-cues i')].forEach((el, i) => el.classList.toggle('active', cue === i));
    }
    function updateCue(value) {
      const next = cueFor(value, settings.size);
      if (next === null || next < 0) return;
      cue = next; lastResult = String(value); persist(); showCue();
    }
    function snapshot() { return { cue, lastResult, armed }; }
    function restore(s) {
      if (!s) return;
      ({ cue, lastResult, armed } = s); persist(); showCue();
    }
    function busy() { return settingsDialog.open || dotDialog.open || clock.open || history.open; }
    function showPage(page) {
      for (const section of settingsDialog.querySelectorAll('[data-page]')) section.hidden = section.dataset.page !== page;
      settingsDialog.scrollTop = 0;
      syncSettings();
    }
    function syncSettings() {
      settingsDialog.querySelectorAll('[data-setting]').forEach(b => b.setAttribute('aria-pressed', String(settings[b.dataset.setting]) === b.dataset.value));
      $('quintaDateOptions').hidden = settings.forceType !== 'date';
      $('quintaTimeOptions').hidden = settings.forceType !== 'time';
      $('quintaGestureHelp').textContent = 'Deslize para baixo com ' + (settings.fingers === 2 ? 'dois dedos' : 'um dedo') + ' para fechar';
      preview();
    }
    function preview() {
      const target = $('quintaTarget');
      const parsed = normalizeTarget(target.value);
      target.setAttribute('aria-invalid', String(!parsed));
      const value = settings.forceType === 'number' ? parsed?.digits : forceValue(settings);
      $('quintaPreview').textContent = value == null ? 'Informe um número, uma palavra ou uma carta válida' :
        (parsed?.card && settings.forceType === 'number' ? 'Posição na ordem Mnemônica: ' : 'Resultado: ') +
        value.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' • ' + value.length + ' algarismo(s)';
      if (value != null && BigInt(value) > 1n) {
        const total = BigInt(value), first = total * 43n / 100n || 1n;
        $('quintaPreview').textContent += ' • Exemplo: soma de ' + String(first).length + ' e ' + String(total - first).length + ' algarismos';
      }
    }
    function openSettings() {
      if (busy()) return;
      triple = null;
      $('quintaTarget').value = settings.target;
      showPage('main');
      settingsDialog.showModal();
    }
    settingsDialog.addEventListener('close', () => {
      api.reset();
      api.render();
    });
    function openDots() {
      if (dotDialog.open || clock.open || history.open) return;
      syncDots();
      dotDialog.showModal();
    }
    function dotSizeKey() { return dotGroup === 'operations' ? 'operationDotSize' : 'dotSize'; }
    function dotColorKey() { return dotGroup === 'operations' ? 'operationDotColor' : 'dotColor'; }
    function syncDots() {
      const size = settings[dotSizeKey()], color = settings[dotColorKey()];
      $('hintDigitsTab').setAttribute('aria-pressed', String(dotGroup === 'numbers'));
      $('hintOperatorsTab').setAttribute('aria-pressed', String(dotGroup === 'operations'));
      dotDialog.style.setProperty('--hint-preview-size', size + 'px');
      dotDialog.style.setProperty('--hint-preview-color', color);
      $('hintSizeValue').textContent = size + ' px';
      $('hintDecrease').disabled = size <= 1;
      $('hintIncrease').disabled = size >= 12;
      $('hintColorPicker').value = color;
      $('hintHex').value = color;
      $('hintHex').classList.remove('invalid');
      $('hintColorHelp').textContent = '';
      dotDialog.querySelectorAll('[data-hint-color]').forEach(b => b.setAttribute('aria-pressed', b.dataset.hintColor === color));
      showCue(); persist();
    }
    function applyColor(value) {
      if (!/^#[\da-f]{6}$/i.test(value)) return false;
      settings[dotColorKey()] = value.toUpperCase(); syncDots(); return true;
    }
    $('hintDigitsTab').addEventListener('click', () => { dotGroup = 'numbers'; syncDots(); });
    $('hintOperatorsTab').addEventListener('click', () => { dotGroup = 'operations'; syncDots(); });
    $('hintDecrease').addEventListener('click', () => { const k = dotSizeKey(); settings[k] = Math.max(1, settings[k] - 1); syncDots(); });
    $('hintIncrease').addEventListener('click', () => { const k = dotSizeKey(); settings[k] = Math.min(12, settings[k] + 1); syncDots(); });
    dotDialog.querySelectorAll('[data-hint-color]').forEach(b => b.addEventListener('click', () => applyColor(b.dataset.hintColor)));
    $('hintColorPicker').addEventListener('input', e => applyColor(e.target.value));
    $('hintHex').addEventListener('input', e => {
      const raw = e.target.value.trim();
      if (applyColor(raw.startsWith('#') ? raw : '#' + raw)) return;
      e.target.classList.add('invalid');
      $('hintColorHelp').textContent = 'Use seis dígitos hexadecimais';
    });
    $('hintClose').addEventListener('click', () => dotDialog.close());
    $('quintaOpenDots').addEventListener('click', openDots);
    $('quintaTarget').addEventListener('input', e => {
      settings.forceType = 'number';
      if (normalizeTarget(e.target.value)) settings.target = e.target.value;
      persist(); syncSettings();
    });
    $('quintaTarget').addEventListener('blur', () => {
      if (!normalizeTarget($('quintaTarget').value)) $('quintaTarget').value = settings.target;
      preview();
    });
    settingsDialog.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => showPage(b.dataset.go)));
    settingsDialog.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => settingsDialog.close()));
    settingsDialog.querySelectorAll('[data-setting]').forEach(b => b.addEventListener('click', () => {
      const { setting, value } = b.dataset;
      settings[setting] = typeof defaults[setting] === 'boolean' ? value === 'true' : typeof defaults[setting] === 'number' ? Number(value) : value;
      persist(); syncSettings(); api.render();
    }));
    function flash(k) { api.flash(k); }
    function setSize(size) {
      if (![2, 3, 4, 5].includes(size)) return;
      settings.size = size;
      triple = null;
      // A setting is not a calculation: preserve the cue from the last equals.
      persist();
      syncSettings();
    }
    function holdMs(k) { return k === '*' ? 3000 : k === '.' ? 700 : ['=', 'clear'].includes(k) ? 4000 : 0; }
    function onHold(k) {
      triple = null;
      if (k === '=') { suppressRelease = true; openSettings(); }
      else if (k === '*') { suppressRelease = true; openDots(); }
      else if (k === 'clear') { cue = null; persist(); showCue(); }
    }
    function takeForce() {
      if (!armed) return null;
      armed = false;
      return forceValue(settings);
    }
    function arm() { armed = true; flash('clear'); }
    function refreshClock() {
      const now = new Date();
      $('quintaClockTime').textContent = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false });
      $('quintaClockDate').textContent = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    }
    function openClock() {
      if (busy()) return;
      refreshClock();
      const times = notificationTimes(lastResult);
      $('quintaAlert1').textContent = times[0]; $('quintaAlert2').textContent = times[1];
      clock.classList.remove('dimmed');
      clock.showModal();
      clockTimer = setInterval(refreshClock, 1000);
      dimTimer = setTimeout(() => clock.classList.add('dimmed'), 4000);
    }
    clock.addEventListener('click', () => clock.close());
    clock.addEventListener('close', () => { clearInterval(clockTimer); clearTimeout(dimTimer); });
    function beforePress(k) {
      if (busy()) return true;
      if (k !== '.') { triple = null; return false; }
      const now = performance.now();
      if (!triple || now - triple.time >= 600) triple = { count: 1, time: now, prior: api.snapshot() };
      else { triple.count++; triple.time = now; }
      if (triple.count >= 3) {
        const prior = triple.prior;
        triple = null;
        api.restore(prior); suppressClickUntil = performance.now() + 400; openClock(); return true;
      }
      return false;
    }
    // Track a gesture as a group of pointers, then transactionally undo any key
    // contact caused by that gesture. Ordinary taps retain their original timing.
    let gesture = null;
    const down = new Map();
    let suppressClickUntil = -Infinity;
    function zone() {
      return clock.open ? 'clock' : dotDialog.open ? 'dots' : settingsDialog.open ? 'settings' : history.open ? 'history' : 'calc';
    }
    document.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.pointerType === 'mouse' || e.target.closest('input, select, textarea')) return;
      if (!gesture) {
        const area = zone();
        if (area === 'clock') return;
        gesture = { area, prior: area === 'calc' ? api.snapshot() : null, max: 0, paths: new Map(), initial: {x:e.clientX,y:e.clientY} };
      }
      const p = { x:e.clientX, y:e.clientY };
      gesture.paths.set(e.pointerId, [p]);
      down.set(e.pointerId, true);
      gesture.max = Math.max(gesture.max, down.size);
    }, true);
    document.addEventListener('touchmove', e => {
      if (zone() === 'calc' && gesture) e.preventDefault();
    }, { passive: false });
    document.addEventListener('pointermove', e => {
      const path = gesture?.paths.get(e.pointerId);
      if (path && down.has(e.pointerId) && path.length < 500) path.push({ x:e.clientX, y:e.clientY });
    }, true);
    document.addEventListener('pointercancel', () => { gesture = null; down.clear(); suppressRelease = false; }, true);
    document.addEventListener('pointerup', e => {
      if (suppressRelease) {
        suppressRelease = false; suppressClickUntil = performance.now() + 400;
      }
      if (!gesture || !down.has(e.pointerId)) return;
      const path = gesture.paths.get(e.pointerId);
      path.push({ x:e.clientX, y:e.clientY });
      down.delete(e.pointerId);
      if (down.size) return; // resolve on the final release, preserving simultaneous ordinary taps
      const g = gesture; gesture = null;
      if (zone() !== g.area) return;
      const paths = [...g.paths.values()];
      const deltas = paths.map(p => ({ dx: p.at(-1).x-p[0].x, dy: p.at(-1).y-p[0].y }));
      const threshold = g.max >= 2 ? 60 : 100;
      const scrolling = g.area === 'settings' && g.max === 1 && settingsDialog.scrollHeight > settingsDialog.clientHeight && g.initial.x > 28 && g.initial.x < window.innerWidth - 28;
      const swipe = !scrolling && (settings.fingers === 1 || g.max >= 2) &&
        deltas.every(d => Math.abs(d.dy) > threshold && Math.abs(d.dy) > Math.abs(d.dx) * 1.3 && Math.sign(d.dy) === Math.sign(deltas[0].dy));
      const circle = g.area === 'calc' && g.max === 1 && isCircle(paths[0]);
      if (!swipe && !circle) return;
      const up = deltas[0].dy < 0;
      if (!circle && ((g.area === 'history' && !up) || (['settings','dots'].includes(g.area) && up))) return;
      if (g.prior) api.restore(g.prior);
      api.consumePointers();
      triple = null;
      e.preventDefault(); e.stopPropagation();
      suppressClickUntil = performance.now() + 450;
      if (circle) arm();
      else if (g.area === 'calc') up ? openSettings() : api.openHistory();
      else if (g.area === 'history') history.close();
      else if (g.area === 'dots') dotDialog.close();
      else if (g.area === 'settings') settingsDialog.close();
    }, true);
    document.addEventListener('click', e => {
      if (e.detail !== 0 && performance.now() < suppressClickUntil) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    for (const modal of [settingsDialog, dotDialog]) modal.addEventListener('click', e => {
      if (e.target !== modal) return;
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    });
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
    window.addEventListener('appinstalled', () => { installPrompt = null; $('quintaInstall').hidden = true; });
    if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('quintaInstall').hidden = true;
    $('quintaInstall').addEventListener('click', async () => {
      if (installPrompt) {
        try { await installPrompt.prompt(); } catch { showPage('install'); }
        installPrompt = null;
      } else showPage('install');
    });
    async function keepAwake() {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock || wakeLock && !wakeLock.released) return;
      try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
    }
    document.addEventListener('visibilitychange', () => { gesture = null; down.clear(); triple = null; suppressRelease = false; keepAwake(); });
    document.addEventListener('pointerdown', keepAwake, { once: true });
    showCue(); syncDots(); syncSettings();
    // Resolve the persisted cue before enabling transitions, avoiding a fade on startup.
    keys.forEach(k => { void getComputedStyle(keyEl(k), '::after').opacity; });
    document.documentElement.classList.add('quinta-cues-ready');
    return { settings, setSize, busy, beforePress, holdMs, onHold, takeForce, updateCue, snapshot, restore };
  }

  const lib = { cueFor, normalizeTarget, forceValue, notificationTimes, isCircle, defaults, attach };
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.QuintaAddon = lib;
})(typeof window !== 'undefined' ? window : globalThis);
