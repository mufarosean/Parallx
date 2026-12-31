// @vitest-environment jsdom
// studyPlaces.test.ts — Study's places (ext/study/src/68-places.js) over the
// generated main.js: every screen an older build opened as a tab of its own
// ('home', 'plan-2') maps to a place and back to the route that draws it, and
// the tabs of the subject, its Progress and a unit, which are gone
// ('subject-3', 'progress-3', 'unit-3-r7'), come back as Papers on the
// subject; a session, a Learn page and the sheets stay things; the tab and
// the trail are named from the subject and the plan (`Study › Exam 7 ›
// Papers`); a place goes to the places point, a thing to its own tab, and
// with no places point (an older host) a place opens a tab as before.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Any = Record<string, any>;
type Loc = { place: string; params?: Record<string, string> };

const NAMES = ['__testables', '_stSubjectList', '_stPlans', 'stPlaceOfInstance', 'stPlaceOfRoute', 'stRouteOfPlace', 'stRouteInstanceId', 'stRouteFromInstanceId', 'registerPlaces', 'stOpenPane', 'stPlacesOn', 'stViewRenderer', '_emitDataChanged', 'stNoteSheetOpener', 'stRefocusSubjectOpener'];

function loadStudy(): Any {
  const src = readFileSync(join(__dirname, '../../ext/study/main.js'), 'utf8').replace(/^export\s+(?=(?:async\s+)?function|const|let)/gm, '');
  return new Function(`'use strict';\n${src}\nreturn { ${NAMES.map((x) => `${x}: typeof ${x} === 'undefined' ? undefined : ${x}`).join(', ')} };`)() as Any;
}

function withApi(S: Any, places: boolean) {
  const calls: Any = { open: [] as Any[], openEditor: [] as Any[] };
  let contribution: Any;
  const api: Any = {
    editors: { openEditors: [], openEditor: async (o: Any) => { calls.openEditor.push(o); }, focusEditor: async () => true },
    ui: {},
  };
  if (places) {
    api.places = {
      register: (c: Any) => { contribution = c; return { dispose() { /* gone */ } }; },
      open: async (target: Any, options?: Any) => { calls.open.push([target, options]); return true; },
      addressOf: (tool: string, l: Loc) => `parallx://place/${tool}/${l.place}${l.params ? `?${new URLSearchParams(l.params)}` : ''}`,
      current: () => undefined,
      onDidMove: () => ({ dispose() { /* gone */ } }),
    };
  }
  S.__testables.__setApi(api);
  const subs: Any[] = [];
  S.registerPlaces({ subscriptions: { push: (...d: Any[]) => subs.push(...d) } });
  return { calls, contribution: () => contribution, subs };
}

function seed(S: Any) {
  S._stSubjectList.push({ id: 3, name: 'Exam 7' });
  S._stPlans.set(2, { plan: { id: 2, name: 'Sitting in May', subjectId: 3 } });
}

