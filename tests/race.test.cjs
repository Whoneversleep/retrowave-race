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
  assert.equal(game.storage.has('last-light-progress-v2'), false);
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
  assert.equal(game.storage.has('last-light-progress-v2'), false);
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

test('slipstream reaches 202.5 units and awards flat points once on release', () => {
  const game = createGame();
  const result = game.run(`
    race = newRace(); race.countdown = 0; race.v = 80; race.x = 0; race.hitsLeft = 3;
    race.streak = 6; race.multiplier = 3;
    race.traffic = [{ z: race.z + 202.51, x: 0, v: 22, lane: 0, branch: 0 }];
    updateDraft(STEP);
    const outside = race.draftCharge;
    race.traffic[0].z = race.z + 202.5;
    for (let i = 0; i < 80; i++) updateDraft(STEP);
    const charged = race.drafting && race.draftCharge === 1;
    race.x = 45;
    updateDraft(STEP);
    const activated = race.boost === BOOST_TIME && race.draftCharge === 0;
    for (let i = 0; i < 80; i++) updateDraft(STEP);
    const reward = race.rewards[0];
    [outside, charged, activated, race.score, race.multiplier, race.streak,
      race.boosts, race.rewards.length, reward?.points, race.notice];
  `);
  assert.deepEqual(Array.from(result), [0, true, true, 2, 3, 6, 1, 1, 2, '']);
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

test('the speed panel names slipstream while the activation only shows points', () => {
  const game = createGame();
  game.run(`start(); race.countdown = 0; race.drafting = true; race.draftCharge = .6; race.boost = 0; updateHud();`);
  assert.equal(game.elements.get('speed-caption').textContent, 'СПЛИТСТРИМ');
  game.run(`race.v = 60; race.traffic = []; race.draftCharge = 1; updateDraft(STEP); updateHud();`);
  assert.equal(game.elements.get('speed-caption').textContent, 'КМ/Ч');
  assert.equal(game.elements.get('message').textContent, '');
  assert.equal(game.elements.get('reward-points').textContent, '+2');
  assert.equal(game.elements.get('reward-title').hidden, true);
  assert.equal(game.elements.get('reward-bonus').hidden, true);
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

test('high speed corrections stay usable without instantaneous lateral motion', () => {
  const displacements = [];
  for (const speed of [150, 240]) {
    const game = createGame();
    const result = game.run(`
      start(); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
      race.v = ${speed} / 3.6; keys.add('gas'); keys.add('right');
      update(STEP);
      const initial = race.lateral;
      for (let i = 1; i < 18; i++) update(STEP);
      [initial, race.x, race.lateral, race.yaw];
    `);
    const [initial, displacement, lateral, yaw] = result;
    // За 150 мс достаточно смещения для коррекции, но не прыжка через полосу.
    assert.ok(displacement > 2 && displacement < 3.5, `${speed}: ${displacement}`);
    assert.ok(initial > 0 && initial < 3 && lateral > initial * 5);
    assert.ok(yaw > 0 && yaw < .2);
    displacements.push(displacement);
  }
  assert.ok(displacements[1] < displacements[0], 'на высокой скорости руль не становится резче');
});

test('cargo keeps its previous steering trajectory', () => {
  const game = createGame();
  const displacement = game.run(`
    start(EVENTS.cargo); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
    race.v = 150 / 3.6; keys.add('gas'); keys.add('right');
    for (let i = 0; i < 18; i++) update(STEP);
    race.x;
  `);
  assert.ok(Math.abs(displacement - 3.10161036850994) < 1e-8);
});

test('countersteering preserves inertia then arrests a high speed slide', () => {
  const game = createGame();
  const result = game.run(`
    start(); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
    race.v = 65; keys.add('gas'); keys.add('right');
    for (let i = 0; i < 30; i++) update(STEP);
    const before = race.lateral;
    keys.delete('right'); keys.add('left'); update(STEP);
    const immediately = race.lateral;
    let crossing = 0, peakSlip = 0;
    for (let i = 0; i < 60; i++) {
      update(STEP); peakSlip = Math.max(peakSlip, race.slip);
      if (!crossing && race.lateral < 0) crossing = (i + 2) * STEP;
    }
    [before, immediately, crossing, peakSlip, race.yaw, race.offroad];
  `);
  const [before, immediately, crossing, slip, yaw, offroad] = result;
  assert.ok(before > 40 && immediately > 0 && immediately < before);
  assert.ok(crossing > .15 && crossing < .45, `погашение заноса: ${crossing} с`);
  assert.ok(slip > .2 && slip < .7);
  assert.ok(yaw < 0);
  assert.equal(offroad, false);
});

test('letting go of steering settles lateral speed and yaw without oscillation', () => {
  const game = createGame();
  const result = game.run(`
    race = newRace(); race.v = 65;
    for (let i = 0; i < 30; i++) updateSportsHandling(STEP, 1, 0, 1, .8, 1);
    const moving = race.lateral;
    updateSportsHandling(STEP, 0, 0, 1, .8, 1);
    const immediate = race.lateral;
    for (let i = 0; i < 240; i++) updateSportsHandling(STEP, 0, 0, 1, .8, 1);
    [moving, immediate, race.lateral, race.yaw, race.slip];
  `);
  assert.ok(result[1] > 0 && result[1] < result[0]);
  assert.ok(Math.abs(result[2]) < .01 && Math.abs(result[3]) < .001 && result[4] < .001);
});

test('shoulder grip limits lateral force and makes sliding more visible', () => {
  const results = [1, .52].map(grip => {
    const game = createGame();
    return game.run(`
      race = newRace(); race.v = 65;
      for (let i = 0; i < 12; i++) updateSportsHandling(STEP, 1, 0, ${grip}, .8, 1);
      [race.lateral, race.slip];
    `);
  });
  assert.ok(results[1][0] < results[0][0] * .65);
  assert.ok(results[1][1] > results[0][1]);
});

test('throttle and lift-off transfer weight and suspension pitch in opposite directions', () => {
  const game = createGame();
  const result = game.run(`
    start(); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
    keys.add('gas'); update(STEP); const firstAcceleration = race.acceleration;
    for (let i = 1; i < 120; i++) update(STEP);
    const accelerating = [race.weightTransfer.longitudinal, race.suspension.pitch];
    keys.clear();
    for (let i = 0; i < 60; i++) update(STEP);
    [firstAcceleration, ...accelerating, race.weightTransfer.longitudinal, race.suspension.pitch];
  `);
  assert.ok(result[0] > 0 && result[0] < 5, 'тяга набирается, а не включается ступенью');
  assert.ok(result[1] > .4 && result[2] > .03);
  assert.ok(result[3] < -.5 && result[4] < -.03);
});

test('sports acceleration, stopping and restart remain within a controllable envelope', () => {
  const game = createGame();
  const result = game.run(`
    start(); race.countdown = 0; race.traffic = []; race.nextTrafficAt = Infinity;
    keys.add('gas'); let accelerationTime = 0;
    while (race.v < CRUISE_LIMIT && accelerationTime < 7) { update(STEP); accelerationTime += STEP; }
    const topSpeed = race.v;
    race.v = 250 / 3.6; keys.clear(); let stopTime = 0;
    while (race.v > 0 && stopTime < 4) { update(STEP); stopTime += STEP; }
    race.lateral = 5; race.yawRate = .3;
    for (let i = 0; i < 120; i++) update(STEP);
    const stopped = [race.v, race.lateral, race.yawRate];
    start(); [accelerationTime, stopTime, topSpeed, ...stopped,
      race.acceleration, race.yawRate, race.weightTransfer.longitudinal, race.weightTransfer.lateral];
  `);
  assert.ok(result[0] > 4 && result[0] < 5);
  assert.ok(result[1] > 1.7 && result[1] < 2);
  assert.equal(result[2], 300 / 3.6);
  assert.ok(Array.from(result).slice(3).every(value => value === 0));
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

test('safe overtakes raise the multiplier after each three clean passes', () => {
  const game = createGame();
  const result = game.run(`
    start(); race.countdown = 0;
    for (let i = 0; i < 3; i++) scoreOvertake(40);
    const third = race.rewards[2];
    updateRewardHud(third);
    race.streak = 0;
    [race.score, race.multiplier, third.streak, third.milestone, third.remaining];
  `);
  assert.deepEqual(Array.from(result), [3, 2, 3, true, 1.25]);
  assert.equal(game.elements.get('reward-bonus').hidden, false);
  assert.equal(game.elements.get('reward-bonus').textContent, '×1 → ×2 · СЕРИЯ 3');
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

test('new score tiers are small, use the current multiplier and cap at five', () => {
  const game = createGame();
  const first = game.run(`
    start(); scoreOvertake(40); scoreOvertake(12); scoreOvertake(3);
    [race.score, race.multiplier, ...race.rewards.map(r => r.points)];
  `);
  assert.deepEqual(Array.from(first), [6, 2, 1, 2, 3]);
  game.run('for (let i = 0; i < 30; i++) scoreOvertake(40); updateHud();');
  assert.equal(game.run('race.multiplier'), 5);
  assert.match(game.elements.get('score-series').textContent, /МАКС. ×5/);
  assert.equal(game.run('race.rewards.at(-1).points'), 5);
});

test('contact or brush resets multiplier but never removes banked points', () => {
  for (const contact of [
    'brushTraffic({ x: 12 }, 12, 0)',
    'resolveContact({ z: 0, x: 12, v: 22, lane: 0 }, { axis: [1, 0], start: 20, end: 19.9, radius: 20 }, 12, 30)',
  ]) {
    const game = createGame();
    const result = game.run(`
      start(); race.v = 60; for (let i = 0; i < 6; i++) scoreOvertake(40);
      const banked = race.score; ${contact};
      [race.score === banked, race.multiplier, race.streak, race.rewards.length];
    `);
    assert.deepEqual(Array.from(result), [true, 1, 0, 0]);
  }
});

test('legacy points stay archived while distance, streak and garage survive the new scale', () => {
  const legacy = JSON.stringify({ bestScore: 18000, bestDistance: 3600, bestStreak: 14,
    previous: { score: 9000, passes: 9, distance: 2000, streak: 7 } });
  const game = createGame({ 'last-light-progress-v1': legacy,
    'last-light-profile-v1': JSON.stringify({ paint: 'midnight', spoiler: true, mastery: ['overtake'] }) });
  assert.equal(game.run('progress.bestScore'), 0);
  assert.equal(game.run('progress.previous'), null);
  assert.equal(game.run('progress.bestDistance'), 3600);
  assert.equal(game.run('progress.bestStreak'), 14);
  game.run('start(); scoreOvertake(40); setMode("lost");');
  assert.equal(game.storage.get('last-light-progress-v1'), legacy);
  const returned = createGame(Object.fromEntries(game.storage));
  assert.equal(returned.run('progress.bestScore'), 1);
  assert.equal(returned.run('progress.bestDistance'), 3600);
  assert.equal(returned.run('progress.bestStreak'), 14);
  assert.equal(returned.run('profile.paint'), 'midnight');
  assert.equal(returned.run('profile.spoiler'), true);
});

test('drift marks follow both rear wheel centres when the car rotates', () => {
  const game = createGame();
  const marks = game.run(`
    race = newRace(EVENTS.drift); race.z = 200; race.x = 0; race.v = 35;
    race.yaw = Math.PI / 2; race.slip = .8; updateMarks(STEP);
    race.marks.map(({x, z}) => [x, z]);
  `);
  assert.ok(Math.abs(marks[0][0] - marks[1][0]) < .001);
  assert.ok(marks[0][0] < -20);
  assert.ok(Math.abs(marks[0][1] - marks[1][1]) > 10);
});

test('excessive drift angle triggers a spin, slows the car and returns control', () => {
  const game = createGame();
  const result = game.run(`
    start(EVENTS.drift); race.countdown = 0; race.v = 35; race.yaw = 1.24;
    keys.add('right'); for (let i = 0; i < 30 && !race.driftSpin; i++) update(STEP);
    const triggered = Boolean(race.driftSpin), initial = race.v;
    keys.clear(); for (let i = 0; i < 45; i++) update(STEP);
    const halfwayYaw = race.yaw, slowed = race.v;
    for (let i = 0; i < 150 && race.driftSpin; i++) update(STEP);
    [triggered, initial, halfwayYaw, slowed, race.yaw, Boolean(race.driftSpin)];
  `);
  assert.equal(result[0], true);
  assert.ok(result[2] > 1.5 && result[3] < result[1]);
  assert.equal(result[5], false);
  assert.equal(result[4], 0);
});

test('drift angle produces stronger lateral motion in either direction', () => {
  const game = createGame();
  const values = game.run(`
    const driftLateral = angle => {
      race = newRace(EVENTS.drift); race.v = 35; race.yaw = angle;
      for (let i = 0; i < 120; i++) updateDriftHandling(STEP, 0, 0, 1, 1);
      return race.lateral;
    };
    [driftLateral(.15), driftLateral(.7), driftLateral(-.7)];
  `);
  assert.ok(values[1] > values[0] * 2 && values[1] > 15);
  assert.ok(values[2] < -15);
});

test('drift self-turn is stronger and nonlinear in either direction', () => {
  const game = createGame();
  const rates = game.run(`
    const rateAt = (angle, elapsed = 0) => {
      race = newRace(EVENTS.drift); race.v = 35; race.yaw = angle; race.elapsed = elapsed;
      updateDriftHandling(STEP, 0, 0, 1, 1);
      return race.yawRate / (1 - Math.exp(-11 * STEP));
    };
    [rateAt(.3), rateAt(.6), rateAt(-.6), rateAt(.6, .2), rateAt(.6, .7), rateAt(0, .2)];
  `);
  const previous = angle => angle * .44 * (1 - (angle / 1.25) ** 2);
  assert.ok(rates[0] > previous(.3) * 1.3);
  assert.ok(rates[1] > previous(.6) * 1.3);
  assert.ok(rates[1] < rates[0] * 2, 'усиление зависит от угла нелинейно');
  assert.ok(Math.abs(rates[1] + rates[2]) < 1e-9);
  assert.ok(rates[3] > rates[1] && rates[4] < rates[1]);
  assert.equal(rates[5], 0, 'на прямой нет самопроизвольного рыскания');
});

test('drift transitions carry angular momentum and gently turn into the slide', () => {
  const game = createGame();
  const result = game.run(`
    start(EVENTS.drift); race.v = 35; race.yaw = .35; race.yawRate = 0;
    for (let i = 0; i < 30; i++) updateDriftHandling(STEP, 0, 0, 1, 1);
    const selfTurned = race.yaw;
    for (let i = 0; i < 30; i++) updateDriftHandling(STEP, 1, 0, 1, 1);
    const before = race.yaw;
    updateDriftHandling(STEP, -1, 0, 1, 1);
    const first = race.yaw;
    for (let i = 0; i < 45; i++) updateDriftHandling(STEP, -1, 0, 1, 1);
    [selfTurned, before, first, race.yaw];
  `);
  assert.ok(result[0] > .35 && result[0] < .42);
  assert.ok(result[2] > result[1], 'вращение не должно меняться мгновенно');
  assert.ok(result[3] < result[2], 'обратный руль должен начать перекладку');
});

test('drift retains its angle on throttle, straightens under braking and moves according to yaw', () => {
  const game = createGame();
  const result = game.run(`
    start(EVENTS.drift); race.countdown = 0; race.v = 35;
    keys.add('right'); for (let i = 0; i < 45; i++) update(STEP);
    keys.delete('right'); const angle = race.yaw;
    for (let i = 0; i < 45; i++) update(STEP);
    const retained = race.yaw, lateral = race.lateral;
    keys.add('brake'); for (let i = 0; i < 45; i++) update(STEP);
    [angle, retained, lateral, race.yaw];
  `);
  assert.ok(result[0] > .4);
  assert.ok(result[1] > result[0] * .9, `угол под газом: ${result[0]} → ${result[1]}`);
  assert.ok(result[2] > 0, `боковая скорость: ${result[2]}`);
  assert.ok(result[3] < result[1] * .6, `угол при торможении: ${result[1]} → ${result[3]}`);
});

test('drift accelerates automatically, brakes, and reverses its angle with inertia', () => {
  const game = createGame();
  const result = game.run(`
    start(EVENTS.drift); race.countdown = 0;
    for (let i = 0; i < 180; i++) update(STEP);
    const accelerated = race.v;
    keys.add('right'); for (let i = 0; i < 35; i++) update(STEP);
    const right = race.driftAngle;
    keys.delete('right'); keys.add('left'); update(STEP);
    const transition = race.driftAngle;
    for (let i = 0; i < 65; i++) update(STEP);
    const left = race.driftAngle;
    keys.add('brake'); const beforeBrake = race.v;
    for (let i = 0; i < 25; i++) update(STEP);
    [accelerated, right, transition, left, beforeBrake, race.v, race.traffic.length];
  `);
  assert.ok(result[0] > 10 && result[1] > .2 && result[2] > 0 && result[3] < -.2, `состояние: ${result}`);
  assert.ok(result[5] < result[4]);
  assert.equal(result[6], 0);
});

test('drift extends its track, pauses and retains the selected mode', () => {
  const game = createGame();
  game.run(`start(EVENTS.drift); race.countdown = 0; race.z = SECTION_LENGTH * 3; update(STEP);`);
  assert.ok(game.run('race.course.length') >= 5);
  assert.equal(game.run('race.course.every(section => section.drift && section.choice === 0)'), true);
  game.run(`keys.add('brake'); togglePause();`);
  assert.equal(game.run('keys.size'), 0);
  assert.equal(game.run('returnEvent() === EVENTS.drift'), true);
  game.run(`togglePause(); start(race.event, true);`);
  assert.equal(game.run('race.kind'), 'drift');
});

test('equal increases in drift angle cause larger speed losses near the spin limit', () => {
  const game = createGame();
  const speeds = game.run(`
    const speedAt = angle => {
      start(EVENTS.drift); race.countdown = 0;
      for (let i = 0; i < 720; i++) {
        // Удерживаем заданный угол и остаёмся на асфальте для сравнения.
        race.x = 0; race.yaw = angle; race.yawRate = 0;
        update(STEP);
      }
      return race.v * KM_PER_HOUR;
    };
    [speedAt(0), speedAt(.4), speedAt(.8), speedAt(1.2), speedAt(-1.2)];
  `);
  assert.ok(speeds[0] > 249 && speeds[0] <= 250, `максимальная скорость: ${speeds[0]}`);
  const [shallow, medium, nearLimit] = speeds.slice(1, 4).map((speed, i) => speeds[i] - speed);
  assert.ok(shallow > 5 && medium > shallow * 2 && nearLimit > medium * 1.4, `скорости: ${speeds}`);
  const expectedNearLimit = 250 * (1 - .42 / 1.3 * (1.2 / 1.25) ** 2);
  assert.ok(Math.abs(speeds[3] - expectedNearLimit) < .2, `скорость у предельного угла: ${speeds[3]}`);
  assert.ok(Math.abs(speeds[3] - speeds[4]) < .1);
});

test('drift sheds speed fastest near the spin limit even from the same starting speed', () => {
  const game = createGame();
  const losses = game.run(`
    const lossAt = angle => {
      start(EVENTS.drift); race.countdown = 0;
      race.v = DRIFT_SPEED_LIMIT;
      race.driftTransmission.gear = selectEngineGear(0, race.v);
      for (let i = 0; i < 30; i++) {
        race.x = 0; race.yaw = angle; race.yawRate = 0;
        update(STEP);
      }
      return (DRIFT_SPEED_LIMIT - race.v) * KM_PER_HOUR;
    };
    [lossAt(.4), lossAt(.8), lossAt(1.2)];
  `);
  assert.ok(losses[0] > 0 && losses[1] > losses[0] && losses[2] > losses[1], `потери скорости: ${losses}`);
});

test('drift shifts interrupt traction and pitch the body with audio muted', () => {
  const game = createGame();
  const shifts = game.run(`
    const shiftAt = (speed, previousGear, brake) => {
      start(EVENTS.drift); race.countdown = 0; race.v = speed;
      race.driftTransmission.gear = previousGear;
      if (brake) keys.add('brake');
      update(STEP);
      const {gear, rpmDrop, shiftTime} = race.driftTransmission;
      const firstStep = [gear, rpmDrop, shiftTime, race.v - speed, race.suspension.pitchVelocity];
      for (let i = 0; i < 25; i++) update(STEP);
      return [...firstStep, race.driftTransmission.shiftTime];
    };
    muted = true;
    [shiftAt(12.01, 0, false), shiftAt(12.01, 1, false), shiftAt(9.3, 1, true), shiftAt(9.3, 0, true)];
  `);
  const [up, steadyGas, down, steadyBrake] = shifts;
  assert.equal(up[0], 1);
  assert.equal(down[0], 0);
  assert.ok(up[1] > 0 && down[1] < 0 && up[2] > 0 && down[2] > 0);
  assert.ok(up[3] > 0 && up[3] < steadyGas[3]);
  assert.ok(down[3] < steadyBrake[3]);
  assert.ok(up[4] < -.1 && down[4] < -.1);
  assert.equal(up[5], 0);
  assert.equal(down[5], 0);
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
