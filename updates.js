/* Version checks only on a real startup or an explicit request. No background polling. */
(function (root) {
  'use strict';
  const VERSION = "1.0.0";
  const validVersion = value => typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value);

  function compareVersions(a, b) {
    const A = a.split('.').map(BigInt), B = b.split('.').map(BigInt);
    for (let i = 0; i < 3; i++) {
      if (A[i] > B[i]) return 1;
      if (A[i] < B[i]) return -1;
    }
    return 0;
  }

  function createUpdater({ current = VERSION, fetchVersion, location, onState, now = Date.now }) {
    let remoteVersion = null;
    let checking = false;
    let reloading = false;
    const available = () => remoteVersion !== null && compareVersions(remoteVersion, current) > 0;

    function render(status) {
      onState({
        version: current,
        status: status || (available() ? 'Nova versão disponível' : 'Atualizado'),
        canCheck: !checking && !reloading,
        canUpdate: available() && !checking && !reloading
      });
    }

    function updateApp() {
      if (checking || reloading || !available()) return false;
      reloading = true;
      render('Atualizando…');
      const url = new URL(location.href);
      url.searchParams.set('v', remoteVersion);
      url.searchParams.set('t', String(now()));
      try {
        location.replace(url.href);
        return true;
      } catch {
        reloading = false;
        render('Não foi possível atualizar');
        return false;
      }
    }

    async function checkUpdates(autoApply = false) {
      if (checking || reloading) return;
      checking = true;
      render('Verificando…');
      try {
        const url = new URL('./version.json', location.href);
        url.searchParams.set('check', String(now()));
        const response = await fetchVersion(url.href, { cache: 'no-store' });
        if (!response.ok) throw Error('HTTP ' + response.status);
        const data = await response.json();
        if (!validVersion(data?.version)) throw Error('Versão inválida');
        remoteVersion = data.version;
      } catch {
        remoteVersion = null;
        checking = false;
        render('Não foi possível verificar');
        return;
      }
      checking = false;
      render();
      // If a deployment still serves old HTML at the new URL, never auto-reload in a loop.
      if (autoApply && available() && new URL(location.href).searchParams.get('v') !== remoteVersion) updateApp();
    }

    return { checkUpdates, updateApp };
  }

  function init() {
    const version = document.getElementById('versionText');
    const status = document.getElementById('updateState');
    const check = document.getElementById('checkUpdatesBtn');
    const update = document.getElementById('updateBtn');
    const updater = createUpdater({
      fetchVersion: (url, options) => root.fetch(url, options),
      location: root.location,
      onState(state) {
        version.textContent = 'v' + state.version;
        status.textContent = state.status;
        check.disabled = !state.canCheck;
        update.disabled = !state.canUpdate;
      }
    });
    check.addEventListener('click', () => updater.checkUpdates(false));
    update.addEventListener('click', updater.updateApp);
    updater.checkUpdates(true);
  }

  if (typeof module === 'object' && module.exports) module.exports = { VERSION, validVersion, compareVersions, createUpdater };
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
