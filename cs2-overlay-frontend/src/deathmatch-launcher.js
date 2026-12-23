(() => {
  async function open(sessions) {
    try {
      await window.__TAURI__.core.invoke('open_deathmatch', {sessions});
    } catch (error) { alert(String(error)); }
  }
  document.getElementById('open-deathmatch').onclick = () => open(false);
  document.getElementById('open-dm-sessions').onclick = () => open(true);
})();
