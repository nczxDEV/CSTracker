(() => {
  const intro = document.getElementById("dm-intro");
  const field = intro.querySelector(".dm-intro-field");
  const feed = intro.querySelector(".dm-intro-feed");
  const crosshair = intro.querySelector(".dm-intro-crosshair");
  const main = document.querySelector("main");
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const players = [
    ["Flexinity", 12, 22, "t"], ["xadez", 82, 20, "ct"],
    ["McMacsu", 90, 56, "t"], ["hellparadise", 66, 84, "ct"],
    ["dark1cex", 20, 78, "t"], ["usseale", 8, 52, "ct"],
    ["cold7", 36, 12, "t"], ["mentalis57", 70, 10, "ct"],
    ["KEBABN1", 44, 90, "t"], ["BloDDy", 88, 80, "ct"],
  ];
  const shotOrder = [1, 5, 2, 4, 8];
  const hitIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>';

  function aimAt(x, y) {
    crosshair.style.transform = `translate(${x}vw, ${y}vh)`;
  }

  function createTarget([name, x, y, side], index) {
    const target = document.createElement("div");
    target.className = `dm-intro-target dm-intro-${side}`;
    target.style.left = `${x}%`;
    target.style.top = `${y}%`;
    target.style.setProperty("--dm-intro-delay", `${index * 0.02}s`);
    const dot = document.createElement("span");
    dot.className = "dm-intro-dot";
    const label = document.createElement("span");
    label.className = "dm-intro-name";
    label.textContent = name;
    target.append(dot, label);
    return target;
  }

  function addKill(name, side) {
    const entry = document.createElement("div");
    entry.className = "dm-intro-kill";
    entry.innerHTML = `<span>you</span>${hitIcon}`;
    const victim = document.createElement("span");
    victim.className = `dm-intro-${side}`;
    victim.textContent = name;
    entry.append(victim);
    feed.append(entry);
  }

  async function play() {
    main.inert = true;
    aimAt(50, 50);
    await window.presentAnalysisWindow();
    const targets = players.map(createTarget);
    intro.classList.add("dm-intro-running");
    field.append(...targets);
    await wait(250);
    for (const index of shotOrder) {
      const [name, x, y, side] = players[index];
      aimAt(x, y);
      await wait(130);
      targets[index].classList.add("dm-intro-dead");
      crosshair.classList.remove("dm-intro-shot");
      field.classList.remove("dm-intro-shake");
      void field.offsetWidth;
      crosshair.classList.add("dm-intro-shot");
      field.classList.add("dm-intro-shake");
      addKill(name, side);
      await wait(90);
    }
    aimAt(50, 50);
    await wait(170);
    crosshair.classList.add("dm-intro-locked");
    await wait(180);
    intro.classList.add("dm-intro-title-shown");
    await wait(650);
    intro.classList.add("dm-intro-out");
    const exit = intro.getAnimations().find(animation => animation.animationName === "dm-intro-wipe");
    if (exit) await exit.finished.catch(() => {});
  }

  play().catch(error => console.warn("Deathmatch Finder intro failed:", error)).finally(() => {
    intro.hidden = true;
    main.inert = false;
  });
})();
