// CS Tracker - "Bejelentkezés FACEIT-tel / Steammel" (Account tab).
//
// Independent of the "saved players" feature (saved-players-client.js) -
// this is "who am I" (the local user running this copy of CS Tracker),
// not "who have I looked up/saved". See the backend's AuthModule.
//
(function () {
  const ACCOUNT_BACKEND_URL = "http://127.0.0.1:3000";
  let generation=0, disconnecting=false, retryProfile=null;

  const els = {
    avatarBtn: document.getElementById("account-avatar-btn"),
    avatarInitials: document.getElementById("account-avatar-initials"),
    avatarStatusDot: document.getElementById("account-avatar-status-dot"),
    headerAvatar: document.getElementById("account-header-avatar"),
    headerName: document.getElementById("account-header-name"),
    headerSub: document.getElementById("account-header-sub"),
    faceitLoginBtn: document.getElementById("faceit-login-btn"),
    faceitUnlinkBtn: document.getElementById("faceit-unlink-btn"),
    faceitName: document.getElementById("linked-account-name-faceit"),
    steamLoginBtn: document.getElementById("steam-login-btn"),
    steamUnlinkBtn: document.getElementById("steam-unlink-btn"),
    steamName: document.getElementById("linked-account-name-steam"),
    loginStatus: document.getElementById("account-login-status"),
  };

  let pollTimer = null;
  let pendingProvider = null;
  const cancelButton = document.createElement('button');
  cancelButton.textContent = 'Cancel sign-in'; cancelButton.hidden = true;
  els.loginStatus?.after(cancelButton);
  cancelButton.addEventListener('click', async () => {
    const provider = pendingProvider;
    clearInterval(pollTimer); pollTimer = null; pendingProvider = null;
    cancelButton.hidden = true;
    try {
      if (provider) {
        const res = await fetch(`${ACCOUNT_BACKEND_URL}/auth/${provider}/pending`, { method:'DELETE' });
        if (!res.ok) throw new Error();
      }
      els.loginStatus.textContent = 'Sign-in cancelled. Close the browser login tab.';
    } catch { els.loginStatus.textContent = 'Stopped waiting; backend unavailable. Close the browser login tab.'; }
  });

  /** Opens a URL in the user's SYSTEM DEFAULT BROWSER - never inside this app's own webview, the standard, secure pattern for OAuth/OpenID login. Falls back to a plain browser new-tab when previewing outside Tauri. */
  async function openInSystemBrowser(url) {
    const opener = window.__TAURI__?.opener;
    try {
      if (opener?.openUrl) {
        await opener.openUrl(url);
        return;
      }
      if (opener?.open) {
        await opener.open(url);
        return;
      }
    } catch (err) {
      throw new Error('Could not open the system browser. Please retry.');
    }
    if (window.__TAURI__) throw new Error('System browser opener is unavailable. Restart the app.');
    window.open(url, "_blank");
  }

  function initials(name) {
    const clean = (name || "").replace(/[^a-zA-Z0-9]/g, "");
    return (clean.slice(0, 2) || "?").toUpperCase();
  }

  function renderAvatar(el, name, avatarUrl) {
    if (avatarUrl && /^https:\/\//i.test(avatarUrl)) {
      const img=document.createElement('img');img.src=avatarUrl;img.alt='Profile photo';img.referrerPolicy='no-referrer';
      img.onerror=()=>{el.textContent=initials(name);};el.replaceChildren(img);
    } else {
      el.textContent = initials(name);
    }
  }

  function renderStatus(status) {
    window.CSTrackerAccountStatus=status;
    window.dispatchEvent(new CustomEvent('cstracker-account-status', { detail: status }));
    const faceit = status.faceit;
    const steam = status.steam;
    const anyLinked = Boolean(faceit || steam);

    // Sidebar avatar + Account tab's own header card -
    // both mirror whichever account is linked, preferring FACEIT's
    // display name/avatar (closer to how the user identifies themselves
    // in-game) when both are linked.
    const primaryName = faceit?.displayName || steam?.displayName || (steam ? 'Steam · '+steam.providerUserId : null);
    const primaryAvatar = faceit?.avatarUrl || steam?.avatarUrl || null;

    if (anyLinked) {
      els.avatarInitials.textContent = initials(primaryName);
      if (primaryAvatar) {
        els.avatarBtn.style.backgroundImage = `url(${JSON.stringify(primaryAvatar)})`;
        els.avatarBtn.style.backgroundSize = "cover";
        els.avatarInitials.style.display = "none";
      } else {
        els.avatarBtn.style.backgroundImage = "";
        els.avatarInitials.style.display = "";
      }
      els.avatarStatusDot.classList.add("linked");
    } else {
      els.avatarInitials.textContent = "?";
      els.avatarBtn.style.backgroundImage = "";
      els.avatarInitials.style.display = "";
      els.avatarStatusDot.classList.remove("linked");
    }

    renderAvatar(els.headerAvatar, primaryName, primaryAvatar);
    els.headerName.textContent = anyLinked ? primaryName || "Your connected profile" : "Make it your HQ.";
    els.headerSub.textContent = anyLinked
      ? [faceit ? (directLink(faceit) ? "FACEIT linked" : "FACEIT via Steam") : null, steam ? "Steam linked" : null].filter(Boolean).join(" \u00b7 ")
      : "Connect your FACEIT identity. Your progress follows.";

    const configured = status.capabilities?.faceit === true;
    els.faceitLoginBtn.disabled = !configured;
    els.faceitLoginBtn.style.display = directLink(faceit) ? 'none' : '';
    document.getElementById('faceit-oauth-info').hidden = configured || directLink(faceit);
    // FACEIT row
    if (faceit) {
      const level = faceit.extra?.level;
      const elo = faceit.extra?.elo;
      const detail = [level ? `Level ${level}` : null, elo ? `${elo} ELO` : null].filter(Boolean).join(" \u00b7 ");
      els.faceitName.textContent = detail ? `${faceit.displayName} \u00b7 ${detail}` : faceit.displayName || "Linked";

      els.faceitUnlinkBtn.style.display = faceit.extra?.identitySource === 'steam-data-api' ? 'none' : '';
      if (faceit.extra?.identitySource === 'steam-data-api') els.faceitName.textContent += ' · Found via Steam';
    } else {
      els.faceitName.textContent = "Not connected";
      if (status.capabilities?.faceit === false) els.faceitName.textContent = steam ? 'No FACEIT profile found yet. Check your FACEIT Data API key in Setup & GSI.' : 'Connect Steam to find your FACEIT profile automatically.';

      els.faceitUnlinkBtn.style.display = "none";
    }

    // Steam row
    if (steam) {
      els.steamName.textContent = steam.displayName ? steam.displayName+' · '+steam.providerUserId
        : 'Steam ID '+steam.providerUserId+' · Profile unavailable. Check your Steam Web API key.';
      els.steamLoginBtn.style.display = "none";
      els.steamUnlinkBtn.style.display = "";
    } else {
      els.steamName.textContent = "Not connected";
      els.steamLoginBtn.style.display = "";
      els.steamUnlinkBtn.style.display = "none";
    }

  }

  function directLink(account) {
    return Boolean(account?.providerUserId && account.extra?.identitySource !== 'steam-data-api');
  }

  function normalize(status) {
    if (!status || !('steam' in status) || !('faceit' in status)) throw Error('Invalid account response');
    const steam=/^765611\d{11}$/.test(status.steam?.providerUserId)?status.steam:null;
    let faceit=status.faceit?.providerUserId?status.faceit:null;
    if(faceit?.extra?.identitySource==='steam-data-api' && (!steam || faceit.extra.steamId!==steam.providerUserId))faceit=null;
    return {...status,steam,faceit};
  }
  const offlineMessage='Backend unavailable. Account connection could not be checked.';
  async function loadStatus(retry=true) {
    if(disconnecting)return null;
    const token=generation;
    try {
      const res = await fetch(`${ACCOUNT_BACKEND_URL}/auth/status`, {cache:'no-store',signal:AbortSignal.timeout(4000)});
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const status = normalize(await res.json());
      if(token!==generation)return null;
      if(els.loginStatus.textContent===offlineMessage)els.loginStatus.textContent='';
      renderStatus(status);
      if(retry && status.steam && (!status.steam.displayName || !status.faceit)){
        clearTimeout(retryProfile);
        retryProfile=setTimeout(()=>loadStatus(false),5000);
      }
      return status;
    } catch (err) {
      if(token===generation)els.loginStatus.textContent = offlineMessage;
      return null;
    }
  }

  /** Starts short-lived polling right after a "Login with ..." click - stops automatically once the target provider shows up as linked, or after a generous timeout (the user may have abandoned the browser tab). */
  function startPollingForLinkChange(provider) {
    pendingProvider = provider; cancelButton.hidden = false;
    if (pollTimer) clearInterval(pollTimer);
    let elapsedMs = 0;
    const intervalMs = 1500;
    const timeoutMs = 3 * 60 * 1000; // 3 minutes - generous, covers a slow login/consent screen
    pollTimer = setInterval(async () => {
      elapsedMs += intervalMs;
      const status = await loadStatus();
      if (pendingProvider !== provider) return;
      const linked = provider === "faceit" ? directLink(status?.faceit) : status?.steam;
      if (linked) {
        if(provider==='steam') window.dispatchEvent(new CustomEvent('cstracker-steam-linked'));
        pendingProvider = null; cancelButton.hidden = true;
        clearInterval(pollTimer);
        pollTimer = null;
        els.loginStatus.textContent = `${provider === "faceit" ? "FACEIT" : "Steam"} account linked \u2713`;
        els.loginStatus.classList.add("saved");
        setTimeout(() => {
          els.loginStatus.textContent = "";
          els.loginStatus.classList.remove("saved");
        }, 3000);
      } else if (elapsedMs >= timeoutMs) {
        pendingProvider = null; cancelButton.hidden = true;
        els.loginStatus.textContent = 'Sign-in did not finish. Check the browser result, then retry.';
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }, intervalMs);
  }

  async function signIn(provider) {
    try {
      const status = await loadStatus();
      if (!status) return;
      if (status.capabilities?.[provider] === false) throw new Error('FACEIT OAuth client credentials and a registered callback must be configured by the app developer. You can still look up players using the Data API.');
      if (provider === "faceit" ? directLink(status.faceit) : status.steam) { els.loginStatus.textContent = 'Already linked. Unlink first to switch accounts.'; return; }
      await openInSystemBrowser(`http://localhost:3000/auth/${provider}/login`);
      els.loginStatus.textContent = 'Complete sign-in in your browser. Waiting for the callback…';
      startPollingForLinkChange(provider);
    } catch (error) { els.loginStatus.textContent = error.message; }
  }
  els.faceitLoginBtn?.addEventListener('click', () => signIn('faceit'));
  els.steamLoginBtn?.addEventListener('click', () => signIn('steam'));
  window.addEventListener('focus', loadStatus);

  async function unlink(provider) {
    if(disconnecting)return;
    disconnecting=true;generation++;
    clearTimeout(retryProfile);
    if (pendingProvider === provider) {
      clearInterval(pollTimer);pendingProvider=null;cancelButton.hidden=true;
    }
    els.loginStatus.textContent='Disconnecting…';
    try {
      const res = await fetch(`${ACCOUNT_BACKEND_URL}/auth/${provider}`, { method: "DELETE",signal:AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const status = normalize(await res.json());
      if(status[provider])throw Error('Still connected');
      renderStatus(status);
      els.loginStatus.textContent='Disconnected.';
    } catch (err) {
      els.loginStatus.textContent='Could not confirm disconnect. Check the backend and retry.';
      console.warn(`Failed to unlink ${provider}:`, err);
    } finally {disconnecting=false;}
  }
  els.faceitUnlinkBtn?.addEventListener("click", () => unlink("faceit"));
  els.steamUnlinkBtn?.addEventListener("click", () => unlink("steam"));
  document.getElementById('account-api-settings')?.addEventListener('click',()=>window.activateTab?.('tab-setup'));

  // ---------------------------------------------------------------------
  // Avatar button -> switches the main content area to the Account tab.
  // Reuses launcher.js's `activateTab()` (exposed on `window` for exactly
  // this cross-file use) rather than duplicating the nav-tab/tab-panel
  // toggling logic here.
  // ---------------------------------------------------------------------
  els.avatarBtn?.addEventListener("click", () => {
    window.activateTab?.("tab-account");
    loadStatus();
  });

  // The local sidecar can start after the WebView. Retry only this bounded
  // startup check; focus and explicit login still refresh independently.
  window.CSTrackerAccountReady=(async()=>{
    for(let attempt=0;attempt<4;attempt++){
      const status=await loadStatus();if(status)return status;
      if(attempt<3)await new Promise(resolve=>setTimeout(resolve,300));
    }
    return null;
  })();
})();