describe("Study's places", () => {
  it('each screen an older build gave a tab of its own is a place, drawn by the route that drew that tab', () => {
    const S = loadStudy();
    const cases: [string, Loc][] = [
      ['home', { place: 'home' }],
      ['plan-2', { place: 'plan', params: { plan: '2' } }],
    ];
    for (const [id, at] of cases) {
      expect(S.stPlaceOfInstance(id), id).toEqual(at);
      expect(S.stRouteInstanceId(S.stRouteOfPlace(at)), id).toBe(id);
    }
    // Progress and Questions are places of a subject.
    for (const view of ['questions', 'progress']) { expect(S.stPlaceOfInstance(`${view}-3`)).toEqual({ place: view, params: { subject: '3' } }); expect(S.stRouteFromInstanceId(`${view}-3`)).toEqual({ view, subjectId: 3 }); }
    // The subject's page and a unit are gone: their tabs come back as Papers on the subject.
    for (const id of ['subject-3', 'unit-3-r7']) {
      expect(S.stPlaceOfInstance(id), id).toEqual({ place: 'papers', params: { subject: '3' } });
      expect(S.stRouteFromInstanceId(id), id).toEqual({ view: 'papers', subjectId: 3 });
    }
    // A place of the build before this one opens Papers too.
    for (const place of ['subject', 'unit']) expect(S.stRouteOfPlace({ place, params: { subject: '3', unit: 'r7' } }), place).toEqual({ view: 'papers', subjectId: 3 });
    // Papers with a paper open, as a tab of its own on a host with no places point, and back.
    const papers = { view: 'papers', subjectId: 3, paperId: 7 };
    expect(S.stRouteInstanceId(papers)).toBe('papers-3-7');
    expect(S.stRouteFromInstanceId('papers-3-7')).toEqual(papers);
    expect(S.stPlaceOfRoute(papers)).toEqual({ place: 'papers', params: { subject: '3', paper: '7' } });
    expect(S.stRouteOfPlace({ place: 'papers', params: { subject: '3', paper: '7' } })).toEqual(papers);
  });

  it('things keep tabs of their own: a session, a Learn page, the sheets', () => {
    const S = loadStudy();
    for (const id of ['session-5', 'learn-1-0', 'setup', 'new-subject', 'new-plan-3', '']) expect(S.stPlaceOfInstance(id), id).toBeUndefined();
    for (const view of ['session', 'results', 'review', 'generating', 'learn', 'setup', 'newPlan']) expect(S.stPlaceOfRoute({ view, sessionId: 1 }), view).toBeNull();
    const { contribution } = withApi(S, true);
    expect(contribution().editorType).toBe('study-place');
    expect(contribution().formerTabs.editorType).toBe('study');
    expect(contribution().formerTabs.placeOf('session-5')).toBeUndefined();
    expect(contribution().formerTabs.placeOf('unit-3-r7')).toEqual({ place: 'papers', params: { subject: '3' } });
  });

  it('an address it cannot read goes Home, never to a place with no id', () => {
    const S = loadStudy();
    expect(S.stRouteOfPlace({ place: 'plan', params: { plan: 'x' } })).toEqual({ view: 'plan', planId: 0 });
    // Papers with no subject it can read is Papers on the soonest subject, not one with an id of nothing.
    expect(S.stRouteOfPlace({ place: 'papers', params: { subject: 'x', paper: 'y' } })).toEqual({ view: 'papers' });
    expect(S.stRouteOfPlace({ place: 'nowhere' })).toEqual({ view: 'home' });
  });

  it('Plan with no plan named is still Plan (it shows the soonest, or says there is none and offers New Plan…), and Home can be on one plan', () => {
    const S = loadStudy();
    expect(S.stRouteOfPlace({ place: 'plan' })).toEqual({ view: 'plan', planId: 0 });
    expect(S.stRouteOfPlace({ place: 'plan', params: { plan: 'x' } })).toEqual({ view: 'plan', planId: 0 });
    expect(S.stPlaceOfRoute({ view: 'home', planId: 4 })).toEqual({ place: 'home', params: { plan: '4' } });
    expect(S.stRouteOfPlace({ place: 'home', params: { plan: '4' } })).toEqual({ view: 'home', planId: 4 });
    expect(S.stPlaceOfRoute({ view: 'home' })).toEqual({ place: 'home' });
  });

  it('the tab is named for the place and the trail names the subject', () => {
    const S = loadStudy();
    seed(S);
    const { contribution } = withApi(S, true);
    const c = contribution();
    const papers = { place: 'papers', params: { subject: '3', paper: '7' } };
    expect(c.titleOf(papers)).toBe('Papers');
    expect(c.trailOf(papers).map((s: Any) => s.label)).toEqual(['Exam 7', 'Papers']);
    expect(c.trailOf(papers)[0].location).toEqual({ place: 'papers', params: { subject: '3' } });
    expect(c.trailOf({ place: 'progress', params: { subject: '3' } }).map((s: Any) => s.label)).toEqual(['Exam 7', 'Progress']);
    // What Questions is narrowed to is kept in its address.
    const narrowed = { place: 'questions', params: { subject: '3', paper: '7', result: 'due' } };
    expect(S.stPlaceOfRoute(S.stRouteOfPlace(narrowed))).toEqual(narrowed);
    expect(c.titleOf({ place: 'plan', params: { plan: '2' } })).toBe('Sitting in May');
    expect(c.trailOf({ place: 'plan', params: { plan: '2' } }).map((s: Any) => s.label)).toEqual(['Exam 7', 'Sitting in May']);
    // Weak Spots and Marked are Questions, narrowed: an older address opens it so.
    expect(c.titleOf({ place: 'weak' })).toBe('Questions');
    expect(S.stRouteOfPlace({ place: 'weak' })).toEqual({ view: 'questions', result: 'poor' });
    expect(S.stRouteOfPlace({ place: 'marked' })).toEqual({ view: 'questions', starred: '1' });
    // A subject not read yet (a tab back with the app before Study read its subjects): Papers alone, the subject added once read.
    expect(c.trailOf({ place: 'papers', params: { subject: '9' } }).map((s: Any) => s.label)).toEqual(['Papers']);
  });

  it('a place goes to the places point, a thing to its own tab', async () => {
    const S = loadStudy();
    const { calls } = withApi(S, true);
    await S.stOpenPane({ view: 'papers', subjectId: 3, paperId: 7 });
    expect(calls.open.at(-1)[0]).toEqual({ tool: 'study', place: 'papers', params: { subject: '3', paper: '7' } });
    expect(calls.openEditor).toHaveLength(0);
    await S.stOpenPane({ view: 'session', sessionId: 5 });
    expect(calls.openEditor.at(-1)).toMatchObject({ typeId: 'study', instanceId: 'session-5' });
    expect(calls.open).toHaveLength(1);
  });

  it('on a host with no places point a place opens a tab of its own, as before', async () => {
    const S = loadStudy();
    const { calls } = withApi(S, false);
    expect(S.stPlacesOn()).toBe(false);
    await S.stOpenPane({ view: 'papers', subjectId: 3 });
    expect(calls.openEditor.at(-1)).toMatchObject({ typeId: 'study', instanceId: 'papers-3-0' });
  });

  it('turned off, the places are off with it', () => {
    const S = loadStudy();
    const { subs } = withApi(S, true);
    expect(S.stPlacesOn()).toBe(true);
    for (const d of subs) d.dispose();
    expect(S.stPlacesOn()).toBe(false);
  });

  it('every view a route names has its drawing', () => {
    const S = loadStudy();
    for (const view of ['home', 'papers', 'plan', 'questions', 'progress', 'setup', 'generating', 'session', 'results', 'review', 'learn']) {
      expect(typeof S.stViewRenderer(view), view).toBe('function');
    }
    expect(S.stViewRenderer('constructor')).toBeNull();
  });

  it('a sheet closed with nothing started brings back the tab it was opened from, not the tab beside it', async () => {
    const S = loadStudy();
    const focused: string[] = [];
    const openEditors = [{ id: 'parallx-community.study:study-place:main', isActive: true }, { id: 'core:database:worklog', isActive: false }];
    S.__testables.__setApi({ editors: { get openEditors() { return openEditors; }, focusEditor: async (id: string) => { focused.push(id); } } });
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    S.stNoteSheetOpener();
    // The sheet's tab closed and the editor brought forward the tab beside it: his is behind, its button hidden.
    openEditors[0].isActive = false; openEditors[1].isActive = true;
    opener.blur();
    S.stRefocusSubjectOpener();
    await new Promise((r) => setTimeout(r, 150));
    expect(focused).toEqual(['parallx-community.study:study-place:main']);
    // The refocus looks again every 50 ms for a second while the keys are nowhere. Give them a home and
    // let one look pass, so nothing of it runs on after the test (it then found no document: an unhandled error).
    opener.focus();
    await new Promise((r) => setTimeout(r, 120));
    opener.remove();
  });
});
