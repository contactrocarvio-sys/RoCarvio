(() => {
  const MOBILE_NAV_QUERY =
    '(max-width: 768px), (min-width: 769px) and (max-width: 1366px) and (pointer: coarse)';
  const mobileNavMedia = window.matchMedia(MOBILE_NAV_QUERY);
  const isMobileNavActive = () => mobileNavMedia.matches;
  let lockedScrollY = 0;

  const lockPageScroll = () => {
    if (document.body.classList.contains('mobile-menu-open')) return;
    lockedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${lockedScrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    document.body.classList.add('mobile-menu-open');
  };

  const unlockPageScroll = () => {
    if (!document.body.classList.contains('mobile-menu-open')) return;
    document.body.classList.remove('mobile-menu-open');
    document.body.style.removeProperty('position');
    document.body.style.removeProperty('top');
    document.body.style.removeProperty('left');
    document.body.style.removeProperty('right');
    document.body.style.removeProperty('width');
    window.scrollTo({ top: lockedScrollY, left: 0, behavior: 'auto' });
  };

  const init = () => {
    const header = document.querySelector('body > header, header');
    if (!header || header.dataset.mobileNavReady === 'true') return;
    header.dataset.mobileNavReady = 'true';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'mobile-menu-toggle';
    toggle.setAttribute('aria-label', 'Deschide meniul');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = '<span></span><span></span><span></span>';
    header.appendChild(toggle);

    const backdrop = document.createElement('div');
    backdrop.className = 'mobile-menu-backdrop';
    backdrop.hidden = true;

    const drawer = document.createElement('aside');
    drawer.className = 'mobile-menu-drawer';
    drawer.setAttribute('aria-hidden', 'true');
    drawer.setAttribute('inert', '');
    drawer.innerHTML = `
      <div class="mobile-menu-head">
        <strong><span>Ro</span>Carvio</strong>
        <button type="button" class="mobile-menu-close" aria-label="Închide meniul">×</button>
      </div>
      <nav class="mobile-menu-links" aria-label="Meniu mobil"></nav>
      <div class="mobile-menu-footer">Sigur. Simplu. Transparent.<b>RoCarvio</b></div>
    `;

    document.body.append(backdrop, drawer);

    const linksBox = drawer.querySelector('.mobile-menu-links');
    const closeButton = drawer.querySelector('.mobile-menu-close');

    const iconFor = (text, href) => {
      const value = `${text} ${href}`.toLowerCase();
      if (value.includes('acas') || value.includes('index')) return '⌂';
      if (value.includes('maș') || value.includes('masin')) return '▱';
      if (value.includes('favor')) return '♡';
      if (value.includes('mesaj')) return '○';
      if (value.includes('public') || value.includes('adauga')) return '+';
      if (value.includes('login') || value.includes('cont')) return '♙';
      if (value.includes('despre')) return 'ⓘ';
      if (value.includes('contact')) return '⌕';
      return '›';
    };

    const rebuildLinks = () => {
      linksBox.replaceChildren();
      const seen = new Set();
      const sourceLinks = [
        ...header.querySelectorAll('nav a'),
        ...header.querySelectorAll('.header-buttons a')
      ];

      sourceLinks.forEach((source) => {
        const href = source.getAttribute('href') || '#';
        const accountName = source.querySelector('.account-nav-name')?.textContent;
        const textSource = source.cloneNode(true);
        textSource
          .querySelectorAll(
            '.messages-count, .notification-count, .favorites-count, .account-nav-avatar, [aria-hidden="true"]'
          )
          .forEach((element) => element.remove());
        const text = (accountName || textSource.textContent).trim();
        const key = `${href}|${text}`;
        if (!text || seen.has(key)) return;
        seen.add(key);

        const link = document.createElement('a');
        link.href = href;
        link.className = source.classList.contains('btn-publica') ? 'mobile-menu-cta' : '';
        if (source.classList.contains('activ') || source.getAttribute('aria-current') === 'page') {
          link.classList.add('active');
        }
        link.innerHTML = `<span class="mobile-menu-icon" aria-hidden="true">${iconFor(text, href)}</span><span>${text}</span>`;
        const sourceCounter = source.querySelector(
          '.messages-count, .notification-count, .favorites-count'
        );
        const count = Number(sourceCounter?.textContent || 0);
        if (sourceCounter && !sourceCounter.hidden && count > 0) {
          const counter = document.createElement('b');
          counter.className = 'mobile-menu-count';
          counter.textContent = String(count);
          counter.setAttribute('aria-label', `${count} elemente noi`);
          link.appendChild(counter);
        }
        linksBox.appendChild(link);
      });
    };

    const openMenu = () => {
      if (!isMobileNavActive()) return;

      rebuildLinks();
      drawer.removeAttribute('inert');
      drawer.setAttribute('aria-hidden', 'false');
      backdrop.hidden = false;

      requestAnimationFrame(() => {
        backdrop.classList.add('open');
        drawer.classList.add('open');
        closeButton.focus({ preventScroll: true });
      });

      toggle.setAttribute('aria-expanded', 'true');
      toggle.setAttribute('aria-label', 'Închide meniul');
      lockPageScroll();
    };

    const closeMenu = ({ returnFocus = true } = {}) => {
      const wasOpen = drawer.classList.contains('open');

      if (returnFocus && wasOpen && drawer.contains(document.activeElement)) {
        toggle.focus({ preventScroll: true });
      }

      backdrop.classList.remove('open');
      drawer.classList.remove('open');
      drawer.setAttribute('inert', '');
      drawer.setAttribute('aria-hidden', 'true');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Deschide meniul');
      unlockPageScroll();

      window.setTimeout(() => {
        if (!drawer.classList.contains('open')) backdrop.hidden = true;
      }, 250);
    };

    toggle.addEventListener('click', () => drawer.classList.contains('open') ? closeMenu() : openMenu());
    closeButton.addEventListener('click', closeMenu);
    backdrop.addEventListener('click', closeMenu);
    linksBox.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeMenu({ returnFocus: false });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && drawer.classList.contains('open')) {
        closeMenu();
      }
    });
    const syncMenuAvailability = () => {
      if (!isMobileNavActive()) closeMenu({ returnFocus: false });
    };
    window.addEventListener('resize', syncMenuAvailability);
    mobileNavMedia.addEventListener?.('change', syncMenuAvailability);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
