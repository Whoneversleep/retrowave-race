'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');

// Run the real game with a quiet DOM, clock and storage. No test hooks ship to players.
const source = readFileSync(resolve(__dirname, '../race.js'), 'utf8');

function createGame(saved = {}) {
  const elements = new Map();
  const storage = new Map(Object.entries(saved));
  const listeners = new Map();
  const element = () => ({
    hidden: false, textContent: '', dataset: {}, children: [], value: 0,
    style: { setProperty() {} },
    classList: { toggle() {}, add() {}, remove() {} },
    parentElement: { classList: { toggle() {} } },
    getContext: () => ({}),
    addEventListener() {}, setAttribute() {}, focus() {}, blur() {}, contains: () => false,
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
  });
  const document = {
    activeElement: null,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    createElement: element,
    querySelectorAll: () => [],
  };
  const sandbox = {
    document, URLSearchParams, Intl, performance,
    location: { search: '', hash: '' },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    requestAnimationFrame() {},
    matchMedia: () => ({ matches: false }),
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return {
    run: script => vm.runInContext(script, sandbox),
    emit: (type, event) => (listeners.get(type) ?? []).forEach(listener => listener(event)),
    elements, storage,
  };
}

test('a chain of impacts costs one hit and a later impact still costs health', () => {
  const game = createGame();
  const health = game.run(`
    race = newRace(); race.countdown = 0; race.v = 50;
    const contact = { axis: [1, 0], start: 20, end: 19.9, radius: 20 };
    const car = () => ({ z: 0, x: 12, v: 22, lane: 0 });
    resolveContact(car(), contact, 12, 30);
    resolveContact(car(), contact, -12, 30);
    const afterChain = race.hitsLeft;
    race.damageFor = 0;
    resolveContact(car(), contact, 12, 30);
    [afterChain, race.hitsLeft];
  `);
  assert.deepEqual(Array.from(health), [2, 1]);
});

test('a sustained contact does not cause repeated damage', () => {
  const game = createGame();
  assert.equal(game.run(`
    race = newRace(); race.v = 50;
    const car = { z: 0, x: 12, v: 22, lane: 0 };
    const contact = { axis: [1, 0], start: 20, end: 19.9, radius: 20 };
    resolveContact(car, contact, 12, 30);
    car.contact = true; race.damageFor = 0;
    resolveContact(car, contact, 12, 30);
    race.hitsLeft;
  `), 2);
});

test('high speed narrowing warning gives time and a direction to react', () => {
  const game = createGame();
  game.run(`start(); race.countdown = 0; race.v = CRUISE_LIMIT; race.z = 45; updateHud();`);
  assert.match(game.elements.get('route').textContent, /СУЖЕНИЕ/);
  assert.match(game.elements.get('route-detail').textContent, /ЛЕВЕЕ/);
  assert.equal(game.elements.get('route-detail').hidden, false);
});

test('driving tip stays out of the countdown and event message', () => {
  const game = createGame();
  game.run(`start(); race.elapsed = 0; updateHud();`);
  assert.equal(game.elements.get('driving-tip').hidden, true);
  game.run(`race.countdown = 0; race.noticeFor = .8; updateHud();`);
  assert.equal(game.elements.get('driving-tip').hidden, true);
  game.run(`race.noticeFor = 0; updateHud();`);
  assert.equal(game.elements.get('driving-tip').hidden, false);
});

test('pause clears held controls and leaves the current attempt intact', () => {
  const game = createGame();
  game.run(`start(); race.z = 73; race.v = 21; keys.add('gas'); keys.add('right'); setMode('paused');`);
  assert.equal(game.run('keys.size'), 0);
  game.run(`setMode('running');`);
  assert.equal(game.run('race.z'), 73);
  assert.equal(game.run('race.v'), 21);
  assert.equal(game.run('mode'), 'running');
});

test('hiding the document pauses driving and clears throttle', () => {
  const game = createGame();
  game.run(`start(); keys.add('gas'); document.hidden = true;`);
  game.emit('visibilitychange', {});
  assert.equal(game.run('mode'), 'paused');
  assert.equal(game.run('pressed("gas")'), false);
});

test('complete cargo transfer and cancellation retain the boxes already loaded', () => {
  const game = createGame();
  game.run(`
    start(EVENTS.cargo); race.countdown = 0;
    race.z = CARGO_ZONE_START + 20; race.course[0].choice = 1;
    for (let i = 0; i < 210; i++) updateCargo(STEP);
  `);
  const loaded = game.run('race.cargo.boxes');
  assert.ok(loaded > 0 && loaded < 6);
  game.run(`keys.add('gas'); updateCargo(STEP);`);
  assert.equal(game.run('race.cargo.boxes'), loaded);
  assert.equal(game.run('race.cargo.transfer'), 0);
  game.run(`
    keys.clear();
    for (let i = 0; i < 1100; i++) updateCargo(STEP);
  `);
  assert.equal(game.run('race.cargo.phase'), 'delivery');
  assert.equal(game.run('race.cargo.boxes'), 6);
  game.run(`
    race.z = SECTION_LENGTH + CARGO_ZONE_START + 20; race.course[1].choice = 1;
    for (let i = 0; i < 800 && mode === 'running'; i++) updateCargo(STEP);
  `);
  assert.equal(game.run('race.cargo.phase'), 'done');
  assert.equal(game.run('mode'), 'finished');
  assert.equal(game.storage.has('last-light-progress-v1'), false);
});

test('ending a run stores results and a new game restores records and garage', () => {
  const game = createGame();
  game.run(`
    start(); race.score = 7200; race.passes = 12; race.bestStreak = 7; race.z = 1700;
    profile.paint = 'midnight'; profile.spoiler = true; writeSave(PROFILE_KEY, profile);
    setMode('lost');
  `);
  const returned = createGame(Object.fromEntries(game.storage));
  assert.equal(returned.run('progress.bestScore'), 7200);
  assert.equal(returned.run('progress.previous.passes'), 12);
  assert.equal(returned.run('profile.paint'), 'midnight');
  assert.equal(returned.run('profile.spoiler'), true);
  assert.equal(returned.run('mode'), 'intro');
});

test('a cargo overtake leaves ordinary scores and personal records untouched', () => {
  const game = createGame();
  game.run(`start(EVENTS.cargo); scoreOvertake(2);`);
  assert.equal(game.run('race.score'), 0);
  assert.equal(game.run('race.passes'), 0);
  assert.equal(game.storage.has('last-light-progress-v1'), false);
});

test('both fork choices stay on their selected road and generate a matching next section', () => {
  const main = createGame();
  const highway = main.run(`
    race = newRace(); race.z = EXIT_CHOICE; race.x = 0;
    chooseRoad();
    [race.course[0].choice, race.course[1].scenic, race.course[1].entry];
  `);
  assert.equal(highway[0], 0);
  assert.equal(highway[1], false);
  assert.ok(Math.abs(highway[2]) < 1e-9);

  const exit = createGame();
  const sideRoad = exit.run(`
    race = newRace(); race.z = EXIT_CHOICE;
    race.x = exitOffset(race.course[0], EXIT_CHOICE);
    chooseRoad();
    [race.course[0].choice, race.course[1].scenic, race.x, race.course[1].entry, race.course[0].side];
  `);
  assert.equal(sideRoad[0], 1);
  assert.equal(sideRoad[1], true);
  assert.ok(Math.abs(sideRoad[2]) < 1e-9);
  assert.ok(Math.abs(sideRoad[3] - sideRoad[4] * 335) < 1e-9);
});

test('skid marks appear while sliding or braking hard and fade away', () => {
  const game = createGame();
  const result = game.run(`
    race = newRace(); race.v = 40; race.markTimer = 0;
    race.slip = .6; race.braking = false;
    updateMarks(STEP);
    const sliding = race.marks.length;
    race.marks = []; race.slip = 0; race.braking = false; race.markTimer = 0;
    for (let i = 0; i < 240; i++) updateMarks(STEP);
    const cruising = race.marks.length;
    race.v = 40; race.braking = true; race.markTimer = 0;
    updateMarks(STEP);
    const braking = race.marks.length;
    [sliding, cruising, braking];
  `);
  assert.deepEqual(Array.from(result), [2, 0, 2]);
});

test('skid marks expire and never grow without bound', () => {
  const game = createGame();
  const result = game.run(`
    race = newRace(); race.v = 40; race.slip = .8; race.markTimer = 0;
    race.marks = Array.from({ length: 400 }, () => ({ z: 1, x: 0, age: 0, strength: 1 }));
    updateMarks(STEP);
    const capped = race.marks.length;
    race.marks = [{ z: 1, x: 0, age: 0, strength: 1 }];
    race.slip = 0; race.braking = false;
    for (let i = 0; i < 400; i++) updateMarks(STEP);
    [capped, race.marks.length, MARK_LIMIT];
  `);
  assert.equal(result[0], result[2]);
  assert.equal(result[1], 0);
});

test('a new race starts without marks from the previous run', () => {
  const game = createGame();
  game.run(`race = newRace(); race.marks.push({ z: 1, x: 0, age: 0, strength: 1 });`);
  assert.equal(game.run('newRace().marks.length'), 0);
});

test('drafting charges behind an aligned car and fires a slingshot on release', () => {
  const game = createGame();
  const out = game.run(`
    race = newRace(); race.countdown = 0; race.v = 80; race.x = 0; race.hitsLeft = 3;
    race.offroad = false; race.damageFor = 0;
    race.traffic = [{ z: race.z + 40, x: 0, v: 22, lane: 0, branch: 0 }];
    for (let i = 0; i < 80; i++) updateDraft(STEP);
    const drafting = race.drafting, charge = race.draftCharge;
    race.traffic = [];
    updateDraft(STEP);
    [drafting, charge, race.boost, race.draftCharge, BOOST_TIME];
  `);
  assert.equal(out[0], true);
  assert.equal(out[1], 1);
  assert.equal(out[2], out[4]);
  assert.equal(out[3], 0);
});

test('drafting needs alignment and never engages in the cargo run', () => {
  const game = createGame();
  const out = game.run(`
    race = newRace(); race.countdown = 0; race.v = 80; race.x = 0; race.hitsLeft = 3; race.offroad = false;
    race.traffic = [{ z: race.z + 40, x: 60, v: 22, lane: 1, branch: 0 }];
    for (let i = 0; i < 80; i++) updateDraft(STEP);
    const beside = [race.drafting, race.draftCharge];
    race.traffic = [{ z: race.z - 40, x: 0, v: 22, lane: 0, branch: 0 }];
    for (let i = 0; i < 80; i++) updateDraft(STEP);
    const behind = race.draftCharge;
    start(EVENTS.cargo); race.countdown = 0; race.v = 20; race.x = 0;
    race.traffic = [{ z: race.z + 30, x: 0, v: 10, lane: 0, branch: 0 }];
    for (let i = 0; i < 80; i++) updateDraft(STEP);
    [beside[0], beside[1], behind, race.drafting, race.draftCharge];
  `);
  assert.equal(out[0], false);
  assert.equal(out[1], 0);
  assert.equal(out[2], 0);
  assert.equal(out[3], false);
  assert.equal(out[4], 0);
});

test('a slingshot raises the limit briefly and settles back to 300 km/h', () => {
  const game = createGame();
  const out = game.run(`
    start(); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
    race.v = CRUISE_LIMIT; race.boost = BOOST_TIME; race.z = 40;
    keys.add('gas');
    for (let i = 0; i < 90; i++) update(STEP);
    const peak = race.v;
    for (let i = 0; i < 240; i++) update(STEP);
    [peak, race.v, CRUISE_LIMIT, CRUISE_LIMIT * (1 + BOOST_SPEED)];
  `);
  assert.ok(out[0] > out[2] * 1.03, `boost should exceed cruise (${out[0]})`);
  assert.ok(out[0] <= out[3] + 1e-6, `boost should stay within its raised limit (${out[0]} > ${out[3]})`);
  assert.ok(out[1] <= out[2] + 1e-6, `speed should settle back (${out[1]})`);
});

test('a hit or a trip off-road cancels the slingshot', () => {
  const game = createGame();
  const out = game.run(`
    race = newRace(); race.v = 80; race.x = 0; race.hitsLeft = 3;
    race.draftCharge = 1; race.traffic = []; race.damageFor = .4;
    updateDraft(STEP);
    const afterHit = race.boost;
    race.damageFor = 0; race.draftCharge = 1; race.x = HALF_ROAD + 40;
    updateDraft(STEP);
    [afterHit, race.boost, race.draftCharge];
  `);
  assert.equal(out[0], 0);
  assert.equal(out[1], 0);
  assert.ok(out[2] < 1);
});

test('the speed panel names drafting and boost', () => {
  const game = createGame();
  game.run(`start(); race.countdown = 0; race.drafting = true; race.draftCharge = .6; race.boost = 0; updateHud();`);
  assert.equal(game.elements.get('speed-caption').textContent, 'В СТРУЕ');
  game.run(`race.boost = 1; updateHud();`);
  assert.equal(game.elements.get('speed-caption').textContent, 'РЫВОК');
  game.run(`race.boost = 0; race.drafting = false; updateHud();`);
  assert.equal(game.elements.get('speed-caption').textContent, 'КМ/Ч');
});

test('an active boost and its charge are cleared by damage, shoulder or cargo', () => {
  for (const condition of ['race.damageFor = .4', 'race.x = HALF_ROAD + 40', 'race.hitsLeft = 0', 'race.cargo = {}']) {
    const game = createGame();
    const result = game.run(`
      race = newRace(); race.v = 60; race.boost = 1; race.draftCharge = 1; race.drafting = true;
      ${condition}; updateDraft(STEP);
      [race.boost, race.draftCharge, race.drafting];
    `);
    assert.deepEqual(Array.from(result), [0, 0, false], condition);
  }
});

test('damage recovery never charges a fresh draft behind traffic', () => {
  const game = createGame();
  assert.equal(game.run(`
    race = newRace(); race.v = 60; race.damageFor = .5;
    race.traffic = [{ z: 60, x: 0, v: 22, branch: 0 }];
    updateDraft(STEP); race.draftCharge;
  `), 0);
});

test('a short steering press is responsive at low speed in both vehicles', () => {
  for (const event of ['null', 'EVENTS.cargo']) {
    const game = createGame();
    const displacement = game.run(`
      start(${event}); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
      race.v = 10; keys.add('gas'); keys.add('right');
      for (let i = 0; i < 18; i++) update(STEP);
      race.x;
    `);
    assert.ok(displacement > 1 && displacement < 1.25, `малоскоростной отклик: ${displacement}`);
  }
});

test('high speed steering keeps its original trajectory', () => {
  for (const [speed, expected] of [[150, 3.10161036850994], [240, 2.8233265135672623]]) {
    const game = createGame();
    const displacement = game.run(`
      start(); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
      race.v = ${speed} / 3.6; keys.add('gas'); keys.add('right');
      for (let i = 0; i < 18; i++) update(STEP);
      race.x;
    `);
    assert.ok(Math.abs(displacement - expected) < 1e-8);
  }
});

test('cargo approach distinguishes rolling closer from the braking window', () => {
  const game = createGame();
  game.run(`start(EVENTS.cargo); race.countdown = 0; race.course[0].choice = 1; race.z = 1300; race.x = 0; race.v = 5; updateHud();`);
  assert.match(game.elements.get('route-detail').textContent, /ПОДЪЕДЬ К ЗОНЕ/);
  game.run(`race.z = 1335; race.v = CARGO_SPEED_LIMIT; updateHud();`);
  assert.match(game.elements.get('route-detail').textContent, /ОТПУСТИ ГАЗ/);
  game.run(`race.z = 1400; race.v = 0; race.x = 40; updateHud();`);
  assert.match(game.elements.get('route-detail').textContent, /В ЦЕНТР ЗОНЫ/);
});

test('draft readiness is explained without adding a new control', () => {
  const game = createGame();
  game.run(`start(); race.countdown = 0; race.elapsed = 12; race.drafting = true; race.draftCharge = 1; updateHud();`);
  assert.equal(game.elements.get('driving-tip').hidden, false);
  assert.match(game.elements.get('driving-tip').textContent, /СМЕСТИСЬ/);
  game.run(`race.boosts = 1; updateHud();`);
  assert.equal(game.elements.get('driving-tip').hidden, true);
});

test('safe overtakes celebrate their series without changing score or multiplier', () => {
  const game = createGame();
  const result = game.run(`
    start(); race.countdown = 0;
    for (let i = 0; i < 3; i++) scoreOvertake(40);
    const third = race.rewards[2];
    updateRewardHud(third);
    race.streak = 0;
    [race.score, race.multiplier, third.streak, third.milestone, third.remaining];
  `);
  assert.deepEqual(Array.from(result), [300, 1, 3, true, 1.25]);
  assert.equal(game.elements.get('reward-bonus').hidden, false);
  assert.match(game.elements.get('reward-bonus').textContent, /ЧИСТАЯ СЕРИЯ · 3/);
  assert.match(game.elements.get('reward').className, /reward-milestone/);
});

test('collision cancels boost immediately, without waiting for another update', () => {
  const game = createGame();
  assert.equal(game.run(`
    race = newRace(); race.v = 60; race.boost = 1; race.draftCharge = 1;
    resolveContact({ z: 0, x: 12, v: 22, lane: 0 },
      { axis: [1, 0], start: 20, end: 19.9, radius: 20 }, 12, 30);
    race.boost;
  `), 0);
});

test('releasing the throttle in the advised cargo braking window reaches the zone', () => {
  const game = createGame();
  const result = game.run(`
    start(EVENTS.cargo); race.countdown = 0; race.course[0].choice = 1;
    race.z = 1335; race.v = CARGO_SPEED_LIMIT; race.traffic = []; race.nextTrafficAt = Infinity;
    clearControls();
    for (let i = 0; i < 240 && race.v > 0; i++) update(STEP);
    [race.z >= CARGO_ZONE_START && race.z <= CARGO_ZONE_END, race.v, Math.abs(race.x) <= 28];
  `);
  assert.deepEqual(Array.from(result), [true, 0, true]);
});

test('draft tip yields to pause, damage, notices and overtake rewards', () => {
  for (const state of ["setMode('paused')", 'race.damageFor = .3', "announce('УДАР', 1)", 'scoreOvertake(12)']) {
    const game = createGame();
    game.run(`start(); race.countdown = 0; race.elapsed = 12; race.drafting = true; race.draftCharge = 1; ${state}; updateHud();`);
    assert.equal(game.elements.get('driving-tip').hidden, true, state);
  }
});

test('malformed saves fall back to usable defaults', () => {
  const game = createGame({
    'last-light-progress-v1': '{broken',
    'last-light-profile-v1': JSON.stringify({ paint: 'missing', mastery: ['unknown'], daily: {} }),
  });
  assert.equal(game.run('profile.paint'), 'player');
  assert.equal(game.run('profile.mastery.length'), 0);
  assert.equal(game.run('progress.bestScore'), 0);
});
