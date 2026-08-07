(() => {
  const form = document.getElementById('valuationForm');
  if (!form) return;

  // Pe mobil câmpurile folosesc panoul de căutare din mobile-filter-controls.js,
  // identic cu bara de căutare din pagina Mașini.
  if (window.matchMedia('(max-width: 900px)').matches) return;

  const selectIds = [
    'marca',
    'an',
    'valuationEmission',
    'valuationFuel',
    'valuationGearbox',
    'valuationBody',
    'valuationCondition'
  ];

  const normalize = (value = '') => String(value)
    .toLocaleLowerCase('ro')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const optionLabel = (option) => option?.textContent?.trim() || '';

  const enhance = (select) => {
    if (!select || select.tagName !== 'SELECT' || select.dataset.valuationCombobox === 'true') return;
    select.dataset.valuationCombobox = 'true';

    const wasRequired = select.required;
    select.required = false;
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');

    const wrapper = document.createElement('div');
    wrapper.className = 'valuation-combobox';
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);

    const input = document.createElement('input');
    const inputId = `${select.id}Combobox`;
    input.type = 'text';
    input.id = inputId;
    input.name = `${select.name || select.id}Search`;
    input.className = 'valuation-combobox-input';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.required = wasRequired;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    const firstOption = select.options[0];
    input.placeholder = firstOption ? optionLabel(firstOption) : 'Alege sau scrie';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'valuation-combobox-toggle';
    toggle.setAttribute('aria-label', 'Deschide opțiunile');
    toggle.textContent = '⌄';

    const panel = document.createElement('div');
    panel.id = `${inputId}Options`;
    panel.className = 'valuation-combobox-options';
    panel.hidden = true;
    panel.setAttribute('role', 'listbox');

    input.setAttribute('aria-controls', panel.id);
    select.closest('label')?.setAttribute('for', inputId);

    wrapper.append(input, toggle, panel);

    let customOption = null;

    const realOptions = () => [...select.options].filter((option) =>
      option.value !== '' && option !== customOption
    );

    const selectedLabel = () => {
      const option = select.options[select.selectedIndex];
      return option?.value ? optionLabel(option) : '';
    };

    const syncInput = () => {
      input.value = selectedLabel();
    };

    const syncSelectFromInput = ({ emitChange = false } = {}) => {
      const typed = input.value.trim();
      const exact = realOptions().find((option) =>
        normalize(optionLabel(option)) === normalize(typed) || normalize(option.value) === normalize(typed)
      );

      if (exact) {
        select.value = exact.value;
        if (customOption) {
          customOption.remove();
          customOption = null;
        }
      } else if (typed) {
        if (!customOption) {
          customOption = document.createElement('option');
          customOption.dataset.custom = 'true';
          select.appendChild(customOption);
        }
        customOption.value = typed;
        customOption.textContent = typed;
        select.value = typed;
      } else {
        if (customOption) {
          customOption.remove();
          customOption = null;
        }
        select.value = '';
      }

      select.dispatchEvent(new Event('input', { bubbles: true }));
      if (emitChange) select.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const close = () => {
      panel.hidden = true;
      wrapper.classList.remove('open');
      input.setAttribute('aria-expanded', 'false');
    };

    const commit = (option) => {
      if (!option) return;
      if (customOption) {
        customOption.remove();
        customOption = null;
      }
      select.value = option.value;
      input.value = optionLabel(option);
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      close();
      input.focus({ preventScroll: true });
    };

    const render = (query = '') => {
      const normalizedQuery = normalize(query);
      const options = realOptions().filter((option) =>
        !normalizedQuery || normalize(optionLabel(option)).includes(normalizedQuery)
      );

      panel.replaceChildren();
      options.forEach((option) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'valuation-combobox-option';
        button.textContent = optionLabel(option);
        button.setAttribute('role', 'option');
        button.setAttribute('aria-selected', String(select.value === option.value));
        if (select.value === option.value) button.classList.add('selected');
        button.addEventListener('pointerdown', (event) => event.preventDefault());
        button.addEventListener('click', () => commit(option));
        panel.appendChild(button);
      });

      if (!options.length) {
        const empty = document.createElement('p');
        empty.className = 'valuation-combobox-empty';
        empty.textContent = input.value.trim()
          ? 'Poți păstra valoarea scrisă manual.'
          : 'Nu există opțiuni disponibile.';
        panel.appendChild(empty);
      }
    };

    const open = () => {
      document.querySelectorAll('.valuation-combobox-options').forEach((other) => {
        if (other !== panel) other.hidden = true;
      });
      render(input.value);
      panel.hidden = false;
      wrapper.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
    };

    input.addEventListener('focus', open);
    input.addEventListener('click', open);
    input.addEventListener('input', () => {
      syncSelectFromInput();
      render(input.value);
      panel.hidden = false;
      wrapper.classList.add('open');
      input.setAttribute('aria-expanded', 'true');
    });
    input.addEventListener('change', () => syncSelectFromInput({ emitChange: true }));
    input.addEventListener('blur', () => {
      syncSelectFromInput({ emitChange: true });
      window.setTimeout(() => {
        if (!wrapper.contains(document.activeElement)) close();
      }, 120);
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key === 'Enter') {
        const first = !panel.hidden ? panel.querySelector('.valuation-combobox-option') : null;
        if (first) {
          event.preventDefault();
          first.click();
        } else {
          syncSelectFromInput({ emitChange: true });
        }
      }
      if (event.key === 'ArrowDown') {
        const first = panel.querySelector('.valuation-combobox-option');
        if (first) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    toggle.addEventListener('click', () => {
      if (panel.hidden) {
        input.focus({ preventScroll: true });
        open();
      } else {
        close();
      }
    });

    select.addEventListener('change', () => {
      if (document.activeElement !== input) syncInput();
    });

    const observer = new MutationObserver(() => {
      if (!panel.hidden) render(input.value);
      if (!input.value) syncInput();
    });
    observer.observe(select, { childList: true, subtree: true });

    syncInput();
  };

  selectIds.forEach((id) => enhance(document.getElementById(id)));

  document.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.valuation-combobox')) return;
    document.querySelectorAll('.valuation-combobox-options').forEach((panel) => {
      panel.hidden = true;
      panel.closest('.valuation-combobox')?.classList.remove('open');
      panel.closest('.valuation-combobox')?.querySelector('.valuation-combobox-input')
        ?.setAttribute('aria-expanded', 'false');
    });
  });

  form.addEventListener('reset', () => {
    window.setTimeout(() => {
      document.querySelectorAll('.valuation-combobox').forEach((wrapper) => {
        const select = wrapper.querySelector('select');
        const input = wrapper.querySelector('.valuation-combobox-input');
        const custom = select?.querySelector('option[data-custom="true"]');
        custom?.remove();
        if (input && select) {
          const option = select.options[select.selectedIndex];
          input.value = option?.value ? optionLabel(option) : '';
        }
      });
    }, 0);
  });
})();
