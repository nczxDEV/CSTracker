(() => {
  const menu = document.getElementById('launcher-menu');
  const edge = document.getElementById('launcher-menu-toggle');
  const current = document.getElementById('launcher-current-page');
  const launcher = document.getElementById('launcher');
  const duration = 540;
  const nav = document.getElementById('launcher-nav');
  const workspace = document.getElementById('launcher-workspace');
  let position = 0, target = 0, frame = 0, last = 0, leaveTimer;
  let keyboard = false;

  // One reversible timeline for both the panel and workspace, even mid-slide.
  function animate(now) {
    const dt = Math.max(0, now - last);
    last = now;
    position += Math.sign(target - position) * Math.min(Math.abs(target - position), dt / duration);
    const eased = position * position * (3 - 2 * position);
    nav.style.setProperty('--side-slide', eased.toFixed(5));
    workspace.style.setProperty('--side-slide', eased.toFixed(5));
    if (position !== target) frame = requestAnimationFrame(animate);
    else frame = 0;
  }

  function setOpen(open) {
    clearTimeout(leaveTimer);
    target = open ? 1 : 0;
    edge.setAttribute('aria-expanded', String(open));
    edge.inert = open;
    if (!open) {
      keyboard = false;
      if (menu.contains(document.activeElement)) edge.focus({preventScroll:true});
    }
    menu.inert = !open;
    if (!frame && position !== target) {
      last = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }
  function close() { setOpen(false); }
  function sync(targetId) {
    if (!document.getElementById(targetId)?.classList.contains('active')) launcher.scrollTop = 0;
    const page = Array.from(menu.querySelectorAll('[data-tab-target]')).find(b => b.dataset.tabTarget === targetId);
    if (page) current.textContent = page.querySelector('.nav-label').textContent;
  }
  function hover(event) {
    if (event.pointerType !== 'mouse' || event.buttons || keyboard) return;
    if (!target && event.clientX <= 17 && edge.contains(event.target)) setOpen(true);
    else if (target && event.clientX >= menu.offsetWidth) close();
    else if (target) clearTimeout(leaveTimer);
  }
  document.addEventListener('pointermove', hover);
  document.documentElement.addEventListener('pointerleave', () => {
    if (target && !keyboard) leaveTimer = setTimeout(close, 120);
  });
  edge.addEventListener('click', event => {
    setOpen(true);
    keyboard = event.detail === 0;
    if (keyboard) menu.querySelector('[aria-current=page]')?.focus();
  });
  document.getElementById('close-sidebar').addEventListener('click', close);
  // Mouse selections stay open until the pointer leaves. Keyboard and
  // touch users still return to the selected page immediately.
  menu.addEventListener('click', event => {
    if (event.target.closest('button') && (!event.detail || event.pointerType === 'touch')) close();
  });
  document.addEventListener('pointerdown', event => {
    keyboard = false;
    if (target && !menu.contains(event.target) && !edge.contains(event.target)) close();
  });
  document.addEventListener('focusin', event => {
    if (target && keyboard && !menu.contains(event.target) && !edge.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && target) {
      close();
      event.preventDefault();
    } else if (event.key === 'Tab' && target) keyboard = true;
  });
  window.addEventListener('blur', () => {
    if (target && !menu.matches(':hover')) close();
  });
  window.LauncherNavigation = {sync, close};
})();
