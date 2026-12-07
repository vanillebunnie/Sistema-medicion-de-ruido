'use strict';
(() => {
  const root = document.documentElement;
  const app = root.dataset.themeApp === 'admin' ? 'admin' : 'public';
  const key = 'cid-theme:' + app;
  const system = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let preference = null;
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === 'light' || saved === 'dark') preference = saved;
  } catch (_) {}
  const effective = () => preference || (system?.matches ? 'dark' : 'light');
  const sun = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';
  const moon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/></svg>';
  let buttons = [];
  function render() {
    const theme = effective();
    const previous = root.dataset.theme;
    root.dataset.theme = theme;
    const label = theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
    for (const button of buttons) {
      button.innerHTML = theme === 'dark' ? sun : moon;
      button.setAttribute('aria-label',label);
      button.title = label;
    }
    if (theme !== previous) document.dispatchEvent(new CustomEvent('cid-theme-change'));
  }
  function init() {
    buttons = [...document.querySelectorAll('[data-theme-toggle]')];
    for (const button of buttons) button.addEventListener('click', () => {
      preference = effective() === 'dark' ? 'light' : 'dark';
      try { window.localStorage.setItem(key,preference); } catch (_) {}
      render();
    });
    render();
  }
  // Follow the operating system until the visitor makes a manual choice.
  render();
  if (system) {
    const onChange = () => { if (!preference) render(); };
    if (typeof system.addEventListener === 'function') system.addEventListener('change',onChange);
    else if (typeof system.addListener === 'function') system.addListener(onChange);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
