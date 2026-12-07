const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const durations = getComputedStyle(document.documentElement);
const enter = parseInt(durations.getPropertyValue('--enter'), 10);
const leave = parseInt(durations.getPropertyValue('--leave'), 10);
const ease = durations.getPropertyValue('--ease').trim();

const disclosures = Array.from(document.querySelectorAll('[data-stage-trigger]'), trigger => ({
  trigger,
  panel: document.getElementById(trigger.getAttribute('aria-controls'))
}));
const disclosureOffset = 'translateY(-6px)';
let opened;
function closeDisclosure({restoreFocus = false, animate = true} = {}) {
  if (!opened) return;
  const item = opened;
  opened = undefined;
  item.animation?.cancel();
  item.trigger.setAttribute('aria-expanded','false');
  item.panel.inert = true;
  if (restoreFocus) item.trigger.focus();
  if (!animate || reducedMotion.matches) {
    item.panel.hidden = true;
    return;
  }
  item.animation = item.panel.animate(
    [{opacity:1,transform:'none'},{opacity:0,transform:disclosureOffset}],
    {duration:leave,easing:ease}
  );
  item.animation.onfinish = () => { item.panel.hidden = true; };
}
for (const item of disclosures) {
  const {trigger,panel} = item;
  trigger.addEventListener('click', () => {
    if (opened === item) {
      closeDisclosure();
      return;
    }
    closeDisclosure({animate:false});
    const closing = disclosures.find(other => other !== item && !other.panel.hidden);
    if (closing) {
      closing.animation?.cancel();
      closing.panel.hidden = true;
    }
    item.animation?.cancel();
    opened = item;
    panel.hidden = false;
    panel.inert = false;
    trigger.setAttribute('aria-expanded','true');
    if (reducedMotion.matches) return;
    item.animation = panel.animate(
      [{opacity:0,transform:disclosureOffset},{opacity:1,transform:'none'}],
      {duration:enter,easing:ease}
    );
  });
  panel.addEventListener('click',event => {
    if (event.target.closest('[data-dock-close],[data-view]')) closeDisclosure({restoreFocus:true});
  });
}
document.addEventListener('pointerdown',event => {
  if (opened && !opened.panel.contains(event.target) && !disclosures.some(({trigger})=>trigger.contains(event.target))) {
    closeDisclosure();
  }
});
document.addEventListener('keydown',event => {
  if (event.key==='Escape' && opened) closeDisclosure({restoreFocus:true});
});


const archive = document.querySelector('#archive-frame');
if (archive) {
  const line = document.querySelector('.workbench');
  const links = Array.from(document.querySelectorAll('.workspaces a'));
  const archiveURL = new URL('./assembly/?embed=1',location.href);
  let key, frameReady = false;
  const readWorkspace = () => new URLSearchParams(location.search).get('workspace');
  let workspace = readWorkspace();
  function renderWorkspace() {
    links.forEach((link,index) => {
      if (Boolean(index) === Boolean(workspace)) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    if (!key) return;
    closeDisclosure({animate:false});
    const historyMode=workspace==='history';
    line.hidden=historyMode;
    archive.hidden=!historyMode;
    document.querySelector('#assembly-tools').hidden=workspace!=='assembly';
    if(historyMode&&!archive.hasAttribute('src')) archive.src=archiveURL.href;
    if(!historyMode) document.dispatchEvent(new CustomEvent('preview-line',{detail:workspace}));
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
  function navigate(event,destination) {
    if(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
    event.preventDefault();
    workspace=destination;
    const url=new URL(location.href);
    if(workspace) url.searchParams.set('workspace',workspace);
    else url.searchParams.delete('workspace');
    if(url.href!==location.href) history.pushState(null,'',url);
    renderWorkspace();
  }
  links.forEach((link,index)=>link.addEventListener('click',event=>navigate(event,index===1?'assembly':null)));
  document.querySelector('#history-entry').addEventListener('click',event=>navigate(event,'history'));
  window.addEventListener('popstate',()=>{workspace=readWorkspace();renderWorkspace();});
  renderWorkspace();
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

