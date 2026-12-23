(() => {
  const dialog = document.getElementById("onboarding-overlay");
  const completed = "cstracker-glacial-onboarding-complete";
  let pending, resolveSetup;
  async function check() {
    if (localStorage.getItem(completed) === "true") return true;
    const account =
      window.CSTrackerAccountStatus ?? (await window.CSTrackerAccountReady);
    if (account?.steam?.providerUserId || account?.faceit?.providerUserId)
      return true;
    return new Promise((resolve) => {
      resolveSetup = resolve;
      const frame = document.createElement("iframe");
      frame.title = "CS Tracker setup";
      frame.src = "setup.html";
      dialog.append(frame);
      dialog.hidden = false;
      dialog.addEventListener("cancel", (e) => e.preventDefault());
      dialog.showModal();
    });
  }
  function reveal() {
    if (!resolveSetup) return;
    dialog.classList.add("revealing");
  }
  function finish() {
    if (!resolveSetup) return;
    localStorage.setItem(completed, "true");
    localStorage.setItem("cstracker-setup-skipped", "true");
    localStorage.removeItem("cstracker-local-demo-mode");
    dialog.close();
    dialog.hidden = true;
    dialog.replaceChildren();
    resolveSetup(true);
    resolveSetup = null;
  }
  window.OnboardingWizard = {
    checkAndShow: () => (pending ??= check()),
    reveal,
    finish,
  };
})();
