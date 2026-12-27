// Excel-style KeyTips: tap Option/Alt to reveal discreet subscript shortcut badges
// for every visible interactive element in the viewport (or active modal dialog).
(function () {
  const SELECTOR = [
    'a[href]',
    'button',
    'summary',
    'input:not([type="hidden"])',
    'select',
    'textarea',
    '[role="button"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="option"]',
    '[tabindex]:not([tabindex="-1"])',
    '[data-keytip]',
  ].join(',');

  // Home-row-first alphabet for ergonomic 1- and 2-character prefix-free hints.
  const ALPHA = 'ASDFGHJKLQWERTYUIOPZXCVBNM';
  const DIGITS = '123456789';
  const FOCUS_INPUT_RE = /^(text|search|email|url|tel|password|number|date|time|datetime-local|month|week)$/i;

  let active = false;
  let buffer = '';
  let entries = []; // { el, code, badge, rect }
  let layer = null;
  let bar = null;
  let altDown = false;
  let altSolo = false;

  function isVisibleInViewport(el, vw, vh) {
    if (el.disabled || el.hidden || el.getAttribute('aria-hidden') === 'true') return null;
    if (el.closest('[hidden], [inert], details:not([open]) > :not(summary)')) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    if (rect.bottom <= 0 || rect.top >= vh || rect.right <= 0 || rect.left >= vw) return null;
    // Fast visibility check before touching computed style.
    if (el.offsetParent === null) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return null;
      if (cs.position !== 'fixed' && cs.position !== 'sticky') return null;
    }
    return rect;
  }

  // Generate prefix-free codes from `alphabet` for `count` items, excluding `used` prefixes.
  function generateCodes(count, alphabet, used) {
    const avail = [...alphabet].filter((ch) => !used.has(ch));
    if (count <= avail.length) return avail.slice(0, count);

    // Reserve `p` prefix letters so (avail.length - p) + p * alphabet.length >= count.
    const alphaLen = alphabet.length;
    const p = Math.min(avail.length, Math.ceil((count - avail.length) / (alphaLen - 1)));
    const singles = avail.slice(0, avail.length - p);
    const prefixes = avail.slice(avail.length - p);
    const out = [...singles];
    for (let i = 0; i < prefixes.length && out.length < count; i++) {
      for (let j = 0; j < alphaLen && out.length < count; j++) {
        out.push(prefixes[i] + alphabet[j]);
      }
    }
    return out;
  }

  function scanTargets() {
    const dlg = document.getElementById('dlg');
    const inDialog = Boolean(dlg && dlg.open);
    const root = inDialog ? dlg : document.body;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Single read pass: collect all visible interactive elements and their rects.
    const nodes = root.querySelectorAll(SELECTOR);
    const found = [];
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      const rect = isVisibleInViewport(el, vw, vh);
      if (!rect) continue;
      found.push({ el, rect });
    }

    // Partition into pinned (data-keytip), sidebar nav (stable 1-9 digits), and main targets.
    const usedFirstChars = new Set();
    const assigned = [];
    const navItems = [];
    const mainItems = [];
    const side = inDialog ? null : document.getElementById('side');

    for (let i = 0; i < found.length; i++) {
      const item = found[i];
      const pinned = (item.el.dataset.keytip || '').trim().toUpperCase();
      if (pinned && /^[A-Z0-9]{1,2}$/.test(pinned) && !usedFirstChars.has(pinned[0])) {
        usedFirstChars.add(pinned[0]);
        assigned.push({ el: item.el, rect: item.rect, code: pinned });
      } else if (side && side.contains(item.el)) {
        navItems.push(item);
      } else {
        mainItems.push(item);
      }
    }

    // Assign digits 1-9 to sidebar navigation items first for stable muscle memory.
    const navLeftover = [];
    let digitIdx = 0;
    for (let i = 0; i < navItems.length; i++) {
      while (digitIdx < DIGITS.length && usedFirstChars.has(DIGITS[digitIdx])) digitIdx++;
      if (digitIdx < DIGITS.length) {
        const code = DIGITS[digitIdx++];
        usedFirstChars.add(code);
        assigned.push({ el: navItems[i].el, rect: navItems[i].rect, code });
      } else {
        navLeftover.push(navItems[i]);
      }
    }

    const rest = mainItems.concat(navLeftover);
    const codes = generateCodes(rest.length, ALPHA, usedFirstChars);
    for (let i = 0; i < rest.length && i < codes.length; i++) {
      assigned.push({ el: rest[i].el, rect: rest[i].rect, code: codes[i] });
    }

    return { items: assigned, mount: inDialog ? dlg : document.body };
  }

  function renderOverlay() {
    const { items, mount } = scanTargets();
    if (!items.length) return false;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    layer = document.createElement('div');
    layer.id = 'keytips-layer';
    layer.setAttribute('aria-hidden', 'true');

    const frag = document.createDocumentFragment();
    entries = [];

    // Single write pass: build all subscript badges off-DOM in a DocumentFragment.
    for (let i = 0; i < items.length; i++) {
      const { el, rect, code } = items[i];
      const badge = document.createElement('span');
      badge.className = 'kt-badge';
      badge.dataset.code = code;
      badge.textContent = code;

      // Subscript anchor: bottom-right corner of the element, clamped inside the viewport.
      const left = Math.min(Math.max(rect.right - 4, 4), vw - 28);
      const top = Math.min(Math.max(rect.bottom - 10, 4), vh - 20);
      badge.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;

      frag.appendChild(badge);
      entries.push({ el, code, badge, rect });
    }

    bar = document.createElement('div');
    bar.className = 'kt-bar';
    bar.innerHTML = `<span class="kt-bar-lbl">KeyTips</span><span class="kt-bar-buf" hidden></span><span class="kt-bar-hint">Type key · Esc to cancel</span>`;
    frag.appendChild(bar);

    layer.appendChild(frag);
    mount.appendChild(layer);
    return true;
  }

  function updateFilter() {
    const bufEl = bar && bar.querySelector('.kt-bar-buf');
    if (bufEl) {
      bufEl.hidden = !buffer;
      bufEl.textContent = buffer;
    }
    let exact = null;
    let remaining = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!buffer) {
        entry.badge.classList.remove('kt-dim', 'kt-match');
        entry.badge.textContent = entry.code;
        remaining++;
      } else if (entry.code === buffer) {
        exact = entry;
        remaining++;
      } else if (entry.code.startsWith(buffer)) {
        entry.badge.classList.remove('kt-dim');
        entry.badge.classList.add('kt-match');
        entry.badge.innerHTML = `<span class="kt-hit">${buffer}</span>${entry.code.slice(buffer.length)}`;
        remaining++;
      } else {
        entry.badge.classList.add('kt-dim');
        entry.badge.classList.remove('kt-match');
      }
    }

    if (exact) {
      const target = exact.el;
      closeKeyTips();
      activateElement(target);
      return;
    }

    if (buffer && remaining === 0) {
      closeKeyTips();
    }
  }

  function activateElement(el) {
    if (!el || !el.isConnected) return;
    el.classList.add('kt-pulse');
    setTimeout(() => el.classList.remove('kt-pulse'), 240);

    const tag = el.tagName;
    if (
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      (tag === 'INPUT' && FOCUS_INPUT_RE.test(el.type || 'text')) ||
      el.isContentEditable
    ) {
      el.focus({ preventScroll: true });
      if (typeof el.select === 'function' && tag === 'INPUT') {
        try {
          el.select();
        } catch {}
      }
      return;
    }

    el.focus({ preventScroll: true });
    el.click();
  }

  function openKeyTips() {
    if (active) closeKeyTips();
    buffer = '';
    if (!renderOverlay()) return;
    active = true;
  }

  function closeKeyTips() {
    active = false;
    buffer = '';
    entries = [];
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
    bar = null;
  }

  // Capture-phase keydown so KeyTips cleanly intercepts keys before app.js shortcuts.
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Alt') {
        if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          altDown = true;
          altSolo = true;
        }
        return;
      }

      // Any other key pressed while Alt is held cancels the solo Alt-tap trigger.
      if (altDown) altSolo = false;

      if (!active) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeKeyTips();
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        if (buffer.length > 0) {
          buffer = buffer.slice(0, -1);
          updateFilter();
        } else {
          closeKeyTips();
        }
        return;
      }

      // Ignore modified chords while active (e.g. Cmd+R, Cmd+K) — dismiss and let them through.
      if (e.metaKey || e.ctrlKey || e.altKey) {
        closeKeyTips();
        return;
      }

      // Use e.code so layout/Shift/Option quirks never interfere with A-Z / 1-9 matching.
      let ch = '';
      if (/^Key[A-Z]$/.test(e.code)) ch = e.code.slice(3);
      else if (/^Digit[1-9]$/.test(e.code)) ch = e.code.slice(5);

      if (ch) {
        e.preventDefault();
        e.stopPropagation();
        buffer += ch;
        updateFilter();
      } else if (e.key !== 'Shift') {
        closeKeyTips();
      }
    },
    true,
  );

  document.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'Alt') {
        const shouldToggle = altDown && altSolo;
        altDown = false;
        altSolo = false;
        if (shouldToggle) {
          e.preventDefault();
          if (active) closeKeyTips();
          else openKeyTips();
        }
      }
    },
    true,
  );

  // Cancel solo-Alt if user clicks while holding Alt, and dismiss overlay on pointer/scroll/nav.
  document.addEventListener(
    'pointerdown',
    () => {
      altSolo = false;
      if (active) closeKeyTips();
    },
    true,
  );
  window.addEventListener('scroll', () => active && closeKeyTips(), { capture: true, passive: true });
  window.addEventListener('resize', () => active && closeKeyTips(), { passive: true });
  window.addEventListener('hashchange', () => active && closeKeyTips());
  window.addEventListener('blur', () => {
    altDown = false;
    altSolo = false;
    if (active) closeKeyTips();
  });
})();
