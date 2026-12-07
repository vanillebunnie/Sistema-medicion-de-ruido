'use strict';
(() => {
  const root = document.documentElement;
  const app = root.dataset.themeApp === 'admin' ? 'admin' : 'public';
  const key = 'cid-theme:' + app;
  const system = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const modes = ['auto','light','dark'];
  let preference = 'auto';
  try {
    const saved = window.localStorage.getItem(key);
    if (modes.includes(saved)) preference = saved;
  } catch (_) {}
  const effective = () => preference === 'auto' ? (system?.matches ? 'dark' : 'light') : preference;
  const sun = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';
  const moon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z"/></svg>';
  const labels = {auto:'Automático',light:'Claro',dark:'Oscuro'};
  const controls = [];
  function render() {
    const theme = effective();
    const previous = root.dataset.theme;
    root.dataset.theme = theme;
    for (const c of controls) {
      c.button.innerHTML = theme === 'dark' ? moon : sun;
      const label = 'Apariencia: ' + labels[preference] + (preference === 'auto' ? ' (' + labels[theme].toLowerCase() + ')' : '');
      c.button.setAttribute('aria-label',label);
      c.button.title = label;
      for (const [mode,option] of c.options) option.setAttribute('aria-pressed',String(mode === preference));
    }
    if (theme !== previous) document.dispatchEvent(new CustomEvent('cid-theme-change'));
  }
  function choose(mode) {
    preference = mode;
    try { window.localStorage.setItem(key,mode); } catch (_) {}
    render();
  }
  function close(c,restore=false) {
    c.panel.hidden=true;
    c.button.setAttribute('aria-expanded','false');
    if (restore) c.button.focus();
  }
  function initControls() {
    document.querySelectorAll('[data-theme-toggle]').forEach((button,index) => {
      const wrapper=document.createElement('div');
      wrapper.className='theme-control';
      button.before(wrapper);
      wrapper.append(button);
      const panel=document.createElement('div');
      panel.className='theme-options';
      panel.id='cid-theme-options-'+index;
      panel.setAttribute('role','group');
      panel.setAttribute('aria-label','Elegir apariencia');
      panel.hidden=true;
      button.setAttribute('aria-controls',panel.id);
      button.setAttribute('aria-expanded','false');
      const c={button,panel,wrapper,options:new Map()};
      for (const mode of modes) {
        const option=document.createElement('button');
        option.type='button';
        option.className='theme-option';
        option.textContent=labels[mode];
        option.setAttribute('aria-pressed',String(mode === preference));
        option.addEventListener('click',()=>{choose(mode);close(c,true);});
        panel.append(option);
        c.options.set(mode,option);
      }
      wrapper.append(panel);
      controls.push(c);
      button.addEventListener('click',()=>{
        if (!panel.hidden) {close(c);return;}
        for(const other of controls) if(other!==c)close(other);
        panel.hidden=false;
        button.setAttribute('aria-expanded','true');
        c.options.get(preference).focus();
      });
      wrapper.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close(c,true);}});
      wrapper.addEventListener('focusout',e=>{if(e.relatedTarget&&!wrapper.contains(e.relatedTarget))close(c);});
    });
    document.addEventListener('click',e=>{for(const c of controls)if(!c.wrapper.contains(e.target))close(c);});
    render();
  }
  // Apply the theme before the CSS loads, avoiding a flash on first paint.
  render();
  if (system) {
    const onSystemChange = () => {if(preference === 'auto')render();};
    if(typeof system.addEventListener==='function')system.addEventListener('change',onSystemChange);
    else if(typeof system.addListener==='function')system.addListener(onSystemChange);
  }
  // Do not synchronize manual changes between tabs or between apps.
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initControls,{once:true});
  else initControls();
})();
