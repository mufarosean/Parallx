// Creations AI: the toggle of a collapsible section (Studio, Story, Tables).

/**
 * A collapsible section's title as the keys and a screen reader meet it: a button that says
 * whether the section is open, and Enter or Space opens or closes it (a click on the head does it for the mouse).
 */
export function wireSectionToggle(sroot, title) {
  title.tabIndex = 0;
  title.setAttribute('role', 'button');
  const sync = () => title.setAttribute('aria-expanded', String(!sroot.classList.contains('cs-section--closed')));
  sync();
  new MutationObserver(sync).observe(sroot, { attributes: true, attributeFilter: ['class'] });
  title.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    sroot.classList.toggle('cs-section--closed');
  });
}
