/* Native iOS update bridge, using the existing calculator controls. */
(function (root) {
  'use strict';
  const validVersion = value => typeof value === 'string' && /^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(value);
  function compareVersions(a, b) {
    const A = a.split('.').map(Number), B = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      if (A[i] > B[i]) return 1;
      if (A[i] < B[i]) return -1;
    }
    return 0;
  }
  function createUpdater({ current, request, onState }) {
    let remoteVersion = null, checking = false, applying = false;
    const available = () => remoteVersion !== null && compareVersions(remoteVersion, current) > 0;
    function render(status) {
      onState({version:current, status:status || (available() ? 'Nova versão disponível' : 'Atualizado'),
        canCheck:!checking && !applying, canUpdate:available() && !checking && !applying});
    }
    async function updateApp() {
      if (checking || applying || !available()) return false;
      applying = true; render('Atualizando…');
      try {
        const data = await request({op:'apply'});
        if (!validVersion(data?.version) || compareVersions(data.version, current) <= 0) throw Error('Versão inválida');
        current = data.version; remoteVersion = current;
        // Native host will reload the verified local release.
        render('Atualizado'); return true;
      } catch {
        applying = false; render('Não foi possível atualizar'); return false;
      }
    }
    async function checkUpdates(autoApply = false, manual = true) {
      if (checking || applying) return false;
      checking = true; render('Verificando…');
      try {
        const data = await request({op:'check',manual});
        if (!validVersion(data?.version)) throw Error('Versão inválida');
        remoteVersion = data.version;
      } catch {
        remoteVersion = null; checking = false; render('Não foi possível verificar'); return false;
      }
      checking = false; render();
      if (autoApply && available()) return updateApp();
      return true;
    }
    return {checkUpdates, updateApp};
  }
  function init() {
    const version = document.getElementById('versionText');
    const status = document.getElementById('updateState');
    const check = document.getElementById('checkUpdatesBtn');
    const update = document.getElementById('updateBtn');
    if (!version || !status || !check || !update) return;
    const embedded = root.__quintaculatorNativeVersion;
    const updater = createUpdater({
      current:validVersion(embedded) ? embedded : '1.0.0',
      request:payload => root.webkit.messageHandlers.nativeUpdates.postMessage(payload),
      onState(state) {
        version.textContent = 'v' + state.version;
        status.textContent = state.status;
        check.disabled = !state.canCheck; update.disabled = !state.canUpdate;
      }
    });
    check.addEventListener('click', () => updater.checkUpdates(false,true));
    update.addEventListener('click', updater.updateApp);
    updater.checkUpdates(true,false);
  }
  if (typeof module === 'object' && module.exports) module.exports = {validVersion, compareVersions, createUpdater};
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
