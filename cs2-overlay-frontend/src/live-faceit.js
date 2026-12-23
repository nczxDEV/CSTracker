// A public history entry is only a hint. /auth/me/live-match checks the
// current identity, the match status and both rosters before returning an ID.
(() => {
  const status = document.getElementById('faceit-live-state');
  const connect = document.getElementById('live-connect');
  const manual = document.getElementById('manual-match');
  let owner, loaded, revision, checking = false, next = 0;
  function show(message, live = false) {
    status.textContent = message;
    status.classList.toggle('is-live', live);
  }
  function clearAutomatic() {
    if (loaded && revision === roomRevision) {
      inlineTracker.setProfiles([]);
      inlineTracker.render();
      els.dodgeOrPlayLink.style.display = 'none';
      els.matchroomStatus.textContent = '';
    }
    loaded = null;
  }
  async function check() {
    const id = window.CSTrackerAccountStatus?.faceit?.providerUserId;
    if (owner !== id) {
      clearAutomatic();
      owner = id;
      next = 0;
      show('Checking FACEIT…');
    }
    connect.hidden = !!id;
    if (!id) {
      show('Connect Steam or FACEIT to check for active CS2 matches.');
      return;
    }
    if (checking || document.hidden || Date.now() < next) return;
    checking = true;
    next = Date.now() + 45000;
    try {
      const response = await fetch(BACKEND_URL + '/auth/me/live-match', {
        cache:'no-store', signal:AbortSignal.timeout(16000)
      });
      if (!response.ok) throw Error();
      const result = await response.json();
      if (id !== owner) return;
      if (result.status === 'unavailable') throw Error();
      if (result.status !== 'live' || result.playerId !== id || !result.matchId) {
        clearAutomatic();
        show(result.status === 'missing-key' ? 'Add your FACEIT Data API key in Setup & GSI.' :
          'No active match reported by FACEIT. Checking automatically every 45 seconds.');
        return;
      }
      if (loaded !== result.matchId) clearAutomatic();
      if (manual.open || els.matchroomLoadBtn.disabled || gsiAutoLoadedForCurrentMatch) {
        show('Active FACEIT match detected. Keeping the current roster.', true);
        return;
      }
      if (!loaded || revision !== roomRevision) {
        show('Active FACEIT match detected. Loading teams…', true);
        if (!await loadFromMatchroom(result)) {
          if (id === owner) show('Roster unavailable. Retrying automatically.');
          return;
        }
        loaded = result.matchId;
        revision = roomRevision;
      }
      show('Live on FACEIT · Both teams loaded', true);
    } catch {
      if (id === owner) show('FACEIT unavailable. Live status unconfirmed. Retrying automatically.');
    } finally { checking = false; }
  }
  connect.onclick = () => window.activateTab('tab-account');
  window.addEventListener('cstracker-account-status', check);
  document.addEventListener('visibilitychange', check);
  setInterval(check, 5000);
  window.CSTrackerAccountReady?.then(check);
})();
