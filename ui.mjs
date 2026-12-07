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



let navigation;
for (const link of document.querySelectorAll('.workspaces a:not([aria-current])')) {
  link.addEventListener('click', event => {
    if (reducedMotion.matches || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (navigation) return;
    const content = document.querySelector('#preview:not([hidden]), #gate:not([hidden])');
    navigation = content.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }],
      { duration: leave, easing: ease, fill: 'forwards' }
    );
    navigation.onfinish = () => location.assign(link.href);
  });
}
window.addEventListener('pageshow', () => {
  navigation?.cancel();
  navigation = undefined;
});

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
    closing.onfinish = () => {
      details.open = false;
      closing = undefined;
    };
  });
}


