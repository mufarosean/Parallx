// fullscreen.js — where a page's full screen goes (electron/browserFullscreen.cjs does the moving).
//
// A page that asks for full screen goes nowhere until the owner chooses, in
// a menu that opens where they clicked: Picture in Picture, a Separate
// Window, In the Pane, the whole Parallx Window, or Full Screen. The setting
// "When a page goes full screen" picks one for every page and the menu is
// skipped. Closing the menu without a choice refuses the request.

/** The places, in the menu's order, with the setting's value for each. */
export const FULL_SCREEN_CHOICES = [
  ['pip', 'Picture in Picture', 'picture-in-picture-2'],
  ['separate', 'Separate Window', 'app-window'],
  ['pane', 'In the Pane', 'columns-2'],
  ['window', 'Parallx Window', 'maximize'],
  ['screen', 'Full Screen', 'fullscreen'],
];

/**
 * The page asked for full screen. setting: the setting's value ('ask' or a
 * place); choose(place): tell the bridge; showMenu(anchor, items, opts): the
 * Browser's menu over the page; anchor: where it opens; menuOpts: the pane's
 * menu options (over the page, its picture fallback).
 */
export function askFullScreen({ setting, choose, showMenu, anchor, menuOpts }) {
  if (setting && setting !== 'ask' && FULL_SCREEN_CHOICES.some(([v]) => v === setting)) { choose(setting); return; }
  let picked = false;
  // Closed with no choice (Esc, a click elsewhere): the request is refused. After the
  // menu's own select has run, whichever order the menu reports the two in.
  const closed = () => setTimeout(() => { if (!picked) choose('cancel'); }, 0);
  const items = FULL_SCREEN_CHOICES.map(([place, label, icon]) => ({ label, icon, handler: () => { picked = true; choose(place); } }));
  const picture = menuOpts && menuOpts.picture;
  void showMenu(anchor, items, {
    ...menuOpts,
    label: 'Show Full Screen',
    armFirst: true,
    onClose: closed,
    ...(picture ? { picture: { open: picture.open, close: () => { picture.close(); closed(); } } } : {}),
  });
}
