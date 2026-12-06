// @vitest-environment jsdom
// A view container's icon pressed by keys is his press, as a mouse's is.
//
// Enter and Space on an icon of the activity bar activate it through a
// script's click, which is not a trusted event, so the click listener (which
// reports only a person's own click) said nothing and
// `api.views.onDidPressContainer` never fired for a keyboard user. The key
// branch reports the press itself: once for each activation, and never for a
// click a script makes.

import { afterEach, describe, expect, it } from 'vitest';
import { ActivityBarPart } from '../../src/parts/activityBarPart';
import { onDidPressViewContainer } from '../../src/services/viewContainerPress';
import { PartId, PartPosition } from '../../src/parts/partTypes';
import { scene } from '../../src/ui/scene.js';

describe('an activity bar icon pressed by keys', () => {
  afterEach(() => { document.body.innerHTML = ''; scene.reset(); localStorage.clear(); });

  function bar() {
    const b = new ActivityBarPart(PartId.ActivityBar, 'Bar', 'right', PartPosition.Left);
    const host = document.createElement('div');
    document.body.appendChild(host);
    b.create(host);
    b.addIcon({ id: 'a', icon: 'A', label: 'A', source: 'contributed' });
    b.addIcon({ id: 'b', icon: 'B', label: 'B', source: 'contributed' });
    const pressed: string[] = [];
    const clicked: string[] = [];
    const subs = [onDidPressViewContainer((id) => pressed.push(id)), b.onDidClickIcon((e) => clicked.push(e.iconId))];
    const button = (id: string) => host.querySelector<HTMLButtonElement>(`[data-icon-id="${id}"]`)!;
    const key = (id: string, k: string) => { button(id).focus(); button(id).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); };
    return { pressed, clicked, button, key, dispose: () => subs.forEach((s) => s.dispose()) };
  }

  it('Enter and Space each report the press of the focused icon once, and activate it', () => {
    const t = bar();
    t.key('b', 'Enter');
    expect(t.pressed).toEqual(['b']);
    expect(t.clicked).toEqual(['b']);
    t.key('a', ' ');
    expect(t.pressed).toEqual(['b', 'a']);
    expect(t.clicked).toEqual(['b', 'a']);
    t.dispose();
  });

  it('a click a script makes activates the icon and reports no press; an arrow key reports none', () => {
    const t = bar();
    t.button('a').click();
    expect(t.clicked).toEqual(['a']);
    t.key('a', 'ArrowDown');
    expect(t.pressed).toEqual([]);
    t.dispose();
  });
});
