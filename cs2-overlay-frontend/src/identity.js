/* Cosmetic profile labels shared by Player HQ and the startup welcome. */
(() => {
  function roleForName(name) {
    switch (String(name ?? '').trim().toLowerCase()) {
      case 'drunk-noinfo': return 'developer';
      case 'mcmacsu': return 'tester';
      case 'xadez': return 'featured';
      default: return '';
    }
  }

  function renderRole(badge, role) {
    const label = role === 'developer' ? 'Developer' : role === 'tester' ? 'Tester' : '';
    badge.hidden = !label;
    badge.replaceChildren();
    if (!label) return;
    badge.setAttribute('aria-label', label);
    badge.setAttribute('role', 'img');
    const glyph = document.createElement('span');
    glyph.className = 'identity-role-glyph';
    glyph.textContent = role === 'developer' ? '</>' : '✦';
    glyph.setAttribute('aria-hidden', 'true');
    const word = document.createElement('span');
    word.className = 'identity-role-word';
    word.setAttribute('aria-hidden', 'true');
    for (const [index, letter] of [...label.toUpperCase()].entries()) {
      const character = document.createElement('b');
      character.textContent = letter;
      character.style.setProperty('--letter-index', index);
      word.append(character);
    }
    badge.append(glyph, word);
  }

  function faceitLevel(value) {
    const level = Number(value);
    return Number.isInteger(level) && level >= 1 && level <= 10 ? level : null;
  }

  window.CSTrackerIdentity = { roleForName, renderRole, faceitLevel };
})();
