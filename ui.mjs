const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const paneStack = document.querySelector('.pane-stack');
const durations = getComputedStyle(document.documentElement);
const enter = parseInt(durations.getPropertyValue('--enter'), 10);
const leave = parseInt(durations.getPropertyValue('--leave'), 10);
const ease = durations.getPropertyValue('--ease').trim();
let selected = 0;
let pending;

function activate(next) {
  if (selected === next) return;
  pending?.cancel();
  const previous = selected;
  selected = next;
  tabs[0].parentElement.style.setProperty('--selection', next);
  tabs.forEach((tab, index) => {
    tab.setAttribute('aria-selected', String(index === next));
    tab.tabIndex = index === next ? 0 : -1;
  });
  panels[previous].inert = true;
  const show = () => {
    panels.forEach((panel, index) => {
      panel.hidden = index !== next;
      panel.inert = index !== next;
    });
    paneStack.scrollTop = 0;
    if (!reducedMotion.matches) {
      pending = panels[next].animate(
        [{ opacity: 0, transform: 'translateY(6px) scale(.99)' }, { opacity: 1, transform: 'none' }],
        { duration: enter, easing: ease }
      );
    }
  };
  if (reducedMotion.matches || panels[previous].hidden) {
    show();
    return;
  }
  pending = panels[previous].animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px) scale(.99)' }],
    { duration: leave, easing: ease }
  );
  pending.onfinish = show;
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => activate(index));
  tab.addEventListener('keydown', event => {
    let next;
    switch (event.key) {
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    tabs[next].focus();
    activate(next);
  });
});




const archive = document.querySelector('#archive-frame');
if (archive) {
  const line = document.querySelector('.workbench');
  const links = Array.from(document.querySelectorAll('.workspaces a'));
  const archiveURL = new URL('./assembly/?embed=1',location.href);
  let key, frameReady = false;
  const readWorkspace = () => new URLSearchParams(location.search).get('workspace') === 'assembly';
  let assembly = readWorkspace();
  function renderWorkspace() {
    links.forEach((link,index) => {
      if (Boolean(index) === assembly) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    if (!key) return;
    line.hidden=assembly;
    archive.hidden=!assembly;
    if (assembly && !archive.hasAttribute('src')) archive.src=archiveURL.href;
    if (!assembly) document.dispatchEvent(new Event('preview-line'));
    document.querySelectorAll('[data-dock]').forEach(dock => { dock.hidden=true; });
    document.querySelectorAll('[data-dock-trigger]').forEach(trigger => trigger.setAttribute('aria-expanded','false'));
  }
  function share() {
    if (key && frameReady) archive.contentWindow.postMessage({type:'preview-session',key},archiveURL.origin);
  }
  document.addEventListener('preview-unlocked',event => {
    key=event.detail;
    renderWorkspace();
    share();
  });
  window.addEventListener('message',event => {
    if(event.origin!==archiveURL.origin || event.source!==archive.contentWindow || event.data?.type!=='preview-ready') return;
    frameReady=true;
    share();
  });
  links.forEach((link,index) => link.addEventListener('click',event => {
    if(event.button!==0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    assembly=Boolean(index);
    const url=new URL(location.href);
    if (assembly) url.searchParams.set('workspace','assembly');
    else url.searchParams.delete('workspace');
    if(url.href!==location.href) history.pushState(null,'',url);
    renderWorkspace();
  }));
  window.addEventListener('popstate',()=>{assembly=readWorkspace();renderWorkspace();});
  renderWorkspace();
}

const trigger = document.querySelector('[data-dock-trigger]');
const dock = document.querySelector('[data-dock]');
if(trigger && dock) {
  const setOpen=open=>{
    dock.hidden=!open;
    trigger.setAttribute('aria-expanded',String(open));
  };
  trigger.addEventListener('click',()=>setOpen(dock.hidden));
  dock.querySelector('[data-dock-close]').addEventListener('click',()=>{setOpen(false);trigger.focus();});
  document.addEventListener('pointerdown',event=>{
    if(!dock.hidden && !dock.contains(event.target) && !trigger.contains(event.target)) setOpen(false);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && !dock.hidden){setOpen(false);trigger.focus();}
  });
}
const details = document.querySelector('.line-settings');
if (details) {
  let closing;
  details.querySelector('summary').addEventListener('click', event => {
    if (!details.open || reducedMotion.matches) return;
    event.preventDefault();
    if (closing) return;
    closing = details.querySelector('div').animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }],
      { duration: leave, easing: ease }
    );
    closing.onfinish = () => { details.open = false; closing = undefined; };
  });
}
