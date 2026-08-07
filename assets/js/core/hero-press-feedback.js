(() => {
  const selector = '.hero-buttons .hero-action';
  const clear = (el) => el?.classList.remove('is-pressed');

  document.addEventListener('pointerdown', (event) => {
    const button = event.target.closest(selector);
    if (!button) return;
    button.classList.add('is-pressed');
  });

  document.addEventListener('pointerup', (event) => clear(event.target.closest(selector)));
  document.addEventListener('pointercancel', () => {
    document.querySelectorAll(`${selector}.is-pressed`).forEach(clear);
  });
  window.addEventListener('blur', () => {
    document.querySelectorAll(`${selector}.is-pressed`).forEach(clear);
  });
})();
