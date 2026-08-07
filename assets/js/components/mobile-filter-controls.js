(() => {
  const searchableSelectIds = new Set([
    'homeMarca', 'homeAn', 'homeJudet',
    'marca', 'an', 'judet',
    'judetAnunt'
  ]);

  const mobileUiQuery = window.matchMedia('(max-width: 900px)');
  const desktopUiQuery = window.matchMedia('(min-width: 901px)');
  const desktopSearchableSelectIds = new Set(['marca', 'an', 'judet', 'advancedSellerType']);
  const listingFixedSelectIds = new Set([
    'moneda', 'combustibil', 'advancedBody', 'advancedTransmission',
    'advancedColor', 'advancedSellerType', 'sortare'
  ]);

  const priceConfigs = [
    { inputId: 'homePret', listId: 'homePriceOptions' },
    { inputId: 'pret', listId: 'listingPriceOptions' }
  ];

  const thousandsInputIds = [
    'homePret', 'pret', 'advancedPriceMin', 'advancedKmMax',
    'kilometraj', 'pretAnunt', 'capacitateMotor', 'valuationEngine'
  ];

  const normalize = (value = '') => String(value)
    .toLocaleLowerCase('ro')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const digitsOnly = (value = '') => String(value).replace(/\D/g, '');

  const formatThousands = (value = '') => {
    const digits = digitsOnly(value);
    if (!digits) return '';
    return new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 })
      .format(Number(digits));
  };

  const openModals = new Set();

  // Pe paginile de publicare anunț și evaluare auto vrem exact aceeași
  // experiență ca la bara de căutare din pagina Mașini: fiecare select se
  // deschide pe mobil ca un panou cu câmp de căutare.
  const searchableAllSelectsPage = () =>
    document.body?.classList.contains('publish-page') ||
    document.body?.classList.contains('valuation-page');

  const isSearchableSelect = (select) =>
    searchableSelectIds.has(select.id) ||
    (searchableAllSelectsPage() && select.dataset.nativeSelect !== 'true');

  const updateModalViewport = (modal) => {
    if (!modal || modal.hidden) return;
    const viewport = window.visualViewport;
    const height = viewport?.height || window.innerHeight;
    const top = viewport?.offsetTop || 0;
    modal.style.top = `${top}px`;
    modal.style.height = `${height}px`;
  };

  const unlockPageIfPossible = () => {
    if (!openModals.size) document.documentElement.classList.remove('select-modal-open');
  };

  const closeAll = (except = null) => {
    [...openModals].forEach((entry) => {
      if (entry === except) return;
      entry._close?.();
    });

    document.querySelectorAll('.price-suggestions').forEach((panel) => {
      if (panel !== except) panel.hidden = true;
    });
  };

  const enhanceSearchableSelect = (select) => {
    if (!mobileUiQuery.matches) return;
    if (!select || select.tagName !== 'SELECT' || select.dataset.mobileEnhanced === 'true') return;
    if (!isSearchableSelect(select)) return;

    select.dataset.mobileEnhanced = 'true';
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const wrapper = document.createElement('div');
    wrapper.className = 'mobile-select searchable-select';
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'mobile-select-trigger searchable-select-trigger';
    trigger.id = `${select.id}MobileTrigger`;
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');

    const triggerLabel = document.createElement('span');
    const arrow = document.createElement('b');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '⌄';
    trigger.append(triggerLabel, arrow);
    wrapper.appendChild(trigger);

    // Titlul câmpului: eticheta separată (pagina Mașini) sau textul propriu al
    // etichetei care conține selectul (paginile de publicare / evaluare).
    const ownLabel = select.closest('label');
    const ownLabelText = ownLabel
      ? [...ownLabel.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent.replace(/\*/g, '').trim())
          .filter(Boolean)
          .join(' ')
      : '';
    const fieldLabel = select.closest('.filtru')?.querySelector('label')?.textContent?.trim()
      || ownLabelText
      || select.getAttribute('aria-label')
      || 'Alege o opțiune';
    trigger.setAttribute('aria-label', fieldLabel);

    const modal = document.createElement('div');
    modal.className = 'select-search-modal';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="select-search-dialog" role="dialog" aria-modal="true">
        <div class="select-search-heading">
          <div>
            <span>ALEGE OPȚIUNEA</span>
            <strong></strong>
          </div>
          <button type="button" class="select-search-close" aria-label="Închide">×</button>
        </div>
        <input class="select-search-input" type="search" autocomplete="off" autocapitalize="none" spellcheck="false">
        <div class="select-search-results" role="listbox"></div>
      </div>`;
    document.body.appendChild(modal);

    const dialogTitle = modal.querySelector('.select-search-heading strong');
    const closeButton = modal.querySelector('.select-search-close');
    const searchInput = modal.querySelector('.select-search-input');
    const results = modal.querySelector('.select-search-results');
    const searchInputId = `${select.id}MobileSearch`;
    searchInput.id = searchInputId;
    searchInput.name = `${select.name || select.id}Search`;
    searchInput.setAttribute('aria-label', `Caută ${fieldLabel}`);
    const selectLabel = select.closest('.filtru')?.querySelector(`label[for="${select.id}"]`)
      || select.closest('label');
    selectLabel?.setAttribute('for', trigger.id);
    dialogTitle.textContent = fieldLabel;
    searchInput.placeholder = `Caută: ${fieldLabel.toLocaleLowerCase('ro')}`;

    const optionText = (option) => option?.textContent?.trim() || '';

    const syncLabel = () => {
      const option = select.options[select.selectedIndex];
      triggerLabel.textContent = option ? optionText(option) : 'Alege';
    };

    const close = () => {
      if (modal.hidden) return;
      modal.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      wrapper.classList.remove('open');
      openModals.delete(modal);
      unlockPageIfPossible();
      trigger.focus({ preventScroll: true });
    };
    modal._close = close;

    const commitOption = (option) => {
      if (!option) return;
      select.value = option.value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      syncLabel();
      close();
    };

    const render = (query = '') => {
      const normalizedQuery = normalize(query);
      const options = [...select.options].filter((option) =>
        !normalizedQuery || normalize(optionText(option)).includes(normalizedQuery)
      );

      results.replaceChildren();
      if (!options.length) {
        const empty = document.createElement('p');
        empty.className = 'select-search-empty';
        empty.textContent = 'Nu există opțiuni care corespund.';
        results.appendChild(empty);
        return;
      }

      options.forEach((option) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'select-search-option';
        button.textContent = optionText(option);
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(option.selected));
        if (option.selected) button.classList.add('selected');
        button.addEventListener('click', () => commitOption(option));
        results.appendChild(button);
      });
    };

    const open = () => {
      closeAll(modal);
      openModals.add(modal);
      document.documentElement.classList.add('select-modal-open');
      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      searchInput.value = '';
      render('');
      modal.hidden = false;
      updateModalViewport(modal);
      requestAnimationFrame(() => {
        updateModalViewport(modal);
        searchInput.focus({ preventScroll: true });
      });
    };

    trigger.addEventListener('click', open);
    searchInput.addEventListener('input', () => render(searchInput.value));
    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Enter') {
        event.preventDefault();
        results.querySelector('.select-search-option')?.click();
      }
    });
    closeButton.addEventListener('click', close);
    modal.addEventListener('pointerdown', (event) => {
      if (event.target === modal) close();
    });

    select.addEventListener('change', syncLabel);
    select.addEventListener('invalid', (event) => {
      event.preventDefault();
      open();
    });

    const observer = new MutationObserver(() => {
      syncLabel();
      if (!modal.hidden) render(searchInput.value);
    });
    observer.observe(select, { childList: true, subtree: true });

    window.visualViewport?.addEventListener('resize', () => updateModalViewport(modal), { passive: true });
    window.visualViewport?.addEventListener('scroll', () => updateModalViewport(modal), { passive: true });
    window.addEventListener('resize', () => updateModalViewport(modal), { passive: true });

    syncLabel();
  };

  const enhanceFixedSelect = (select) => {
    if (!mobileUiQuery.matches || !document.body.classList.contains('listing-page-body')) return;
    if (!select || select.tagName !== 'SELECT' || select.dataset.mobileEnhanced === 'true') return;
    if (!listingFixedSelectIds.has(select.id)) return;

    select.dataset.mobileEnhanced = 'true';
    select.tabIndex = -1;

    const wrapper = document.createElement('div');
    wrapper.className = 'mobile-select fixed-select';
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'mobile-select-trigger searchable-select-trigger fixed-select-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');

    const triggerLabel = document.createElement('span');
    const arrow = document.createElement('b');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '⌄';
    trigger.append(triggerLabel, arrow);
    wrapper.appendChild(trigger);

    const modal = document.createElement('div');
    modal.className = 'select-choice-modal';
    modal.hidden = true;
    modal.innerHTML = `
      <div class="select-choice-dialog" role="dialog" aria-modal="true">
        <div class="select-choice-list" role="listbox"></div>
      </div>`;
    document.body.appendChild(modal);

    const list = modal.querySelector('.select-choice-list');
    const optionText = (option) => option?.textContent?.trim() || '';

    const syncLabel = () => {
      const option = select.options[select.selectedIndex];
      triggerLabel.textContent = option ? optionText(option) : 'Alege';
    };

    const close = () => {
      if (modal.hidden) return;
      modal.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      wrapper.classList.remove('open');
      openModals.delete(modal);
      unlockPageIfPossible();
      trigger.focus({ preventScroll: true });
    };
    modal._close = close;

    const commit = (option) => {
      select.value = option.value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      syncLabel();
      close();
    };

    const render = () => {
      list.replaceChildren();
      [...select.options].forEach((option) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'select-choice-option';
        button.textContent = optionText(option);
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(option.selected));
        if (option.selected) button.classList.add('selected');
        button.addEventListener('click', () => commit(option));
        list.appendChild(button);
      });
    };

    const open = () => {
      closeAll(modal);
      render();
      openModals.add(modal);
      document.documentElement.classList.add('select-modal-open');
      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      modal.hidden = false;
      updateModalViewport(modal);
      requestAnimationFrame(() => {
        updateModalViewport(modal);
        list.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
      });
    };

    trigger.addEventListener('click', open);
    modal.addEventListener('pointerdown', (event) => {
      if (event.target === modal) close();
    });
    select.addEventListener('change', syncLabel);
    select.addEventListener('invalid', (event) => {
      event.preventDefault();
      open();
    });

    const observer = new MutationObserver(() => {
      syncLabel();
      if (!modal.hidden) render();
    });
    observer.observe(select, { childList: true, subtree: true });

    window.visualViewport?.addEventListener('resize', () => updateModalViewport(modal), { passive: true });
    window.visualViewport?.addEventListener('scroll', () => updateModalViewport(modal), { passive: true });
    window.addEventListener('resize', () => updateModalViewport(modal), { passive: true });

    syncLabel();
  };

  const enhanceDesktopSearchableSelect = (select) => {
    if (!desktopUiQuery.matches || !document.body.classList.contains('listing-page-body')) return;
    if (!select || select.tagName !== 'SELECT' || select.dataset.desktopEnhanced === 'true') return;
    if (!desktopSearchableSelectIds.has(select.id)) return;

    select.dataset.desktopEnhanced = 'true';
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const wrapper = document.createElement('div');
    wrapper.className = 'desktop-search-select';
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);

    const input = document.createElement('input');
    const inputId = `${select.id}Search`;
    input.type = 'text';
    input.id = inputId;
    input.name = `${select.name || select.id}Search`;
    input.className = 'desktop-search-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    const arrow = document.createElement('button');
    arrow.type = 'button';
    arrow.className = 'desktop-search-arrow';
    arrow.setAttribute('aria-label', 'Deschide opțiunile');
    arrow.textContent = '⌄';

    const panel = document.createElement('div');
    panel.id = `${inputId}Options`;
    panel.className = 'desktop-search-options';
    panel.hidden = true;
    panel.setAttribute('role', 'listbox');

    input.setAttribute('aria-controls', panel.id);
    const selectLabel = select.closest('.filtru')?.querySelector(`label[for="${select.id}"]`)
      || select.closest('label');
    selectLabel?.setAttribute('for', inputId);

    wrapper.append(input, arrow, panel);

    const optionText = (option) => option?.textContent?.trim() || '';
    const selectedText = () => optionText(select.options[select.selectedIndex]);

    const syncInput = () => {
      input.value = selectedText();
    };

    const close = (restore = false) => {
      panel.hidden = true;
      wrapper.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
      if (restore) syncInput();
    };

    const commit = (option) => {
      if (!option) return;
      select.value = option.value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      syncInput();
      close();
    };

    const render = (query = '') => {
      const normalizedQuery = normalize(query);
      const options = [...select.options].filter((option) =>
        !normalizedQuery || normalize(optionText(option)).includes(normalizedQuery)
      );

      panel.replaceChildren();
      options.forEach((option) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'desktop-search-option';
        button.textContent = optionText(option);
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(option.selected));
        if (option.selected) button.classList.add('selected');
        button.addEventListener('pointerdown', (event) => event.preventDefault());
        button.addEventListener('click', () => commit(option));
        panel.appendChild(button);
      });

      if (!options.length) {
        const empty = document.createElement('p');
        empty.className = 'desktop-search-empty';
        empty.textContent = 'Nu există opțiuni.';
        panel.appendChild(empty);
      }
    };

    const open = () => {
      const shouldReplaceCurrentText = input.value === selectedText();
      document.querySelectorAll('.desktop-search-options').forEach((other) => {
        if (other !== panel) other.hidden = true;
      });
      render(shouldReplaceCurrentText ? '' : input.value);
      panel.hidden = false;
      wrapper.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
      if (shouldReplaceCurrentText) {
        window.requestAnimationFrame(() => input.select());
      }
    };

    input.addEventListener('focus', open);
    input.addEventListener('click', () => {
      open();
      if (input.value === selectedText()) {
        window.setTimeout(() => input.select(), 0);
      }
    });
    input.addEventListener('input', () => {
      render(input.value);
      panel.hidden = false;
      wrapper.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        panel.querySelector('.desktop-search-option')?.click();
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        panel.querySelector('.desktop-search-option')?.focus();
      }
    });
    input.addEventListener('blur', () => {
      window.setTimeout(() => {
        if (!wrapper.contains(document.activeElement)) close(true);
      }, 120);
    });
    arrow.addEventListener('click', () => {
      if (panel.hidden) {
        input.focus();
        open();
      } else {
        close(true);
      }
    });
    select.addEventListener('change', syncInput);

    const observer = new MutationObserver(() => {
      syncInput();
      if (!panel.hidden) render(input.value);
    });
    observer.observe(select, { childList: true, subtree: true });

    syncInput();
  };

  const enhanceThousandsInput = (input) => {
    if (!input || input.dataset.thousandsEnhanced === 'true') return;
    input.dataset.thousandsEnhanced = 'true';
    input.setAttribute('inputmode', 'numeric');

    const format = () => {
      const formatted = formatThousands(input.value);
      if (input.value !== formatted) input.value = formatted;
    };

    input.addEventListener('input', format);
    input.addEventListener('change', format);
    input.addEventListener('blur', format);
    format();
  };

  const enhancePrice = ({ inputId, listId }) => {
    const input = document.getElementById(inputId);
    const datalist = document.getElementById(listId);
    if (!input || !datalist || input.dataset.mobilePriceEnhanced === 'true') return;
    input.dataset.mobilePriceEnhanced = 'true';

    const values = [...datalist.options].map((option) => ({
      value: option.value,
      label: option.label || option.textContent || option.value
    }));
    input.removeAttribute('list');

    const holder = input.parentElement;
    if (!holder) return;
    holder.classList.add('price-suggestions-holder');

    const panel = document.createElement('div');
    panel.className = 'price-suggestions';
    panel.hidden = true;

    const render = () => {
      const query = Number(digitsOnly(input.value) || 0);
      panel.replaceChildren();
      values
        .filter((item) => !query || Number(item.value) >= query)
        .slice(0, 10)
        .forEach((item) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = item.label;
          button.addEventListener('pointerdown', (event) => event.preventDefault());
          button.addEventListener('click', () => {
            input.value = formatThousands(item.value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            panel.hidden = true;
          });
          panel.appendChild(button);
        });
    };

    const open = () => {
      closeAll(panel);
      render();
      panel.hidden = false;
    };
    input.addEventListener('focus', open);
    input.addEventListener('click', open);
    input.addEventListener('input', () => {
      render();
      panel.hidden = false;
    });
    holder.appendChild(panel);
  };

  const syncEnhancedControls = () => {
    document.querySelectorAll('select[data-mobile-enhanced="true"]')
      .forEach((select) => select.dispatchEvent(new Event('change', { bubbles: false })));

    thousandsInputIds.forEach((id) => {
      const input = document.getElementById(id);
      if (!input) return;
      const formatted = formatThousands(input.value);
      if (input.value !== formatted) input.value = formatted;
    });
  };

  const init = () => {
    searchableSelectIds.forEach((id) => enhanceSearchableSelect(document.getElementById(id)));
    if (searchableAllSelectsPage()) {
      document.querySelectorAll('form select, .publish-grid select, .valuation-fields select')
        .forEach((select) => enhanceSearchableSelect(select));

      // Câmpurile care apar dinamic (ex. secțiunea de tuning) primesc
      // automat același comportament.
      const dynamicObserver = new MutationObserver((records) => {
        records.forEach((record) => {
          record.addedNodes.forEach((node) => {
            if (!(node instanceof HTMLElement)) return;
            if (node.tagName === 'SELECT') enhanceSearchableSelect(node);
            node.querySelectorAll?.('select').forEach((select) => enhanceSearchableSelect(select));
          });
        });
      });
      dynamicObserver.observe(document.body, { childList: true, subtree: true });
    }
    desktopSearchableSelectIds.forEach((id) => enhanceDesktopSearchableSelect(document.getElementById(id)));
    listingFixedSelectIds.forEach((id) => enhanceFixedSelect(document.getElementById(id)));
    thousandsInputIds.forEach((id) => enhanceThousandsInput(document.getElementById(id)));
    priceConfigs.forEach(enhancePrice);

    document.getElementById('resetFilters')?.addEventListener('click', () => {
      closeAll();
      window.setTimeout(syncEnhancedControls, 0);
    });

    document.addEventListener('rocarviofiltersreset', syncEnhancedControls);
    document.addEventListener('pointerdown', (event) => {
      if (!event.target.closest('.price-suggestions-holder, .model-suggestions, .select-search-modal')) {
        document.querySelectorAll('.price-suggestions').forEach((panel) => { panel.hidden = true; });
      }
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
