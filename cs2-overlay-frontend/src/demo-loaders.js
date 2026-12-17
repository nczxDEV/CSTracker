(() => {
  const byId = id => document.getElementById(id);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const intro = byId("studio-intro");
  const overlay = byId("studio-loading");
  const content = document.querySelectorAll(".studio-header, main");

  function syncInput() {
    for (const element of content) element.inert = !intro.hidden || !overlay.hidden;
  }

  async function playIntro() {
    syncInput();
    await window.presentAnalysisWindow();
    const ticks = Array.from({ length: 24 }, () => document.createElement("i"));
    byId("studio-intro-ticks").replaceChildren(...ticks);
    intro.classList.add("loader-run");

    const title = byId("studio-intro-title");
    const label = title.textContent;
    const started = performance.now();
    const symbols = "01#<>/=_+*";
    function scramble(now) {
      const fraction = Math.min(1, (now - started) / 1100);
      title.textContent = Array.from(label, (char, index) =>
        char === " " || index < fraction * label.length ? char : symbols[Math.floor(Math.random() * symbols.length)]
      ).join("");
      if (fraction < 1) requestAnimationFrame(scramble);
    }
    requestAnimationFrame(scramble);

    await wait(500);
    for (const [index, tick] of ticks.entries()) {
      tick.classList.add("loader-on");
      byId("studio-intro-round").textContent = `ROUND ${String(index + 1).padStart(2, "0")} / 24`;
      await wait(75);
    }
    await wait(450);
    intro.classList.add("loader-out");
    const exit = intro.getAnimations().find(animation => animation.animationName === "studio-loader-iris");
    if (exit) await exit.finished.catch(() => {});
    intro.hidden = true;
    syncInput();
  }

  function start(name, stage, label = "LOADING DEMO") {
    const bar = byId("studio-loading-bar");
    const percent = byId("studio-loading-percent");
    let value = 0;
    function setProgress(progress) {
      value = progress;
      bar.style.transform = `scaleX(${value})`;
      percent.textContent = Math.floor(value * 100);
    }
    byId("studio-loading-name").textContent = name;
    byId("studio-loading-label").textContent = label;
    byId("studio-loading-stage").textContent = stage;
    overlay.classList.remove("loader-in", "loader-out");
    byId("demo-import-status").hidden = true;
    overlay.hidden = false;
    bar.style.transition = "none";
    setProgress(0);
    void overlay.offsetWidth;
    bar.style.transition = "";
    overlay.classList.add("loader-in");
    syncInput();
    const progressTimer = setInterval(() => setProgress(value + (0.92 - value) * 0.03), 100);
    return async success => {
      clearInterval(progressTimer);
      if (success) {
        setProgress(1);
        byId("studio-loading-stage").textContent = "Replay ready";
        if (!reduceMotion) await wait(400);
      }
      overlay.classList.add("loader-out");
      if (!reduceMotion) await wait(380);
      overlay.hidden = true;
      byId("demo-import-status").hidden = false;
      syncInput();
    };
  }

  window.DemoLoaders = { ready: playIntro(), start, get active() { return !intro.hidden || !overlay.hidden; } };
})();
