'use strict';

const byId = (id) => document.getElementById(id);
const ctx = byId('race').getContext('2d');
const hud = Object.fromEntries(['hud', 'hud-dome', 'durability', 'health-lamps', 'speed', 'velocity',
  'route', 'message', 'score', 'multiplier', 'reward', 'reward-title', 'reward-points', 'reward-bonus',
  'hud-challenge', 'challenge-label', 'challenge-percent', 'challenge-progress', 'route-detail']
  .map((id) => [id, byId(id)]));
const overlay = byId('overlay');
const gameScreen = byId('game-screen');
const pauseButton = byId('pause');
const soundButton = byId('sound');
const musicButton = byId('music');
const playButton = byId('play');
const challengeButton = byId('challenge');
const garageButton = byId('garage');
const menuButton = byId('menu');
const resumeButton = byId('resume');
const saveGoalButton = byId('goal-save');
const progressDetail = byId('result-progress');
const resultStats = byId('result-stats');
const masteryDetail = byId('result-mastery');
const modePicker = byId('mode-picker');
const garagePicker = byId('garage-picker');
const garagePreview = byId('garage-preview');
const playtest = new URLSearchParams(location.search).get('playtest');
const PLAYTEST_LABELS = {
  classic: 'исходный', progress: 'с прогрессом',
  'exit-repeat': 'фокус на «Повторить»', 'exit-heading': 'фокус на заголовке',
};
const exitPlaytest = playtest === 'exit-repeat' || playtest === 'exit-heading';
const testResults = Object.hasOwn(PLAYTEST_LABELS, playtest)
  ? { finished: 0, repeats: 0, returns: 0, attempts: [] }
  : null;
const PROGRESS_KEY = 'last-light-progress-v1';
const PROFILE_KEY = 'last-light-profile-v1';
const MUSIC_KEY = 'last-light-music-muted';
const ENGINE_GEARS = [12, 25, 39, 54, 70, 300 / 3.6];

const WIDTH = 320;
const HEIGHT = 224;
const HALF_ROAD = 86;
const CAMERA_DISTANCE = 75;
const KM_PER_HOUR = 3.6;
const CRUISE_LIMIT = 300 / KM_PER_HOUR;
const LIFT_OFF_BRAKE = 40;
const TRACK_UNITS_PER_METRE = 1.7;
const LANE_SIGNAL_TIME = .74;
const LANE_CHANGE_TIME = .94;
const CAR_WIDTH_SCALE = 1.4;
const CAR_DEPTH_SCALE = .56;
const CONTACT_INSET = 3.1;
const BRUSH_PADDING = .65;
const SPARK_LIFE = .38;
const STEER_RAMP_TIME = .23;
const ROAD_BAND_LENGTH = 10;
const LANE_DASH = 10;
const LANE_REPEAT = 27;
const REFLECTOR_SPACING = 21.5;
const SECTION_LENGTH = 1600;
const NARROW_ENTRY = 225;
const NARROW_END = 600;
const EXIT_START = 730;
const EXIT_CHOICE = 1230;
const EXIT_TRANSITION = 310;
const EXIT_CAMERA_TRANSITION = 240;
const EXIT_VISUAL_TRANSITION = 350;
const TWO_LANES = HALF_ROAD * 2 / 3;
const DUSK_DISTANCE = 4900;
const STEP = 1 / 120;
const MAX_HITS = 3;
const DAY_MS = 86400000;
const CARGO_ZONE_START = 1370;
const CARGO_ZONE_END = 1490;
const CARGO_BOX_TIME = .65;
const CARGO_SHUTTER_TIME = .7;
const CARGO_BOXES = 6;
const CARGO_SPEED_LIMIT = 240 / KM_PER_HOUR;
const MASTERY = {
  overtake: 'Сделать чистый обгон',
  narrow: 'Пройти сужение без удара',
  highway: 'Выбрать шоссе на развилке',
  exit: 'Свернуть на боковую дорогу',
};
const EVENTS = {
  cargo: { title: 'Грузовой рейс', goal: 'Сверни к базе, остановись в отмеченной зоне и загрузи 6 ящиков. Затем доставь их на следующую базу.', finish: Infinity },
  challenge: { title: 'До развилки', goal: 'Доберись до первой развилки с прочностью 3/3.', finish: EXIT_CHOICE, intact: true },
  passes: { title: 'Пять обгонов', goal: 'Сделай пять чистых обгонов до первой развилки.', finish: EXIT_CHOICE, passes: 5 },
  highway: { title: 'По шоссе', goal: 'На первой развилке останься на основном шоссе.', finish: EXIT_CHOICE, branch: 0 },
  exit: { title: 'На съезд', goal: 'На первой развилке выбери боковую дорогу.', finish: EXIT_CHOICE, branch: 1 },
  firstPass: { title: 'Чистый обгон', goal: 'Обгони одну машину без касания.', from: 25, finish: NARROW_ENTRY - 5, passes: 1, trafficGap: 44, trafficSpeed: 16 },
  narrow: { title: 'Сужение', goal: 'Пройди сужение без удара.', from: 145, finish: NARROW_END, cleanNarrow: true },
  gap: { title: 'Окно для обгона', goal: 'Дождись, пока машина закончит перестроение, и обгони её без касания.', from: 375, finish: 720, passes: 1, merge: true, trafficGap: 73 },
};
const PERSONAL_GOALS = { overtake: EVENTS.firstPass, narrow: EVENTS.narrow };
const PAINT_NAMES = { player: 'Закат', midnight: 'Полночь', dawn: 'Рассвет' };
const dateKey = (date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date));
const HUD_RADIUS = 1.55;
const HUD_VIEW_DISTANCE = 1.18;
const OVERTAKES = [
  { gap: 8, kind: 'close', points: 300, bonus: 2, duration: 1.15 },
  { gap: 22, kind: 'near', points: 200, bonus: 1, duration: .90, phrase: 'ТЕСНЫЙ ОБГОН' },
  { gap: Infinity, kind: 'normal', points: 100, bonus: 0, duration: .68, phrase: 'ОБГОН' },
];
const CLOSE_PHRASES = [
  'Чисто.', 'Мимо зеркала.', 'В миллиметре.', 'Без суеты.', 'На острие.',
  'Холодный расчёт.', 'Точный ход.', 'Ни царапины.', 'Тихо прошёл.', 'Ушёл в ночь.',
];
const pointsFormat = new Intl.NumberFormat('ru-RU');
const secondsFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const keys = new Set();
const heldCodes = new Set();
const pointerKeys = new Map();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (a, b, amount) => a + (b - a) * amount;
const smooth = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const pressed = (key) => keys.has(key) || [...pointerKeys.values()].includes(key);
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

let mode = 'intro';
let race;
let lastFrame;
let accumulated = 0;
let muted = false;
let musicMuted = readSave(MUSIC_KEY) === true;
let audio;
let displayedReward;
let rewardAnimation;
let progress = (testResults ? null : loadProgress()) ?? { bestScore: 0, bestDistance: 0, bestStreak: 0, previous: null };
let profile = loadProfile(testResults ? null : readSave(PROFILE_KEY));

function readSave(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeSave(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Progress remains available for the current session.
  }
}

function loadProfile(saved) {
  const unlocked = saved?.unlocked === true;
  const daily = Object.fromEntries(Object.entries(saved?.daily ?? {}).filter(([date, record]) =>
    dateKey(date)
    && Number.isSafeInteger(record?.score) && record.score >= 0));
  const routePasses = Object.fromEntries(Object.entries(saved?.routePasses ?? {}).filter(([date, passes]) =>
    dateKey(date) && Number.isSafeInteger(passes) && passes >= 0));
  const completed = Array.isArray(saved?.completed) ? saved.completed.filter(key => Object.hasOwn(EVENTS, key)) : [];
  const mastery = new Set(Array.isArray(saved?.mastery) ? saved.mastery.filter(key => Object.hasOwn(MASTERY, key)) : []);
  if (progress.previous?.passes > 0 || progress.bestStreak > 0 || completed.includes('passes') || completed.includes('gap')) {
    mastery.add('overtake');
  }
  for (const branch of ['highway', 'exit']) {
    if (completed.includes(branch)) mastery.add(branch);
  }
  const goal = Object.hasOwn(PERSONAL_GOALS, saved?.goal) && !mastery.has(saved.goal) ? saved.goal : null;
  const lastMode = Object.hasOwn(EVENTS, saved?.lastMode) || dateKey(saved?.lastMode) ? saved.lastMode : null;
  const savedPaint = saved?.paint;
  const paint = Object.hasOwn(PAINT_NAMES, savedPaint) && (savedPaint !== 'dawn' || unlocked) ? savedPaint : 'player';
  return { unlocked, paint, spoiler: saved?.spoiler === true,
    completed, mastery: [...mastery], daily, routePasses, goal, lastMode };
}

function markMastery(key) {
  if (testResults || race?.cargo || profile.mastery.includes(key)) return;
  profile.mastery.push(key);
  if (profile.goal === key) profile.goal = null;
  writeSave(PROFILE_KEY, profile);
}

function nextPersonalGoal() {
  return profile.goal ?? Object.keys(PERSONAL_GOALS).find(key => !profile.mastery.includes(key));
}

function updateGoalAction() {
  saveGoalButton.hidden = true;
}

function returnEvent() {
  return profile.lastMode === 'cargo' ? EVENTS.cargo : null;
}

function updateReturnAction() {
  const event = testResults ? null : returnEvent();
  resumeButton.hidden = !event;
  if (!event) return;
  resumeButton.textContent = `Снова: ${event.title}`;
}

function renderMastery() {
  const list = byId('mastery-list');
  list.replaceChildren();
  for (const [key, name] of Object.entries(MASTERY)) {
    const item = document.createElement('li');
    const status = document.createElement('small');
    const done = profile.mastery.includes(key);
    item.dataset.done = String(done);
    status.textContent = done ? 'Готово' : 'Впереди';
    item.append(name, status);
    list.append(item);
  }
  byId('mastery-count').textContent = `${profile.mastery.length}/${Object.keys(MASTERY).length}`;
}

function loadProgress() {
  const stored = readSave(PROGRESS_KEY);
  if (Number.isSafeInteger(stored?.bestScore) && stored.bestScore >= 0
      && Number.isSafeInteger(stored.previous?.score) && stored.previous.score >= 0
      && Number.isSafeInteger(stored.previous?.passes) && stored.previous.passes >= 0) {
    return { ...stored, bestDistance: Number.isFinite(stored.bestDistance) ? Math.max(0, stored.bestDistance) : 0,
      bestStreak: Number.isSafeInteger(stored.bestStreak) ? Math.max(0, stored.bestStreak) : 0 };
  }
  return null;
}

function saveProgress(result) {
  const previous = testResults ? progress : loadProgress() ?? progress;
  progress = {
    bestScore: Math.max(previous.bestScore, result.score),
    bestDistance: Math.max(previous.bestDistance, result.distance),
    bestStreak: Math.max(previous.bestStreak, result.streak),
    previous: result,
  };
  if (!testResults) writeSave(PROGRESS_KEY, progress);
  if (previous.previous === null) return 'Первый результат';
  const passesDelta = result.passes - previous.previous.passes;
  const scoreDelta = result.score - previous.previous.score;
  const difference = passesDelta > 0 ? `Чистые обгоны: +${pointsFormat.format(passesDelta)} к прошлому заезду`
    : scoreDelta > 0 ? `Очки: +${pointsFormat.format(scoreDelta)} к прошлому заезду`
    : passesDelta < 0 ? `Чистые обгоны: ${pointsFormat.format(passesDelta)} к прошлому заезду`
    : scoreDelta < 0 ? `Очки: ${pointsFormat.format(scoreDelta)} к прошлому заезду`
    : 'Результат как в прошлом заезде';
  return result.score > previous.bestScore ? `Новый рекорд · ${difference}` : difference;
}

function updatePlaytestReport() {
  byId('playtest-stats').textContent = [
    `Экран: ${PLAYTEST_LABELS[playtest]}`,
    `Завершено заездов: ${testResults.finished}`,
    `Нажатий «Повторить»: ${testResults.repeats}`,
    ...(exitPlaytest ? [`Возвратов в меню с экрана итогов: ${testResults.returns}`] : []),
    ...[0, 1].map((index) => {
      const attempt = testResults.attempts[index];
      const label = `Заезд ${index + 1}`;
      if (!attempt) return `${label}: не завершён`;
      const duration = secondsFormat.format(attempt.duration);
      const decision = attempt.action ? `${attempt.action === 'repeats' ? 'повтор' : 'в меню'} через ${secondsFormat.format(attempt.delay)} с`
        : exitPlaytest ? 'действие пока не выбрано' : 'повтора пока нет';
      return `${label}: ${duration} с · ${decision}`;
    }),
  ].join('\n');
}

function recordPlaytestDecision(action, clickedAt = performance.now()) {
  testResults[action]++;
  const attempt = testResults.attempts[testResults.finished - 1];
  if (attempt) {
    attempt.action = action;
    attempt.delay = (clickedAt - attempt.finishedAt) / 1000;
  }
  updatePlaytestReport();
}

function downloadPlaytestReport() {
  const summary = byId('playtest-stats').textContent;
  const notes = byId('playtest-notes').value.trim();
  const content = notes ? `${summary}\n\nЗаметки ведущего\n${notes}\n` : `${summary}\n`;
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `last-light-${playtest}-${new Date().toISOString().replaceAll(/[:.]/g, '-')}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dailyEvent(date = new Date().toISOString().slice(0, 10)) {
  return {
    title: 'Заезд дня', goal: 'Доедь до второй развилки. Результат дня — очки на финише.',
    finish: SECTION_LENGTH + EXIT_CHOICE, date, seed: Date.parse(date) / DAY_MS,
  };
}

function offerMode(list, event) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'primary';
  button.textContent = 'Начать рейс';
  button.addEventListener('click', () => {
    modePicker.close();
    initAudio();
    start(event);
  });
  const title = document.createElement('h3');
  title.textContent = event.title;
  const goal = document.createElement('p');
  goal.textContent = event.goal;
  list.append(title, goal, button);
}

function showGarageOptions(id, field, choices) {
  const options = byId(id);
  options.replaceChildren();
  for (const [value, name] of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = name;
    if (field === 'paint') {
      button.style.setProperty('--paint-swatch', paints[value][1]);
      button.disabled = value === 'dawn' && !profile.unlocked;
    }
    button.setAttribute('aria-pressed', String(profile[field] === value));
    button.addEventListener('click', () => {
      if (profile[field] === value) return;
      profile[field] = value;
      writeSave(PROFILE_KEY, profile);
      for (const option of options.children) option.setAttribute('aria-pressed', String(option === button));
      renderGarageCar();
    });
    options.append(button);
  }
}

function renderVehiclePreview(canvas, paint, scale, options) {
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  polygon('#171021', [[70, 90], [208, 88], [228, 101], [91, 102]], context);
  drawCar(144, 90, scale, paint, { yaw: .54, ...options, context });
}

function renderGarageCar() {
  renderVehiclePreview(garagePreview, profile.paint, 4.2, { model: 'sport', spoiler: profile.spoiler });
}

function showGarage() {
  showGarageOptions('paint-options', 'paint', Object.entries(PAINT_NAMES));
  showGarageOptions('bodywork-options', 'spoiler', [[false, 'Стандартный'], [true, 'Со спойлером']]);
  const hint = byId('paint-hint');
  hint.hidden = profile.unlocked;
  hint.textContent = '«Рассвет» открывался за испытание «До развилки». Испытания временно убраны из меню.';
  renderGarageCar();
  garagePicker.showModal();
}

function showModes() {
  const modes = byId('mode-list');
  modes.replaceChildren();
  offerMode(modes, EVENTS.cargo);
  renderVehiclePreview(byId('cargo-preview'), 'delivery', 3.35, { model: 'kei', cargo: 6 });
  modePicker.showModal();
}

function recordEvent(event, success) {
  if (testResults) return '';
  if (event.date) {
    // Updating the insertion order keeps the last fourteen routes actually played.
    delete profile.routePasses[event.date];
    profile.routePasses[event.date] = race.passes;
    for (const date of Object.keys(profile.routePasses).slice(0, -14)) delete profile.routePasses[date];
    if (success) {
      const best = Math.max(profile.daily[event.date]?.score ?? 0, race.score);
      profile.daily[event.date] = { score: best };
      for (const date of Object.keys(profile.daily).sort().slice(0, -7)) delete profile.daily[date];
      writeSave(PROFILE_KEY, profile);
      return `Очки: ${pointsFormat.format(race.score)} · Рекорд маршрута: ${pointsFormat.format(best)}`;
    }
    writeSave(PROFILE_KEY, profile);
    return '';
  }
  if (!success) return '';
  const key = Object.keys(EVENTS).find(name => EVENTS[name] === event);
  if (key && !profile.completed.includes(key)) profile.completed.push(key);
  if (event === EVENTS.challenge && !profile.unlocked) {
    profile.unlocked = true;
    writeSave(PROFILE_KEY, profile);
    return 'Открыта окраска «Рассвет»';
  }
  if (key) writeSave(PROFILE_KEY, profile);
  return '';
}

if (testResults) {
  challengeButton.hidden = true;
  garageButton.hidden = true;
  const report = byId('playtest-report');
  report.hidden = false;
  byId('playtest-download').addEventListener('click', downloadPlaytestReport);
  report.addEventListener('keydown', (event) => event.stopPropagation());
  window.addEventListener('hashchange', () => {
    if (location.hash === '#playtest-report' && mode === 'running') setMode('paused');
  });
  updatePlaytestReport();
}

function makeSection(index, entry, seed, scenic = false) {
  return { entry, seed, scenic, side: index % 2 ? -1 : 1, choice: null,
    bend: mix(65, 125, random(seed + 7)), twist: scenic ? mix(55, 78, random(seed + 18)) : mix(-24, 24, random(seed + 18)),
    rise: mix(38, 75, random(46 + index * 22)) };
}

function roadSection(course, z) {
  return course[Math.max(0, Math.floor(z / SECTION_LENGTH))] ?? course.at(-1);
}

function sectionPosition(z) {
  return Math.max(0, z) % SECTION_LENGTH;
}

function exitOffset(section, position) {
  return section.side * (190 * smooth((position - EXIT_START) / (EXIT_CHOICE - EXIT_START))
    + 145 * smooth((position - EXIT_CHOICE) / 315));
}

function sectionCenter(section, position, branch) {
  const angle = Math.PI * position / SECTION_LENGTH;
  const bends = Math.sin(angle) ** 2 * (section.side * section.bend * Math.sin(2 * angle) + section.twist * Math.sin(4 * angle));
  return section.entry + bends + branch * exitOffset(section, position);
}

function nextSection(index, section, branch) {
  return makeSection(index + 1, sectionCenter(section, SECTION_LENGTH, branch), section.seed + (branch ? 37 : 22), Boolean(branch));
}

function center(z, course = race.course) {
  const section = roadSection(course, z);
  return sectionCenter(section, sectionPosition(z), section.choice ?? 0);
}

function roadCurvature(z, course = race.course) {
  return (center(z + 18, course) + center(z - 18, course) - 2 * center(z, course)) / 324;
}

function hill(z, course) {
  const position = sectionPosition(z);
  const window = Math.sin(Math.PI * position / SECTION_LENGTH) ** 2;
  return roadSection(course, z).rise * window * Math.exp(-(((position - 490) / 220) ** 2));
}

function laneLayout(position, branch) {
  if (branch) return smooth((position - EXIT_START) / 200) * (1 - smooth((position - 1430) / 150));
  return smooth((position - NARROW_ENTRY) / 145) * (1 - smooth((position - NARROW_END) / 145));
}

function roadHalf(position, branch) {
  return mix(HALF_ROAD, TWO_LANES, laneLayout(position, branch));
}

function branchOffset(course, z, branch) {
  const section = roadSection(course, z);
  return (branch - (section.choice ?? 0)) * exitOffset(section, sectionPosition(z));
}

function laneOffset(car, course = race.course) {
  return car.x + branchOffset(course, car.z, car.branch ?? 0);
}

function availableRoads(course, z) {
  const section = roadSection(course, z);
  const position = sectionPosition(z);
  const main = section.choice ?? 0;
  return position > EXIT_START && position < EXIT_CHOICE + EXIT_TRANSITION ? [main, 1 - main] : [main];
}

function roadMargin(z, x) {
  const position = sectionPosition(z);
  const choice = roadSection(race.course, z).choice;
  const roads = choice === null ? availableRoads(race.course, z) : [choice];
  return Math.max(...roads.map(branch => roadHalf(position, branch) - Math.abs(x - branchOffset(race.course, z, branch))));
}

function trackAdvance(speed, dt, z, x) {
  const alternate = branchOffset(race.course, z, 1 - (roadSection(race.course, z).choice ?? 0));
  const laneCenter = Math.abs(x - alternate) < Math.abs(x) ? alternate : 0;
  const lineLength = clamp(1 - (x - laneCenter) * roadCurvature(z), .90, 1.10);
  return speed * dt * TRACK_UNITS_PER_METRE / lineLength;
}

function random(seed) {
  const value = Math.sin(seed * 81.53 + 0.42) * 43758.5453;
  return value - Math.floor(value);
}

function newRace(event = null) {
  const seed = event?.seed ?? 0;
  const from = event?.from ?? 0;
  const course = [makeSection(0, 0, 23 + seed), makeSection(1, 0, 45 + seed)];
  const training = from > 0;
  const carZ = training ? from + (event.trafficGap ?? 65) : 157;
  const lane = training ? 1 : -1;
  const traffic = [{
    z: carZ, x: lane * HALF_ROAD * .66, lane, v: event?.trafficSpeed ?? (training ? 19 : 22), branch: 0, phase: 0,
    model: 'hatch', paint: 'amber', changeAt: event?.merge ? .25 : Infinity,
  }];
  return {
    kind: event === EVENTS.cargo ? 'cargo' : event ? 'challenge' : 'endless', event, seed, practiceMerge: false, narrowClean: false,
    cargo: event === EVENTS.cargo ? { phase: 'pickup', boxes: 0, transfer: 0, active: false,
      shutters: {}, depotIndex: null, opening: false, finishing: false } : null,
    z: from, x: 0, v: training ? 20 : 0, lateral: 0, yaw: 0, slip: 0, elapsed: 0, countdown: 2.5,
    heldSteer: 0, steerTime: 0, steerMemory: 0, reversalSlip: 0, cameraZoom: 0, cameraOffset: 0,
    suspension: { roll: 0, pitch: 0, heave: 0, rollVelocity: 0, pitchVelocity: 0, heaveVelocity: 0 }, sparks: [],
    nextTraffic: 0, nextTrafficAt: 115, course, traffic,
    notice: '', noticeFor: 0,
    hit: 0, damageFor: 0, hitsLeft: MAX_HITS, offroad: false, braking: false,
    passes: 0, closePasses: 0, streak: 0, bestStreak: 0, score: 0, multiplier: 1, rewards: [],
  };
}

function announce(message, duration = 1.9) {
  race.notice = message;
  race.noticeFor = duration;
}

function start(event = null, retry = false) {
  if (!testResults && !retry) {
    const lastMode = event?.date ?? Object.keys(EVENTS).find(key => EVENTS[key] === event) ?? null;
    if (lastMode !== profile.lastMode) {
      profile.lastMode = lastMode;
      writeSave(PROFILE_KEY, profile);
    }
  }
  race = newRace(event);
  if (audio) audio.engine = { gear: 0, speed: race.v, time: audio.context.currentTime, acceleration: 0, shiftUntil: 0 };
  audio?.music?.reset(race.seed);
  if (retry) race.countdown = 1;
  if (event) hud['challenge-label'].textContent = event.title;
  setMode('running');
}

function setMode(nextMode) {
  mode = nextMode;
  if (nextMode !== 'running') audio?.music?.pause();
  accumulated = 0;
  gameScreen.dataset.view = nextMode;
  const finished = nextMode === 'lost' || nextMode === 'finished';
  const showProgress = finished && race.kind === 'endless' && playtest !== 'classic';
  const showSummary = showProgress || nextMode === 'finished';
  gameScreen.classList.toggle('summary-screen', showSummary);
  progressDetail.hidden = true;
  resumeButton.hidden = true;
  saveGoalButton.hidden = true;
  masteryDetail.hidden = true;
  resultStats.hidden = !showProgress;
  challengeButton.hidden = nextMode !== 'intro' || Boolean(testResults);
  garageButton.hidden = nextMode !== 'intro' || Boolean(testResults);
  menuButton.hidden = !(finished || nextMode === 'paused') || Boolean(testResults && !(exitPlaytest && finished));
  gameScreen.classList.toggle('summary-choice', finished && !menuButton.hidden);
  overlay.hidden = nextMode === 'running';
  hud.hud.hidden = nextMode === 'intro' || showSummary;
  hud['hud-challenge'].hidden = nextMode === 'intro' || !race.event;
  byId('hud-score').hidden = race.kind === 'cargo';
  pauseButton.disabled = !['running', 'paused'].includes(nextMode);
  pauseButton.textContent = nextMode === 'paused' ? 'Продолжить' : 'Пауза';
  if (nextMode === 'running') {
    if (overlay.contains(document.activeElement)) document.activeElement.blur();
    return;
  }
  clearControls();
  if (nextMode === 'intro') {
    setOverlay('', '', '', 'В путь');
    byId('title').replaceChildren('Последний', document.createElement('br'), 'свет');
    updateReturnAction();
  } else if (nextMode === 'paused') {
    setOverlay('ЗАЕЗД ПРИОСТАНОВЛЕН', 'Пауза', race.event?.goal ?? '', 'Продолжить');
  } else if (finished && race.kind === 'cargo') {
    const delivered = race.cargo.phase === 'done';
    setOverlay('ГРУЗОВОЙ РЕЙС', delivered ? 'Груз доставлен' : 'Рейс прерван',
      delivered ? 'Все 6 ящиков на складе. Спасибо за доставку!' : 'Машина разбита. Попробуй довезти груз ещё раз.', 'Повторить');
  } else if (finished && race.kind === 'challenge') {
    const event = race.event;
    const reached = race.z >= event.finish;
    const success = reached && race.hitsLeft > 0 && (!event.intact || race.hitsLeft === MAX_HITS)
      && race.passes >= (event.passes ?? 0) && (!event.merge || race.practiceMerge)
      && (!event.cleanNarrow || race.narrowClean)
      && (event.branch === undefined || race.course[0].choice === event.branch);
    const detail = reached ? `Прочность: ${race.hitsLeft}/${MAX_HITS} · Чистые обгоны: ${race.passes}`
      : `Машина разбита. Пройдено ${challengePercent()}% пути.`;
    const previousPasses = profile.routePasses[event.date];
    const award = recordEvent(event, success);
    if (award) {
      masteryDetail.textContent = award;
      masteryDetail.hidden = false;
    }
    if (previousPasses !== undefined) {
      const change = race.passes - previousPasses;
      progressDetail.textContent = change
        ? `Чистые обгоны: ${change > 0 ? '+' : ''}${pointsFormat.format(change)} к прошлой попытке`
        : 'Столько же чистых обгонов, сколько в прошлой попытке';
      progressDetail.hidden = false;
    }
    setOverlay(event.title, success ? 'Цель выполнена' : 'Цель не выполнена', detail, 'Повторить');
  } else if (finished) {
    if (testResults) {
      if (testResults.attempts.length < 2) {
        testResults.attempts.push({ duration: race.elapsed, finishedAt: performance.now() });
      }
      testResults.finished++;
      updatePlaytestReport();
    }
    const result = { score: race.score, passes: race.passes,
      distance: Math.max(0, Math.round(race.z / TRACK_UNITS_PER_METRE)), streak: race.bestStreak };
    const detail = `${pointsFormat.format(result.score)} очков · Обгоны: ${result.passes}`;
    if (showProgress) {
      progressDetail.textContent = saveProgress(result);
      progressDetail.hidden = false;
      byId('result-score').textContent = pointsFormat.format(result.score);
      byId('result-passes').textContent = pointsFormat.format(result.passes);
      byId('result-best').textContent = pointsFormat.format(progress.bestScore);
      const distance = document.createElement('span');
      distance.textContent = `Дистанция: ${pointsFormat.format(result.distance)} м · Рекорд: ${pointsFormat.format(progress.bestDistance)} м`;
      const streak = document.createElement('span');
      streak.textContent = `Серия: ${result.streak} · Лучшая: ${progress.bestStreak}`;
      masteryDetail.replaceChildren(distance, streak);
      masteryDetail.hidden = false;
    }
    setOverlay('ЗАЕЗД ЗАВЕРШЁН', 'Машина разбита', showProgress ? '' : detail, 'Повторить');
  }
  if (finished) updateGoalAction();
  overlay.scrollTop = 0;
  const focusHeading = finished && (!testResults || playtest === 'exit-heading');
  (focusHeading ? byId('title') : playButton).focus({ preventScroll: true });
}

function setOverlay(eyebrow, title, description, action) {
  const caption = byId('eyebrow');
  caption.hidden = !eyebrow;
  caption.textContent = eyebrow;
  byId('title').textContent = title;
  const detail = byId('description');
  detail.hidden = !description;
  detail.textContent = description;
  playButton.textContent = action;
}

function togglePause() {
  if (mode === 'running') setMode('paused');
  else if (mode === 'paused') setMode('running');
}

function spawnTraffic() {
  if (race.event?.from || race.z < race.nextTrafficAt) return;
  const index = race.nextTraffic;
  race.nextTraffic++;
  const current = roadSection(race.course, race.z);
  race.nextTrafficAt += current.scenic || current.choice === 1 ? 205 : 125;
  const seed = index + race.seed * 17;
  const z = race.z + 237 + random(seed + 49) * 48;
  const section = roadSection(race.course, z);
  const branch = section.choice ?? Number(sectionPosition(z) > EXIT_START + 90 && index % 3 === 0);
  // Service roads belong to the depots; through traffic stays on the highway.
  if (race.cargo && branch === 1) return;
  const lane = Math.floor(random(seed + 11) * 3) - 1;
  race.traffic.push({
    z, x: lane * roadHalf(sectionPosition(z), branch) * .66, lane, v: 20 + random(seed + 51) * 11, branch,
    changeAt: index === 0 || index % 3 === 1 ? Infinity : race.elapsed + .48 + random(seed + 85) * 1.35,
    model: ['sedan', 'hatch', 'wagon'][index % 3],
    phase: random(seed + 75) * 12, paint: ['amber', 'teal', 'rose', 'cream'][index % 4],
  });
}

function chooseRoad(state = race) {
  const index = Math.floor(state.z / SECTION_LENGTH);
  const position = sectionPosition(state.z);
  const section = roadSection(state.course, state.z);
  if (section.choice !== null || position < EXIT_CHOICE) return;
  const offset = exitOffset(section, position);
  const tookExit = Math.abs(state.x - offset) < Math.abs(state.x);
  section.choice = Number(tookExit);
  if (state === race && state.hitsLeft > 0 && Math.abs(state.x - (tookExit ? offset : 0)) <= roadHalf(position, section.choice)) {
    markMastery(tookExit ? 'exit' : 'highway');
  }
  if (tookExit) {
    state.x -= offset;
    if (state === race && !race.damageFor) announce('СЪЕЗД', 1.2);
  }
  state.course[index + 1] = nextSection(index, section, section.choice);
  state.course[index + 2] = nextSection(index + 1, state.course[index + 1], 0);
}

function updateNarrowMastery(previous) {
  if (testResults || race.narrowClean || (!race.event?.cleanNarrow && profile.mastery.includes('narrow'))) return;
  const sectionStart = Math.floor(race.z / SECTION_LENGTH) * SECTION_LENGTH;
  const entry = sectionStart + NARROW_ENTRY;
  if (race.narrowingAttempt?.sectionStart !== sectionStart && previous.z < entry && race.z >= entry) {
    race.narrowingAttempt = { sectionStart, hitsLeft: previous.hitsLeft };
  }
  const attempt = race.narrowingAttempt;
  const finish = sectionStart + NARROW_END;
  if (attempt?.sectionStart === sectionStart && previous.z < finish && race.z >= finish
      && race.hitsLeft > 0 && race.hitsLeft === attempt.hitsLeft) {
    race.narrowClean = true;
    markMastery('narrow');
  }
}

function update(dt) {
  if (race.countdown > 0) {
    race.countdown = Math.max(0, race.countdown - dt);
    if (!race.countdown) announce('СТАРТ!', 0.8);
    return;
  }

  const previousPlayer = { x: race.x, z: race.z, hitsLeft: race.hitsLeft };
  const previousSpeed = race.v;
  const previousLateral = race.lateral;
  const gas = pressed('gas');
  const brake = !gas;

  const section = roadSection(race.course, race.z);
  const separation = section.choice === null ? Math.abs(exitOffset(section, sectionPosition(race.z))) : 0;
  const steer = Number(pressed('right')) - Number(pressed('left'));
  race.steerTime = steer === race.heldSteer && steer !== 0 ? Math.min(STEER_RAMP_TIME, race.steerTime + dt) : 0;
  race.heldSteer = steer;
  const steerInput = steer * mix(.46, 1, smooth(race.steerTime / STEER_RAMP_TIME));
  const curvature = roadCurvature(race.z);
  const slide = curvature * race.v ** 2 * 0.73;
  const surfaceGrip = mix(1, .52, smooth((16 - roadMargin(race.z, race.x)) / 19));
  const speedLoad = smooth((race.v - 25) / 63);
  const reversal = smooth((-steer * race.steerMemory - .22) / .60)
    * smooth((-steer * race.lateral - 12) / 45) * speedLoad;
  race.steerMemory = mix(race.steerMemory, steer, 1 - Math.exp(-7 * dt));
  race.reversalSlip = Math.max(reversal, race.reversalSlip * Math.exp(-5 * dt));
  const pedalLoad = brake ? .15 : 0;
  const cornerLoad = (Math.abs(steer) * .55 + Math.abs(slide) / 38) * speedLoad;
  const grip = clamp(surfaceGrip * (1 - cornerLoad * .35 - pedalLoad), .34, 1);
  const steeringAtSpeed = smooth((race.v * KM_PER_HOUR - 60) / 240);
  const lateralIntent = steerInput * Math.min(99, race.v * 2.15) * mix(1, .90, steeringAtSpeed) * (.8 + grip * .2);
  const targetLateral = lateralIntent - slide * (1 + (1 - grip) * .4);
  const slip = clamp((1 - grip) * (cornerLoad + Math.abs(targetLateral - race.lateral) / 85) + race.reversalSlip * .43, 0, 1);
  race.slip = mix(race.slip, slip, 1 - Math.exp(-6 * dt));
  const lateralGrip = grip * (1 - race.reversalSlip * .43);
  race.lateral = mix(race.lateral, targetLateral, 1 - Math.exp(-8 * lateralGrip * dt));
  const rolling = clamp(race.v * KM_PER_HOUR / 48, 0, 1);
  const steeringAngle = steerInput * mix(.42, .15, steeringAtSpeed);
  const sidewaysMotion = clamp((race.lateral - lateralIntent) / 100, -.55, .55);
  const heading = rolling * (steeringAngle + sidewaysMotion * .16 + steer * race.reversalSlip * .10);
  race.yaw = mix(race.yaw, heading, 1 - Math.exp(-19 * dt));
  race.x = clamp(race.x + race.lateral * dt, -HALF_ROAD - separation - 60, HALF_ROAD + separation + 60);

  race.offroad = roadMargin(race.z, race.x) < 3;
  let acceleration = gas ? mix(25, 14, smooth(race.v / CRUISE_LIMIT)) : -LIFT_OFF_BRAKE;
  if (gas) acceleration -= race.slip * 5;
  if (race.offroad) acceleration = Math.min(acceleration, race.v > 32 ? -39 : 9);
  race.v = clamp(race.v + acceleration * dt, 0, race.cargo ? CARGO_SPEED_LIMIT : CRUISE_LIMIT);
  race.braking = brake && previousSpeed > .5;
  const appliedAcceleration = (race.v - previousSpeed) / dt;
  const zoom = -.052 * clamp(appliedAcceleration / 46, -1, 1);
  race.cameraZoom = mix(race.cameraZoom, zoom, 1 - Math.exp(-5 * dt));
  const cameraOffset = rolling * (steerInput * 7 + clamp(race.lateral / 17, -5, 5));
  race.cameraOffset = mix(race.cameraOffset, cameraOffset, 1 - Math.exp(-4 * dt));
  race.z += trackAdvance(race.v, dt, race.z, race.x);
  race.elapsed += dt;
  race.hit = Math.max(0, race.hit - dt);
  race.damageFor = Math.max(0, race.damageFor - dt);
  race.noticeFor = Math.max(0, race.noticeFor - dt);
  const reward = race.rewards[0];
  if (reward) {
    reward.remaining -= dt;
    if (reward.remaining <= 0) race.rewards.shift();
  }
  for (const spark of race.sparks) spark.age += dt;
  race.sparks = race.sparks.filter((spark) => spark.age < SPARK_LIFE);
  updateSuspension(dt, appliedAcceleration, (race.lateral - previousLateral) / dt);

  spawnTraffic();
  updateVehicles(dt, previousPlayer);
  updateNarrowMastery(previousPlayer);
  chooseRoad();
  if (race.cargo) {
    if (!race.hitsLeft) setMode('finished');
    else updateCargo(dt);
  } else if (race.event && (!race.hitsLeft || race.z >= race.event.finish)) setMode('finished');
  else if (!race.hitsLeft) setMode('lost');
}

function cargoBaseMatches(index, cargo) {
  return cargo.phase === 'pickup' ? index % 2 === 0 : cargo.phase === 'delivery' && index % 2 === 1;
}

function cargoStopReady() {
  const index = Math.floor(race.z / SECTION_LENGTH);
  const position = sectionPosition(race.z);
  return cargoBaseMatches(index, race.cargo) && race.course[index].choice === 1
    && position >= CARGO_ZONE_START && position <= CARGO_ZONE_END
    && Math.abs(race.x) <= 28 && race.v < .3 && !pressed('gas');
}

function updateCargo(dt) {
  const cargo = race.cargo;
  const ready = !cargo.finishing && cargoStopReady();
  const index = Math.floor(race.z / SECTION_LENGTH);
  if (ready) {
    cargo.depotIndex = index;
    cargo.shutters[index] ??= 0;
  }
  for (const key of Object.keys(cargo.shutters)) {
    const opening = ready && Number(key) === index;
    cargo.shutters[key] = clamp(cargo.shutters[key] + (opening ? 1 : -1) * dt / CARGO_SHUTTER_TIME, 0, 1);
    if (!opening && cargo.shutters[key] === 0) delete cargo.shutters[key];
  }
  cargo.opening = ready && cargo.shutters[index] < 1;
  cargo.active = ready && !cargo.opening;
  if (cargo.finishing) {
    if (!cargo.shutters[cargo.depotIndex]) {
      cargo.finishing = false;
      if (cargo.phase === 'pickup') {
        cargo.phase = 'delivery';
        announce('ГРУЗ НА БОРТУ · К СЛЕДУЮЩЕЙ БАЗЕ', 3);
      } else {
        cargo.phase = 'done';
        setMode('finished');
      }
    }
    return;
  }
  if (!cargo.active) {
    cargo.transfer = 0;
    return;
  }
  race.v = 0;
  cargo.transfer += dt;
  if (cargo.transfer < CARGO_BOX_TIME) return;
  cargo.transfer -= CARGO_BOX_TIME;
  cargo.boxes += cargo.phase === 'pickup' ? 1 : -1;
  if ((cargo.phase === 'pickup' && cargo.boxes === CARGO_BOXES)
      || (cargo.phase === 'delivery' && cargo.boxes === 0)) {
    cargo.finishing = true;
    cargo.active = false;
    cargo.transfer = 0;
  }
}

function updateCargoHud() {
  const cargo = race.cargo;
  const index = Math.floor(race.z / SECTION_LENGTH);
  const position = sectionPosition(race.z);
  let destination = index;
  if (position > CARGO_ZONE_END || (position >= EXIT_CHOICE && race.course[index].choice === 0)) destination++;
  while (!cargoBaseMatches(destination, cargo) && cargo.phase !== 'done') destination++;
  const distance = Math.max(0, Math.round((destination * SECTION_LENGTH + CARGO_ZONE_START - race.z) / TRACK_UNITS_PER_METRE));
  const pickup = cargo.phase === 'pickup';
  const title = pickup ? 'ПОГРУЗКА' : 'РАЗГРУЗКА';
  hud['route-detail'].hidden = false;
  hud.route.textContent = cargo.active || cargo.opening || cargo.finishing ? title : `${title} · ${distance} М`;
  const atBase = destination === index && race.course[index].choice === 1 && position >= CARGO_ZONE_START - 100;
  if (cargo.opening) hud['route-detail'].textContent = 'ОТКРЫВАЮТСЯ СТАВНИ';
  else if (cargo.finishing) hud['route-detail'].textContent = 'ЗАКРЫВАЮТСЯ СТАВНИ';
  else if (cargo.active) hud['route-detail'].textContent = `${pickup ? 'Загружаем' : 'Выгружаем'} ящики · ${cargo.boxes}/6 в кузове`;
  else if (atBase) hud['route-detail'].textContent = Math.abs(race.x) > 28 ? 'ВСТАНЬ В ЦЕНТР ЗОНЫ' : 'ОТПУСТИ ГАЗ · ОСТАНОВИСЬ В ЗОНЕ';
  else hud['route-detail'].textContent = `СЪЕЗД ${race.course[destination]?.side < 0 || (!race.course[destination] && destination % 2) ? 'СЛЕВА ‹' : 'СПРАВА ›'} · ${cargo.boxes}/6 В КУЗОВЕ`;
  hud['challenge-label'].textContent = pickup ? 'ЗАГРУЗИТЬ ЯЩИКИ' : 'ДОСТАВИТЬ ЯЩИКИ';
  const completed = pickup ? cargo.boxes : CARGO_BOXES - cargo.boxes;
  const percent = (completed + (cargo.active ? cargo.transfer / CARGO_BOX_TIME : 0)) / CARGO_BOXES * 100;
  hud['challenge-progress'].value = percent;
  hud['challenge-percent'].textContent = `${completed}/6`;
}

function updateSuspension(dt, acceleration, lateralAcceleration) {
  const suspension = race.suspension;
  const rolling = smooth(race.v / 30);
  const roadTexture = Math.sin(race.z * .12) * .58 + Math.sin(race.z * .32) * .42;
  const heave = roadTexture * rolling * (race.offroad ? 1.45 : .42);
  // The arcade steering holds a heading during lane changes. Use that sustained
  // cornering load as well as the initial lateral impulse to keep body roll readable.
  const corneringLoad = Math.sin(race.yaw) * race.v * .65 + lateralAcceleration / 34;
  const roll = clamp(corneringLoad / 13, -1, 1) * .18 * (reducedMotion?.matches ? .45 : 1);
  const pitch = clamp(acceleration / 45, -1, 1) * .087;
  for (const [axis, target] of [['heave', heave], ['roll', roll], ['pitch', pitch]]) {
    const velocity = `${axis}Velocity`;
    const stiffness = axis === 'roll' ? 70 : 105;
    const damping = axis === 'roll' ? 8 : 13;
    suspension[velocity] += (stiffness * (target - suspension[axis]) - damping * suspension[velocity]) * dt;
    suspension[axis] += suspension[velocity] * dt;
  }
  // Limit suspension travel, including impulses from collisions and brushes.
  if (Math.abs(suspension.roll) > .24) {
    suspension.roll = clamp(suspension.roll, -.24, .24);
    if (suspension.roll * suspension.rollVelocity > 0) suspension.rollVelocity = 0;
  }
}

function footprint(model, yaw = 0) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return { model, right: [cos, -sin], forward: [sin, cos] };
}

function radiusOn(car, axis, inset = 0) {
  const [x, z] = axis;
  return Math.abs(car.right[0] * x + car.right[1] * z) * (car.model.width - .6 - inset)
    + Math.abs(car.forward[0] * x + car.forward[1] * z) * (car.model.length - .8);
}

// Sweep the two oriented footprints along the relative motion of this tick.
function sweptContact(playerBox, carBox, previousPlayer, previousCar, car, inset = 0) {
  const x0 = (previousPlayer.x - previousCar.x) / CAR_WIDTH_SCALE;
  const z0 = (previousPlayer.z - previousCar.z) / CAR_DEPTH_SCALE;
  const x1 = (race.x - laneOffset(car)) / CAR_WIDTH_SCALE;
  const z1 = (race.z - car.z) / CAR_DEPTH_SCALE;
  let enter = -Infinity;
  let exit = 1;
  let contact;
  let nearest;
  for (const axis of [playerBox.right, playerBox.forward, carBox.right, carBox.forward]) {
    const [x, z] = axis;
    const radius = radiusOn(playerBox, axis, inset) + radiusOn(carBox, axis, inset);
    const start = x0 * x + z0 * z;
    const end = x1 * x + z1 * z;
    const motion = end - start;
    const clearance = radius - Math.abs(start);
    if (!nearest || clearance < nearest.clearance) nearest = { axis, radius, start, end, clearance };
    if (Math.abs(motion) < 1e-6) {
      if (clearance < 0) return null;
      continue;
    }
    const first = (-radius - start) / motion;
    const last = (radius - start) / motion;
    const enters = Math.min(first, last);
    if (enters > enter) {
      enter = enters;
      contact = { axis, radius, end, start: -Math.sign(motion) * radius };
    }
    exit = Math.min(exit, Math.max(first, last));
    if (enter > exit || exit < 0) return null;
  }
  return enter < 0 ? nearest : contact;
}

function resolveContact(car, contact, sideGap, width) {
  const sign = Math.sign(contact.start) || -1;
  const [x, z] = contact.axis.map((value) => value * sign);
  const overlap = Math.max(0, contact.radius - contact.end * sign + .16);
  race.x += x * overlap * CAR_WIDTH_SCALE;
  race.z += z * overlap * CAR_DEPTH_SCALE;
  const closing = race.v - car.v;
  if (!car.contact) {
    car.touched = true;
    if (car.laneChange) {
      if (car.laneChange.elapsed >= LANE_SIGNAL_TIME + LANE_CHANGE_TIME / 2) car.lane = car.laneChange.target;
      car.laneChange = null;
      car.yaw = 0;
      car.changeAt = race.elapsed + 5;
    }
    race.hit = .54;
    race.damageFor = .95;
    race.streak = 0;
    const previous = race.hitsLeft;
    race.hitsLeft = Math.max(0, race.hitsLeft - 1);
    announce(`ПРОЧНОСТЬ ${previous}/${MAX_HITS} → ${race.hitsLeft}/${MAX_HITS}`, race.damageFor);
    const sideImpact = Math.abs(x) > .58 || Math.abs(sideGap) > width * .48;
    const spin = sideImpact && (closing > 19 || Math.abs(race.lateral) > 45);
    race.suspension.rollVelocity += x * .90;
    race.suspension.pitchVelocity += z * Math.min(.88, Math.max(0, closing) / 45);
    if (!car.impact) {
      const direction = sideGap > 0 ? -1 : 1;
      car.impact = { elapsed: 0, cruise: car.v, spin, direction, startX: car.x };
    }
    if (sideImpact) {
      race.lateral = Math.sign(sideGap || x) * (spin ? 48 : 31);
      race.v *= spin ? .81 : .90;
    }
  }
  if (z < -.46) race.v = Math.min(race.v, Math.max(0, car.v - 2));
}

function brushTraffic(car, sideGap, gap) {
  car.touched = true;
  race.streak = 0;
  const side = sideGap < 0 ? 1 : -1;
  race.suspension.rollVelocity -= side * 1.35;
  race.suspension.heaveVelocity += 4.6;
  race.sparks.push({ side, alongCar: clamp(gap / 8, -1, 1), age: 0, seed: race.z });
}

function scoreOvertake(clearance) {
  if (race.cargo) return;
  const tier = OVERTAKES.find((zone) => clearance <= zone.gap);
  const points = tier.points * race.multiplier;
  const phrase = tier.phrase ?? CLOSE_PHRASES[race.closePasses++ % CLOSE_PHRASES.length];
  race.score += points;
  const previousMultiplier = race.multiplier;
  race.multiplier += tier.bonus;
  race.passes++;
  markMastery('overtake');
  race.streak++;
  race.bestStreak = Math.max(race.bestStreak, race.streak);
  race.rewards.push({ kind: tier.kind, phrase, points, bonus: tier.bonus, previousMultiplier,
    multiplier: race.multiplier, remaining: tier.duration });
  playOvertakeSound(tier.kind);
}

function updateVehicles(dt, previousPlayer) {
  const playerBox = footprint(carModels[race.cargo ? 'kei' : 'sport'], race.yaw);
  for (const car of race.traffic) {
    const previousCar = { x: laneOffset(car), z: car.z };
    const carSection = roadSection(race.course, car.z);
    if (car.impact) updateTrafficImpact(car, dt);
    else updateTrafficSteering(car, dt);
    car.z += trackAdvance(car.v, dt, car.z, laneOffset(car));
    if (carSection !== roadSection(race.course, car.z)) {
      car.arrival = { index: Math.floor(car.z / SECTION_LENGTH), branch: car.branch ?? 0 };
      car.branch = 0;
    }
    const delta = car.z - race.z;
    const sideGap = race.x - laneOffset(car);
    if (Math.abs(delta) > 36 && Math.abs(previousCar.z - previousPlayer.z) > 36
        && Math.sign(delta) === Math.sign(previousCar.z - previousPlayer.z)) {
      car.contact = false;
      car.brushed = false;
      continue;
    }
    const playerSection = roadSection(race.course, race.z);
    const playerPosition = sectionPosition(race.z);
    const exit = exitOffset(playerSection, playerPosition);
    if (playerSection === carSection && Math.abs(exit) > roadHalf(playerPosition, 0) + roadHalf(playerPosition, 1)) {
      const playerBranch = playerSection.choice ?? Number(Math.abs(race.x - exit) < Math.abs(race.x));
      if ((car.branch ?? 0) !== playerBranch) continue;
    }
    const carBox = footprint(carModels[car.model ?? 'sedan'], car.yaw);
    const width = (radiusOn(playerBox, [1, 0]) + radiusOn(carBox, [1, 0])) * CAR_WIDTH_SCALE;
    const brush = sweptContact(playerBox, carBox, previousPlayer, previousCar, car, -BRUSH_PADDING);
    const contact = brush && sweptContact(playerBox, carBox, previousPlayer, previousCar, car, CONTACT_INSET);
    if (contact) resolveContact(car, contact, sideGap, width);
    else if (brush && !car.brushed && !car.contact) brushTraffic(car, sideGap, delta);
    const length = (radiusOn(playerBox, [0, 1]) + radiusOn(carBox, [0, 1])) * CAR_DEPTH_SCALE;
    const stillNear = Math.abs(sideGap) < width + 5 + BRUSH_PADDING * 2 * CAR_WIDTH_SCALE && Math.abs(delta) < length + 4;
    car.contact = Boolean(contact) || (car.contact && stillNear);
    car.brushed = Boolean(brush) || (car.brushed && stillNear);
    if (car.passed) continue;
    if (previousCar.z - previousPlayer.z > length) car.passStarted = true;
    if (!car.passStarted) continue;
    if (Math.abs(delta) <= length) {
      const clearance = Math.max(0, Math.abs(sideGap) - width);
      car.passClearance = Math.min(car.passClearance ?? Infinity, clearance);
    }
    if (delta < -length) {
      car.passed = true;
      if (!car.touched && Number.isFinite(car.passClearance) && race.hitsLeft > 0) scoreOvertake(car.passClearance);
    }
  }
  race.traffic = race.traffic.filter((car) => {
    if (car.z < race.z - 55 || car.z > race.z + 1150) return false;
    const index = Math.floor(car.z / SECTION_LENGTH);
    const section = roadSection(race.course, car.z);
    const retiredAt = index * SECTION_LENGTH + EXIT_CHOICE + EXIT_TRANSITION;
    if (section.choice !== null && car.branch !== section.choice && race.z >= retiredAt) return false;
    const previous = race.course[index - 1];
    return !car.arrival || !previous || previous.choice === null || car.arrival.branch === previous.choice
      || race.z < retiredAt - SECTION_LENGTH;
  });
}

function trafficLane(car, position, lane = car.lane) {
  const narrowing = laneLayout(position, car.branch);
  const centerLane = mix(lane * .66, (lane < 0 ? -.50 : .50), narrowing);
  return centerLane * roadHalf(position, car.branch) + Math.sin(race.elapsed * .7 + (car.phase ?? 0)) * 5;
}

function trafficLaneChoices(car) {
  const duration = LANE_SIGNAL_TIME + LANE_CHANGE_TIME + .12;
  const end = car.z + car.v * TRACK_UNITS_PER_METRE * duration / .90;
  if (Math.floor(end / SECTION_LENGTH) !== Math.floor(car.z / SECTION_LENGTH)) return [];
  const first = sectionPosition(car.z);
  const last = sectionPosition(end);
  if (last >= EXIT_START - 55 && first < EXIT_CHOICE + 58) return [];
  const entering = laneLayout(first, car.branch);
  const leaving = laneLayout(last, car.branch);
  if (entering < .04 && leaving < .04) return [-1, 0, 1];
  if (entering > .96 && leaving > .96) return [-1, 1];
  return [];
}

function laneChangeClear(car, target, duration) {
  const targetLane = trafficLane(car, sectionPosition(car.z), target);
  const overlaps = (z, speed) => {
    const gap = z - car.z;
    const finalGap = gap + (speed - car.v) * TRACK_UNITS_PER_METRE * duration;
    return Math.min(gap, finalGap) < 39 && Math.max(gap, finalGap) > -38;
  };
  const playerLaneGap = race.x - (targetLane + branchOffset(race.course, car.z, car.branch ?? 0));
  if (Math.abs(playerLaneGap) < 27 && overlaps(race.z, race.v)) return false;
  const section = Math.floor(car.z / SECTION_LENGTH);
  return !race.traffic.some((other) => {
    if (other === car || other.branch !== car.branch || Math.floor(other.z / SECTION_LENGTH) !== section
        || !overlaps(other.z, other.v)) return false;
    return Math.abs(other.x - targetLane) < 30 || other.laneChange?.target === target;
  });
}

function updateTrafficSteering(car, dt) {
  const position = sectionPosition(car.z);
  const straight = trafficLane(car, position);
  if (!car.laneChange && race.elapsed >= car.changeAt && car.z > race.z + 22 && car.z < race.z + 440) {
    const options = trafficLaneChoices(car);
    const from = options.indexOf(options.includes(car.lane) ? car.lane : 1);
    const neighbors = [options[from - 1], options[from + 1]].filter(lane => lane !== undefined);
    if ((car.phase ?? 0) > 6) neighbors.reverse();
    const target = neighbors.find(lane => laneChangeClear(car, lane, LANE_SIGNAL_TIME + LANE_CHANGE_TIME));
    if (target !== undefined) car.laneChange = { target, direction: Math.sign(target - car.lane), elapsed: 0 };
    else car.changeAt = race.elapsed + .48;
  }
  const change = car.laneChange;
  if (!change) {
    car.x = straight;
    return;
  }
  const elapsed = change.elapsed + dt;
  if (change.elapsed < LANE_SIGNAL_TIME && elapsed >= LANE_SIGNAL_TIME && !laneChangeClear(car, change.target, LANE_CHANGE_TIME)) {
    car.laneChange = null;
    car.changeAt = race.elapsed + 1.2;
    car.x = straight;
    return;
  }
  change.elapsed = elapsed;
  const progress = clamp((elapsed - LANE_SIGNAL_TIME) / LANE_CHANGE_TIME, 0, 1);
  car.x = mix(straight, trafficLane(car, position, change.target), smooth(progress));
  car.yaw = change.direction * .19 * Math.sin(Math.PI * progress);
  if (progress === 1) {
    car.lane = change.target;
    car.laneChange = null;
    car.yaw = 0;
    car.changeAt = race.elapsed + 7 + (car.phase ?? 0) * .36;
    if (race.event?.merge && !race.practiceMerge) {
      race.practiceMerge = true;
      if (!race.damageFor) announce('ПЕРЕСТРОЕНИЕ ЗАВЕРШЕНО', 1.15);
    }
  }
}

function updateTrafficImpact(car, dt) {
  const impact = car.impact;
  impact.elapsed += dt;
  if (impact.spin) {
    car.v = Math.max(0, car.v - 46 * dt);
    const targetX = clamp(impact.startX + impact.direction * 55, -HALF_ROAD - 12, HALF_ROAD + 12);
    car.x = mix(impact.startX, targetX, smooth(impact.elapsed / .96));
    car.yaw = impact.direction * Math.PI * smooth(impact.elapsed / .72);
    car.braking = car.v > 0;
  } else if (impact.elapsed < .66) {
    car.v = Math.max(impact.cruise * .36, car.v - 39 * dt);
    car.braking = true;
  } else {
    car.v = Math.min(impact.cruise, car.v + 14 * dt);
    const lane = trafficLane(car, sectionPosition(car.z));
    car.x = mix(car.x, lane, 1 - Math.exp(-4 * dt));
    car.braking = false;
    if (car.v === impact.cruise) car.impact = null;
  }
}

function rect(color, x, y, width, height) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.ceil(width), Math.ceil(height));
}

function polygon(color, points, context = ctx) {
  context.fillStyle = color;
  context.beginPath();
  for (const [x, y] of points) context.lineTo(Math.round(x), Math.round(y));
  context.closePath();
  context.fill();
}

const skyColors = [
  ['#352350', '#242047'], ['#53315f', '#362650'], ['#783966', '#50295b'],
  ['#9d4673', '#693460'], ['#c65578', '#813765'], ['#df6a83', '#a9426d'],
  ['#f08788', '#c05476'], ['#fa9a86', '#df6e85'], ['#ffaf8e', '#ed8c91'],
];

function sky(z, bend, light) {
  for (let i = 0; i < skyColors.length; i++) {
    const [day, dusk] = skyColors[i];
    rect(day, 0, i * 12, WIDTH, 12);
    ctx.globalAlpha = light;
    rect(dusk, 0, i * 12, WIDTH, 12);
    ctx.globalAlpha = 1;
  }
  for (let i = 0; i < 39; i++) {
    const x = random(i + 925) * WIDTH;
    const y = random(i + 551) * 52;
    ctx.globalAlpha = (0.2 + light * 0.75) * (0.35 + random(i + 95) * 0.65);
    rect('#ffceba', x, y, i % 13 === 0 ? 2 : 1, 1);
  }
  ctx.globalAlpha = 1;
  const sunX = Math.round(228 - bend * 28);
  const sunY = Math.round(60 + light * 19);
  for (let y = -35; y <= 35; y++) {
    if (y > 1 && y % 8 >= 5) continue;
    const radius = Math.floor(Math.sqrt(36 ** 2 - y ** 2));
    rect(y < -10 ? '#ffd192' : y < 10 ? '#ffaf8d' : '#ff879a', sunX - radius, sunY + y, radius * 2, 1);
  }
  rect('#e28691', 0, 94, WIDTH, 13);
  for (let i = 0; i < 23; i++) {
    const x = ((random(i + 64) * 350 - z * 0.025) % 350 + 350) % 350;
    rect(i % 2 ? '#f9a49c' : '#a96183', x - 12, 96 + random(i + 76) * 11, 5 + random(i + 18) * 24, 1);
  }
  mountains(z, bend, 0.028, 91, '#713f6e', 0);
  mountains(z, bend, 0.07, 102, '#462b59', 19);
}

function mountains(z, bend, speed, y, color, seed) {
  const shift = z * speed + bend * 33;
  const first = Math.floor(shift / 20);
  const points = [[-22, 111]];
  for (let i = 0; i < 19; i++) {
    const x = (first + i) * 20 - shift;
    const height = 3 + random(first + i + seed) * (seed ? 12 : 23);
    points.push([x, y - height]);
  }
  points.push([WIDTH + 30, 111]);
  polygon(color, points);
}

function projection(z, scene) {
  const distance = z - scene.z;
  const k = 92 * scene.zoom * scene.pedalZoom / (distance + CAMERA_DISTANCE * scene.zoom);
  const position = sectionPosition(z);
  const index = Math.max(0, Math.floor(z / SECTION_LENGTH));
  const section = roadSection(scene.course, z);
  const roadCenter = center(z, scene.course);
  const x = WIDTH / 2 + (roadCenter - scene.center - scene.bearing * distance - scene.x) * k;
  const y = scene.horizon + (76 + scene.height - hill(z, scene.course)) * k;
  const exitOpacity = smooth((position - EXIT_START) / 90);
  const road = (route, branch, opacity, parent = -1) => {
    const offset = (sectionCenter(route, position, branch) - roadCenter) * k;
    const width = roadHalf(position, branch) * k;
    const split = Math.abs(exitOffset(route, position));
    const mainHalf = roadHalf(position, 0);
    const exitHalf = roadHalf(position, 1);
    const exitAccess = split + exitHalf - mainHalf > 8 && split < (mainHalf + exitHalf) * .92;
    let roadX = x + offset;
    const leaving = scene.departure > 0 && parent === scene.abandoned;
    if (leaving) {
      const side = scene.departureSide;
      const outside = side < 0 ? -width - 12 : WIDTH + width + 12;
      // Ease toward the edge without forcing an extra screen-width of travel.
      // The camera is already carrying the abandoned branch out of view.
      roadX = mix(roadX, outside, scene.departure);
    }
    const sceneryWeight = leaving ? opacity * (1 - scene.departure) : opacity;
    return { x: roadX, y, offset, width, opacity, sceneryWeight, narrowing: laneLayout(position, branch),
      dropSide: branch ? -route.side : route.side, exitAccess };
  };
  let primary = 0;
  let roads;
  if (index === scene.index) {
    primary = scene.chosen;
    roads = [road(section, 0, 1, 0), road(section, 1, exitOpacity, 1)];
  } else if (index === scene.index + 1) {
    primary = scene.chosen;
    // The road slots match across the section boundary for both choices.
    roads = [road(scene.next[0], 0, 1, 0), road(scene.next[1], 0, 1, 1),
      road(scene.next[0], 1, exitOpacity, 0), road(scene.next[1], 1, exitOpacity, 1)];
  } else {
    roads = [road(section, section.choice ?? 0, 1)];
  }
  return { x, y, k, z, roads, primary, index, scene };
}

function outerEdge(point, side) {
  const main = point.roads[point.primary];
  const edge = main.offset * side + main.width;
  return Math.max(edge, ...point.roads.map(road => mix(edge, road.offset * side + road.width, road.sceneryWeight)));
}

function ribbon(color, a, b, centerA, centerB, halfA, halfB) {
  polygon(color, [[a.x + centerA - halfA, a.y], [a.x + centerA + halfA, a.y],
    [b.x + centerB + halfB, b.y], [b.x + centerB - halfB, b.y]]);
}

function laneDivider(road, ending) {
  const lane = road.width * .92 / 3;
  if (ending) return road.dropSide * mix(lane, road.width * .92, road.narrowing);
  return -road.dropSide * lane * (1 - road.narrowing);
}

function forEachDash(a, b, near, far, draw) {
  const startOfCycle = Math.floor(a.z / LANE_REPEAT) * LANE_REPEAT;
  for (let cycle = startOfCycle; cycle < b.z; cycle += LANE_REPEAT) {
    const start = Math.max(a.z, cycle);
    const stop = Math.min(b.z, cycle + LANE_DASH);
    if (stop <= start) continue;
    const from = (start - a.z) / (b.z - a.z);
    const to = (stop - a.z) / (b.z - a.z);
    const head = { x: mix(near.x, far.x, from), y: mix(a.y, b.y, from) };
    const tail = { x: mix(near.x, far.x, to), y: mix(a.y, b.y, to) };
    draw(head, tail, from, to);
  }
}

function drawLaneDashes(a, b, near, far, paint, opacity) {
  forEachDash(a, b, near, far, (head, tail, from, to) => {
    const startWidth = mix(a.k, b.k, from) * .79;
    const endWidth = mix(a.k, b.k, to) * .79;
    for (const ending of [false, true]) {
      const fade = ending ? 1 - smooth((mix(near.narrowing, far.narrowing, (from + to) / 2) - .56) / .44) : 1;
      if (fade < .03) continue;
      const dividerA = laneDivider(near, ending);
      const dividerB = laneDivider(far, ending);
      ctx.globalAlpha = opacity * fade;
      ribbon(paint, head, tail, mix(dividerA, dividerB, from), mix(dividerA, dividerB, to), startWidth, endWidth);
    }
  });
}

function drawHatchedIsland(a, b, first, second) {
  const near = [a.roads[first], a.roads[second]];
  const far = [b.roads[first], b.roads[second]];
  if ([...near, ...far].some(road => !road)) return;
  const opacity = Math.min(...near.map((road, i) => (road.opacity + far[i].opacity) / 2));
  if (opacity < .12) return;

  const edges = ([roadA, roadB]) => {
    const [left, right] = roadA.x < roadB.x ? [roadA, roadB] : [roadB, roadA];
    return [left.x + left.width * .92, right.x - right.width * .92];
  };
  const [leftA, rightA] = edges(near);
  const [leftB, rightB] = edges(far);
  const gapA = rightA - leftA;
  const gapB = rightB - leftB;
  if (gapA <= 0 || gapB <= 0) return;
  const gap = (gapA / a.k + gapB / b.k) / 2;
  const fade = opacity * smooth(gap / 5) * (1 - smooth((gap - 28) / 27));
  if (fade < .04) return;
  ctx.globalAlpha = fade;
  polygon('#474050', [[leftA, a.y], [rightA, a.y], [rightB, b.y], [leftB, b.y]]);

  const run = 11;
  const period = 18;
  const leftExit = near[1].x < near[0].x;
  for (let stripe = Math.floor((a.z - run) / period) * period; stripe < b.z + 2; stripe += period) {
    const start = Math.max(a.z, stripe - 1.5);
    const stop = Math.min(b.z, stripe + run + 1.5);
    if (stop <= start) continue;
    const edgeAt = (z, direction) => {
      const slice = (z - a.z) / (b.z - a.z);
      const across = clamp((z - stripe + direction * 1.5) / run, 0, 1);
      return [mix(mix(leftA, leftB, slice), mix(rightA, rightB, slice), leftExit ? 1 - across : across), mix(a.y, b.y, slice)];
    };
    polygon('#d9c6c4', [edgeAt(start, -1), edgeAt(start, 1), edgeAt(stop, 1), edgeAt(stop, -1)]);
  }
}

function drawRoad(a, b, light) {
  if (Math.round(a.y) <= Math.round(b.y)) return;
  const band = Math.floor(a.z / ROAD_BAND_LENGTH) % 2 === 0;
  rect(band ? '#332347' : '#302140', 0, b.y, WIDTH, a.y - b.y + 1);
  const shoulder = light > .55 ? '#4a4059' : '#5c485c';
  const pavement = light > .55 ? (band ? '#36314a' : '#38334c') : (band ? '#41394c' : '#433b4e');
  const edgePaint = light > .55 ? '#d5c7d4' : '#e5d4cf';
  const lanePaint = light > .55 ? '#bfb3c3' : '#d4c1c0';
  for (let slot = a.roads.length - 1; slot >= 0; slot--) {
    const near = a.roads[slot];
    const far = b.roads[slot];
    if (!far) continue;
    if ((near.x + near.width < 0 && far.x + far.width < 0)
        || (near.x - near.width > WIDTH && far.x - far.width > WIDTH)) continue;
    const opacity = (near.opacity + far.opacity) / 2;
    if (opacity <= .04) continue;
    ctx.globalAlpha = opacity;
    ribbon(shoulder, near, far, 0, 0, near.width, far.width);
    ribbon(pavement, near, far, 0, 0, near.width * .92, far.width * .92);
    for (const side of [-1, 1]) {
      const edgeNear = side * near.width * .92;
      const edgeFar = side * far.width * .92;
      if (near.exitAccess && side === near.dropSide) {
        forEachDash(a, b, near, far, (head, tail, from, to) => {
          ribbon(edgePaint, head, tail, mix(edgeNear, edgeFar, from), mix(edgeNear, edgeFar, to),
            mix(a.k, b.k, from) * .86, mix(a.k, b.k, to) * .86);
        });
      } else {
        ribbon(edgePaint, near, far, edgeNear, edgeFar, a.k * .86, b.k * .86);
      }
    }
    drawLaneDashes(a, b, near, far, lanePaint, opacity);
  }
  if (a.scene.cargo && a.index === b.index
      && sectionPosition(a.z) >= CARGO_ZONE_START && sectionPosition(b.z) <= CARGO_ZONE_END) {
    const slot = cargoRoadSlot(a);
    const near = a.roads[slot];
    const far = b.roads[slot];
    if (near && far) {
      const target = cargoBaseMatches(a.index, a.scene.cargo);
      ctx.globalAlpha = near.opacity;
      ribbon(target ? '#467879' : '#555466', near, far, 0, 0, near.width * .58, far.width * .58);
      for (const side of [-1, 1]) ribbon(target ? '#b5ebc1' : '#a3a1ae', near, far,
        side * near.width * .58, side * far.width * .58, a.k * 1.4, b.k * 1.4);
      if (Math.floor(a.z / 15) % 2 === 0) {
        for (const side of [-1, 1]) ribbon('#e4cf92', near, far,
          side * near.width * .72, side * far.width * .72, a.k * 3, b.k * 3);
      }
    }
  }
  const position = sectionPosition(a.z);
  if (a.index === b.index && position > EXIT_START && position < EXIT_CHOICE) {
    if (a.roads.length === 2) drawHatchedIsland(a, b, 0, 1);
    if (a.roads.length === 4) {
      drawHatchedIsland(a, b, 0, 2);
      drawHatchedIsland(a, b, 1, 3);
    }
  }
  ctx.globalAlpha = 1;
}

const paints = {
  delivery: ['#596071', '#bccbc9', '#eff0d9'],
  player: ['#702445', '#c83153', '#f46675'],
  midnight: ['#342650', '#625cb4', '#b0a5f5'],
  dawn: ['#266681', '#60b7bd', '#c6f6d6'],
  amber: ['#74455a', '#b57359', '#e4ae77'], teal: ['#164d61', '#427d8b', '#86b0ae'],
  rose: ['#604357', '#966473', '#ce94a0'], cream: ['#60536c', '#948d88', '#ddd1ac'],
};

// The roof, deck, wheelbase and fascia describe each body independently of its paint.
const carModels = {
  kei: { width: 10, length: 15, wheelbase: 19, belt: 6.8, nose: 7.1, roof: 17.5, cabinBack: 1.5, cabinFront: 14, roofBack: 4, roofFront: 12, cabinWidth: .94 },
  sport: { width: 11.8, length: 14, wheelbase: 17.8, belt: 6.1, nose: 4.4, roof: 11.0, cabinBack: -7.8, cabinFront: 7.5, roofBack: -2.2, roofFront: 2.8, cabinWidth: .76 },
  hatch: { width: 9.7, length: 12, wheelbase: 15.5, belt: 7.3, nose: 6.2, roof: 14.3, cabinBack: -11, cabinFront: 6.4, roofBack: -8.2, roofFront: 2.4, cabinWidth: .89 },
  sedan: { width: 10.5, length: 15.4, wheelbase: 19.7, belt: 7.1, nose: 6.6, roof: 13.7, cabinBack: -9.4, cabinFront: 7.2, roofBack: -4.8, roofFront: 3.1, cabinWidth: .88 },
  wagon: { width: 10.6, length: 16.1, wheelbase: 19.3, belt: 7.4, nose: 6.8, roof: 14.6, cabinBack: -15.0, cabinFront: 7.0, roofBack: -13.4, roofFront: 3.0, cabinWidth: .91 },
};

function drawCar(x, y, size, paint, {
  model = 'sedan', brake = false, yaw = 0, signal = 0, suspension, spoiler = false, cargo = 0, context = ctx,
} = {}) {
  const [shade, body, highlight] = paints[paint];
  const car = carModels[model];
  const { width, length, belt, nose } = car;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const rear = cos >= 0;
  const side = sin >= 0 ? 1 : -1;
  let sprungBody;
  // Project every part around the same vertical axis, including wheels and lights.
  const shape = (color, points) => polygon(color, points.map(([wide, depth, height]) => {
    if (sprungBody) {
      // Rotate the body above the wheel centres; tyres stay planted on the road.
      const pivot = 3.2;
      const rollCos = Math.cos(sprungBody.roll);
      const rollSin = Math.sin(sprungBody.roll);
      const rolledWide = wide * rollCos - (height - pivot) * rollSin;
      height = pivot + wide * rollSin + (height - pivot) * rollCos
        + sprungBody.heave + depth * sprungBody.pitch;
      wide = rolledWide;
    }
    return [x + (wide * cos + depth * sin) * size,
      y - ((depth * cos - wide * sin) * .38 + height + 3) * size];
  }), context);
  const level = (wide, back, front, height, offset = 0, frontHeight = height, frontWidth = wide) => [
    [offset - wide, back, height], [offset + wide, back, height],
    [offset + frontWidth, front, frontHeight], [offset - frontWidth, front, frontHeight],
  ];
  const shell = (base, top, roof, side, tail, nose = tail) => {
    shape(roof, top);
    if (sin > .015) shape(side, [base[1], base[2], top[2], top[1]]);
    if (sin < -.015) shape(side, [base[0], base[3], top[3], top[0]]);
    if (rear) shape(tail, [base[0], base[1], top[1], top[0]]);
    else shape(nose, [base[2], base[3], top[3], top[2]]);
  };
  const panel = (color, left, right, low, high, depth) => shape(color, [
    [left, depth, low], [right, depth, low], [right, depth, high], [left, depth, high],
  ]);
  const glass = (lowerLeft, lowerRight, upperRight, upperLeft, color) => {
    const point = (along, up) => lowerLeft.map((value, i) => mix(
      mix(value, lowerRight[i], along), mix(upperLeft[i], upperRight[i], along), up));
    shape(color, [point(.075, .17), point(.925, .17), point(.91, .91), point(.09, .91)]);
  };

  shape('#21182b', level(width + 1, -length, length, -.6));
  for (const axle of [-car.wheelbase / 2, car.wheelbase / 2]) {
    for (const wheel of [-(width - 1.15), width - 1.15]) {
      shell(level(1.7, axle - 2.6, axle + 2.6, 0, wheel), level(1.7, axle - 2.6, axle + 2.6, 4.1, wheel),
        '#302737', '#241d30', '#201926');
    }
  }
  sprungBody = suspension;
  const sport = model === 'sport';
  const bumper = model === 'sedan' ? '#b7aab3' : '#3b2e42';
  shell(level(width * .93, -length, length, 2.25),
    level(width, -length, length, belt, 0, nose, width * (sport ? .85 : .97)), highlight, body, shade);
  if (model === 'kei') {
    // Cab-over proportions, a recessed open bed and small upright tailgate.
    shape('#515868', level(width * .84, -length + 1, .7, belt + .12));
    for (const side of [-1, 1]) {
      shell(level(.65, -length, 1, belt, side * width * .93),
        level(.65, -length, 1, belt + 1.5, side * width * .93), highlight, body, shade);
    }
  }
  if (sport) {
    const deck = (depth) => mix(belt, nose, (depth + length) / (length * 2));
    for (const vent of [-5.4, 5.4]) {
      for (const depth of [-10.8, -9.3]) {
        shape(shade, [[vent - 2.2, depth, deck(depth)], [vent + 2.2, depth, deck(depth)],
          [vent + 2.2, depth + .65, deck(depth + .65)], [vent - 2.2, depth + .65, deck(depth + .65)]]);
      }
    }
  }
  const base = level(width * car.cabinWidth, car.cabinBack, car.cabinFront, belt - .12);
  const roof = level(width * car.cabinWidth * .85, car.roofBack, car.roofFront, car.roof);
  shell(base, roof, highlight, body, body);
  if (rear) glass(base[0], base[1], roof[1], roof[0], '#362c49');
  else glass(base[3], base[2], roof[2], roof[3], '#64506c');
  if (Math.abs(sin) > .035) {
    const back = side > 0 ? 1 : 0;
    const front = side > 0 ? 2 : 3;
    glass(base[back], base[front], roof[front], roof[back], '#493b57');
    const pillar = model === 'wagon' ? .56 : .48;
    const edge = (a, b, fraction) => a.map((value, i) => mix(value, b[i], fraction));
    shape(body, [edge(base[back], base[front], pillar - .026), edge(base[back], base[front], pillar + .026),
      edge(roof[back], roof[front], pillar + .026), edge(roof[back], roof[front], pillar - .026)]);
    shape(bumper, [[side * width * .96, -length + 1, 3.3], [side * width * .92, length - 1, 3.3],
      [side * width * .92, length - 1, 3.8], [side * width * .96, -length + 1, 3.8]]);
  }

  if (model === 'kei') {
    for (let order = 0; order < cargo; order++) {
      const box = rear ? cargo - order - 1 : order;
      const offset = (box % 2 ? 1 : -1) * 4.2;
      const depth = -11.5 + Math.floor(box / 2) * 4.8;
      shell(level(3.4, depth - 2, depth + 2, belt + .2, offset),
        level(3.4, depth - 2, depth + 2, belt + 5, offset), '#ddb77a', '#ae794b', '#c79058');
      shape('#f2d6a0', level(.55, depth - 2, depth + 2, belt + 5.05, offset));
    }
  }

  const end = rear ? -length : length;
  if (rear) {
    panel('#33243a', -width * .94, width * .94, 3.25, belt - .34, end);
    const lamps = brake ? '#ffaba0' : '#f45c6e';
    if (sport) {
      for (const lamp of [-8.7, -5.8, 5.8, 8.7]) {
        shape(lamps, [[lamp - 1.1, end, 4.65], [lamp - .62, end, 5.55], [lamp + .62, end, 5.55],
          [lamp + 1.1, end, 4.65], [lamp + .62, end, 3.74], [lamp - .62, end, 3.74]]);
      }
      panel(highlight, -width * .96, width * .96, belt - .37, belt, end);
    } else {
      const inner = model === 'wagon' ? .73 : .60;
      panel(lamps, -width * .9, -width * inner, 4, belt - .52, end);
      panel(lamps, width * inner, width * .9, 4, belt - .52, end);
      panel(signal < 0 ? '#ffda68' : '#a66e64', -width * .90, -width * inner,
        belt - (signal < 0 ? 1.95 : 1.12), belt - .50, end);
      panel(signal > 0 ? '#ffda68' : '#a66e64', width * inner, width * .90,
        belt - (signal > 0 ? 1.95 : 1.12), belt - .50, end);
    }
    panel(model === 'kei' ? '#ffd86e' : '#f4dca6', -1.8, 1.8, 3.58, 4.55, end);
  } else {
    panel('#302736', -width * .79, width * .79, 3.24, nose - .25, end);
    panel('#ffe3ab', -width * .76, -width * .45, nose - 1.32, nose - .35, end);
    panel('#ffe3ab', width * .45, width * .76, nose - 1.32, nose - .35, end);
  }
  panel(bumper, -width * .9, width * .9, 2.35, 3.15, end);
  if (sport && rear) {
    panel('#211927', -8.6, -6.8, 1.38, 2.18, end);
    panel('#211927', 6.8, 8.6, 1.38, 2.18, end);
  }
  if (sport && spoiler) {
    const back = -length - .5;
    const front = -length + 3.5;
    for (const mount of [-6.5, 6.5]) {
      panel(shade, mount - .7, mount + .7, belt - .25, belt + 3.2, back + 1.5);
    }
    panel(shade, -width * .93, width * .93, belt + 2.5, belt + 3.3, back);
    shape(highlight, level(width * .93, back, front, belt + 3.3));
  }
}

function palm(x, y, size, seed) {
  const w = size * (seed % 2 ? 0.24 : -0.24);
  const topX = x + w;
  const topY = y - size;
  polygon('#301e43', [[x - size * .045, y], [x + size * .05, y], [topX + 1, topY], [topX - 1, topY]]);
  for (let i = 0; i < 6; i++) {
    const direction = i < 3 ? -1 : 1;
    const fan = i % 3;
    polygon('#352045', [[topX, topY + 2], [topX + direction * size * (.19 + fan * .07), topY - size * (.24 - fan * .12)],
      [topX + direction * size * (.30 + fan * .09), topY + size * (-.05 + fan * .12)],
      [topX + direction * size * .18, topY + size * (.01 + fan * .05)]]);
  }
}

function cargoRoadSlot(point) {
  return point.index === point.scene.index ? 1 : point.scene.chosen + 2;
}

function depotDoor(point) {
  const road = point.roads[cargoRoadSlot(point)];
  if (!road) return null;
  const side = roadSection(point.scene.course, point.z).side;
  return { x: road.x + side * (road.width + 45 * point.k), y: point.y, k: point.k, opacity: road.opacity };
}

function drawDepot(mark, point) {
  const door = depotDoor(point);
  if (!door || door.opacity < .05) return;
  const { x, y, k } = door;
  const pickup = mark.index % 2 === 0;
  ctx.globalAlpha = door.opacity;
  rect('#3a3e55', x - 43 * k, y - 57 * k, 86 * k, 57 * k);
  polygon('#747b86', [[x - 48 * k, y - 57 * k], [x - 34 * k, y - 69 * k],
    [x + 39 * k, y - 69 * k], [x + 46 * k, y - 57 * k]]);
  rect('#202b3c', x - 20 * k, y - 36 * k, 40 * k, 36 * k);
  rect('#8998a0', x - 23 * k, y - 39 * k, 46 * k, 4 * k);
  for (let row = 0; row < 3; row++) {
    rect('#ba8b56', x - 16 * k + row * 7 * k, y - (10 + row * 7) * k, 12 * k, 10 * k);
  }
  // The slatted shutter slides upward into its housing, revealing the loading bay.
  const openness = smooth(point.scene.cargo.shutters[mark.index] ?? 0);
  const shutterTop = y - 36 * k;
  const shutterBottom = y - 36 * k * openness;
  if (openness < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 20 * k, shutterTop, 40 * k, shutterBottom - shutterTop);
    ctx.clip();
    rect('#71818c', x - 20 * k, shutterTop, 40 * k, shutterBottom - shutterTop);
    for (let slat = 0; slat <= 9; slat++) {
      const slatY = y - (36 - slat * 4 + openness * 36) * k;
      rect('#a4b2b7', x - 20 * k, slatY, 40 * k, k);
      rect('#465866', x - 20 * k, slatY + k, 40 * k, k);
    }
    ctx.restore();
  }
  rect('#c3c9bd', x - 20 * k, Math.max(shutterTop, shutterBottom - 2 * k), 40 * k, 2 * k);
  for (const side of [-1, 1]) rect('#a4b2b7', x + side * 21 * k - k, y - 36 * k, 2 * k, 36 * k);
  rect(pickup ? '#9bc5b2' : '#e3bd84', x - 36 * k, y - 55 * k, 72 * k, 13 * k);
  if (k > .2) {
    ctx.fillStyle = '#233544';
    ctx.font = `500 ${Math.max(7, Math.round(10 * k))}px "IBM Plex Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(pickup ? 'ПОГРУЗКА' : 'ДОСТАВКА', x, y - 45 * k, 68 * k);
  }
  ctx.globalAlpha = 1;
}

function drawCargoTransfer(scene, playerX, playerY, playerScale) {
  const cargo = race.cargo;
  if (!cargo.active) return;
  const index = Math.floor(race.z / SECTION_LENGTH);
  const door = depotDoor(projection(index * SECTION_LENGTH + 1500, scene));
  if (!door) return;
  const pickup = cargo.phase === 'pickup';
  const t = smooth(cargo.transfer / CARGO_BOX_TIME);
  const bed = { x: playerX, y: playerY - 12 * playerScale };
  const warehouse = { x: door.x, y: door.y - 13 * door.k };
  const from = pickup ? warehouse : bed;
  const to = pickup ? bed : warehouse;
  const x = mix(from.x, to.x, t);
  const y = mix(from.y, to.y, t) - Math.sin(Math.PI * t) * 30;
  const size = mix(pickup ? door.k * 8 : playerScale * 5, pickup ? playerScale * 5 : door.k * 8, t);
  polygon('#d6a469', [[x - size, y - size], [x + size, y - size], [x + size, y + size], [x - size, y + size]]);
  polygon('#f1cd8f', [[x - size, y - size], [x, y - size * 1.5], [x + size, y - size], [x, y - size * .5]]);
  rect('#f4dba3', x - size * .16, y - size, size * .32, size * 2);
}

function drawLandmark(mark, point) {
  const { x, y, k } = point;
  if (mark.type === 'depot') {
    drawDepot(mark, point);
    return;
  }
  if (mark.type === 'reflectors') {
    for (const [index, road] of point.roads.entries()) {
      if (road.opacity <= .08) continue;
      for (const side of [-1, 1]) {
        const post = road.x + side * (road.width + 8 * k);
        if (post < -2 * k || post > WIDTH) continue;
        // Where branches still overlap, keep posts clear of the neighbouring pavement.
        const covered = point.roads.some((other, otherIndex) => {
          if (other === road || other.opacity <= .18) return false;
          if (Math.abs(post - other.x) <= other.width) return true;
          const otherPost = other.x + side * (other.width + 8 * k);
          const outside = (otherPost - post) * side;
          return outside < 9 * k && (outside > 0 || (outside === 0 && otherIndex < index));
        });
        if (covered) continue;
        ctx.globalAlpha = road.opacity;
        rect('#6c5474', post, y - 10 * k, 2 * k, 10 * k);
        rect('#ffd0a0', post, y - 10 * k, 2 * k, 3 * k);
      }
    }
    ctx.globalAlpha = 1;
    return;
  }
  if (mark.type === 'lyric') {
    const boardWidth = 124 * k;
    const boardHeight = 40 * k;
    const left = x + mark.side * (outerEdge(point, mark.side) + 17 * k + boardWidth / 2) - boardWidth / 2;
    const top = y - 64 * k;
    rect('#573850', left + boardWidth * .22, top + boardHeight, 4 * k, y - top - boardHeight);
    rect('#573850', left + boardWidth * .75, top + boardHeight, 4 * k, y - top - boardHeight);
    rect('#aa597b', left, top, boardWidth, boardHeight);
    rect('#271b38', left + 2 * k, top + 2 * k, boardWidth - 4 * k, boardHeight - 4 * k);
    rect('#673754', left + 6 * k, top + boardHeight / 2, boardWidth - 12 * k, 1);
    if (k >= .30) {
      ctx.fillStyle = mark.ink;
      ctx.font = `500 ${Math.max(9, Math.round(17 * k))}px "IBM Plex Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(mark.lines[0], left + boardWidth / 2, top + 16 * k, boardWidth - 9 * k);
      ctx.fillText(mark.lines[1], left + boardWidth / 2, top + 34 * k, boardWidth - 9 * k);
    }
    return;
  }
  if (mark.type === 'palm') {
    const side = mark.seed % 3 === 0 ? -1 : 1;
    palm(x + side * (outerEdge(point, side) + (15 + random(mark.seed) * 46) * k), y, (37 + random(mark.seed + 6) * 37) * k, mark.seed);
    return;
  }
  if (mark.type === 'pine') {
    const side = mark.seed % 3 === 0 ? -1 : 1;
    const tree = x + side * (outerEdge(point, side) + 28 * k);
    const height = (48 + 26 * random(mark.seed)) * k;
    rect('#38283e', tree - 2 * k, y - height * .42, 4 * k, height * .42);
    for (const level of [0, 1, 2]) {
      const base = y - height * (.15 + level * .18);
      const width = height * (.28 - level * .045);
      polygon(level === 2 ? '#34505a' : '#293b4c', [[tree - width, base], [tree, base - height * .52], [tree + width, base]]);
    }
    return;
  }
  if (mark.type === 'crane') {
    const tower = x + outerEdge(point, 1) + 31 * k;
    const top = y - 83 * k;
    rect('#3a254b', tower, top, 7 * k, y - top);
    polygon('#3a254b', [[tower - 38 * k, top + 21 * k], [tower, top], [tower + 28 * k, top],
      [tower + 28 * k, top + 5 * k], [tower, top + 5 * k]]);
    rect('#664366', tower - 29 * k, top + 16 * k, k, 29 * k);
    rect('#ed8592', tower + 24 * k, top, 3 * k, 2 * k);
    return;
  }
  if (mark.type === 'fork') {
    const size = k * 30;
    const left = x + mark.side * (outerEdge(point, mark.side) + size) - size;
    rect('#674466', left + size, y - size * 1.4, Math.max(1, k * 3), size * 1.4);
    if (size >= 6) {
      rect('#201b35', left, y - size * 1.65, size * 2, size * 0.68);
      if (size >= 11) {
        ctx.fillStyle = '#ffd197';
        ctx.font = `500 ${Math.max(8, Math.round(size * .21))}px "IBM Plex Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(mark.side > 0 ? `${mark.depot ? 'БАЗА' : 'СЪЕЗД'} ›` : `‹ ${mark.depot ? 'БАЗА' : 'СЪЕЗД'}`, left + size, y - size * 1.25);
      }
    }
  }
}

function drawHeadlights(state, scene, visibility) {
  const section = roadSection(state.course, state.z);
  const branch = section.choice ?? Number(Math.abs(state.x - exitOffset(section, sectionPosition(state.z))) < Math.abs(state.x));
  const cars = [{ z: state.z, x: state.x - branchOffset(state.course, state.z, branch),
    branch, yaw: state.yaw, model: state.cargo ? 'kei' : 'sport' }, ...state.traffic];
  const night = clamp(state.z / DUSK_DISTANCE, 0, 1);
  ctx.save();
  for (const car of cars) {
    if (car.z < state.z - 22 || car.z > state.z + 700) continue;
    const model = carModels[car.model ?? 'sedan'];
    const yaw = car.yaw ?? 0;
    const carIndex = Math.floor(car.z / SECTION_LENGTH);
    const ground = (distance, lateral) => {
      const z = car.z + Math.cos(yaw) * distance;
      if (z < scene.z - 40 * scene.zoom) return null;
      const point = projection(z, scene);
      const branch = point.index === carIndex ? car.branch ?? 0 : 0;
      const parent = point.index === carIndex
        ? (car.arrival?.index === point.index ? car.arrival.branch : point.primary) : car.branch ?? 0;
      const slot = point.index === scene.index ? branch
        : point.index === scene.index + 1 ? parent + branch * 2 : point.primary;
      const road = point.roads[slot];
      if (!road || road.opacity < .05) return null;
      return { x: road.x + (car.x + Math.sin(yaw) * distance + lateral * Math.cos(yaw)) * point.k,
        y: point.y, opacity: road.opacity, z };
    };
    for (const side of [-1, 1]) {
      for (let band = 7; band >= 0; band--) {
        const edge = (step, across) => {
          const t = step / 8;
          return ground(model.length * CAR_DEPTH_SCALE + t * 70,
            side * model.width * .65 * CAR_WIDTH_SCALE + across * mix(1.6, 13, t));
        };
        const points = [edge(band, -1), edge(band, 1), edge(band + 1, 1), edge(band + 1, -1)];
        if (points.some(point => !point)) continue;
        const depth = Math.min(...points.map(point => point.z - scene.z));
        const cutoff = visibility.find(row => row.depth >= depth)?.horizon ?? HEIGHT;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, WIDTH, Math.ceil(cutoff + 2));
        ctx.clip();
        ctx.globalAlpha = (.025 + night * .035) * (1 - band / 8) ** 1.5 * Math.min(...points.map(point => point.opacity));
        polygon('#ffe3ae', points.map(point => [point.x, point.y]));
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

function drawTrafficCar(car, point) {
  const branch = car.branch ?? 0;
  const parent = car.arrival?.index === point.index ? car.arrival.branch : point.primary;
  const slot = point.index === point.scene.index ? branch
    : point.index > point.scene.index ? parent + branch * 2 : point.primary;
  const road = point.roads[slot];
  const opacity = road?.opacity ?? 0;
  if (point.k <= .10 || opacity <= .04) return;
  const x = road.x + car.x * point.k;
  const change = car.laneChange;
  const signal = change && Math.floor(change.elapsed / .18) % 2 === 0 ? change.direction : 0;
  ctx.globalAlpha = opacity;
  drawCar(x, point.y, point.k * CAR_WIDTH_SCALE, car.paint, { model: car.model, yaw: car.yaw, brake: car.braking, signal });
  ctx.globalAlpha = 1;
}

function drawSpeedTrails(scene, intensity) {
  if (intensity <= 0) return;
  for (const side of [-1, 1]) {
    const step = (scene.z + (side + 1) * 2.75) / 11;
    for (let i = 0; i < 5; i++) {
      const source = Math.floor(step) - i;
      const motion = (step % 1 + i) / 5;
      const spread = random(source + side * 710);
      const x = WIDTH / 2 + side * (85 + motion * (64 + 38 * spread));
      const y = scene.horizon + motion * (72 + spread * 35);
      const length = (7 + motion * 24) * intensity;
      ctx.globalAlpha = intensity * Math.sin(Math.PI * motion) * .48;
      polygon('#ffb8ae', [[x, y], [x + side * length, y + length * .53], [x + side * length, y + length * .53 + 1.3]]);
    }
  }
  ctx.globalAlpha = 1;
}

function drawContactSparks(sparks, x, y, scale) {
  for (const { side, alongCar, age, seed } of sparks) {
    const progress = age / SPARK_LIFE;
    const contactX = x + side * (carModels[race.cargo ? 'kei' : 'sport'].width - .5) * scale;
    const contactY = y - (5 + alongCar * 3) * scale;
    const flash = Math.max(0, 1 - progress * 5);
    if (flash > 0) {
      const radius = (3 + flash * 4) * scale;
      ctx.globalAlpha = flash;
      polygon('#fff0a4', [[contactX - radius, contactY], [contactX, contactY - radius * .46],
        [contactX + radius, contactY], [contactX, contactY + radius * .46]]);
    }
    for (let i = 0; i < 14; i++) {
      const reach = 9 + random(seed + i * 17) * 30;
      const sx = contactX + side * (1 + progress * reach);
      const sy = contactY + progress * (random(seed + i * 31) * 21 - 9) + progress ** 2 * 10;
      const length = (3 + reach * .30) * (1 - progress);
      ctx.globalAlpha = (1 - progress) * .92;
      polygon(i < 5 ? '#fff2bc' : '#ffa14e', [[sx, sy], [sx + side * length, sy + 2.8], [sx + side, sy + 1.4]]);
    }
  }
  ctx.globalAlpha = 1;
}

function raceScene(state) {
  const z = state.z;
  const motion = !reducedMotion?.matches;
  const cameraSpeed = motion ? smooth((state.v * KM_PER_HOUR - 65) / 235) : 0;
  const cameraOffset = (state === preview ? -44 : 0) + (motion ? state.cameraOffset : 0);
  const course = state.course;
  const index = Math.floor(z / SECTION_LENGTH);
  const section = roadSection(course, z);
  const chosen = section.choice ?? 0;
  const position = sectionPosition(z);
  const departure = section.choice === null ? 0 : smooth((position - EXIT_CHOICE) / EXIT_VISUAL_TRANSITION);
  const abandoned = 1 - chosen;
  const departureSide = section.side * (abandoned ? 1 : -1);
  let bearing = (center(z + 2, course) - center(z - 2, course)) / 4;
  if (chosen && position < EXIT_CHOICE + EXIT_CAMERA_TRANSITION) {
    const incomingBearing = (sectionCenter(section, position + 2, 0) - sectionCenter(section, position - 2, 0)) / 4;
    bearing = mix(incomingBearing, bearing, smooth((position - EXIT_CHOICE) / EXIT_CAMERA_TRANSITION));
  }
  return { z, course, index, chosen, departure, abandoned, departureSide, cargo: state.cargo,
    next: [nextSection(index, section, 0), nextSection(index, section, 1)],
    cameraSpeed, cameraOffset, x: state.x + cameraOffset, center: center(z, course), height: hill(z, course),
    bearing,
    zoom: 1 - cameraSpeed * .27, pedalZoom: motion ? 1 + state.cameraZoom : 1, horizon: 102 - cameraSpeed * 11 };
}

function render() {
  const state = mode === 'intro' ? preview : race;
  const scene = raceScene(state);
  const { z, course, cameraSpeed, cameraOffset } = scene;
  const light = clamp(z / DUSK_DISTANCE, 0, 1);
  sky(z, scene.bearing + cameraOffset * .008, light);
  rect('#302140', 0, 106, WIDTH, HEIGHT - 106);

  // Keep the closest horizon so a crest hides road and objects behind it.
  const first = Math.floor((z - 46 * scene.zoom) / 5) * 5;
  let near = projection(first, scene);
  let horizon = HEIGHT;
  const visibility = [];
  for (let sample = first + 5; sample <= z + 1280; sample += sample < z + 190 || sample % 10 !== 0 ? 5 : 10) {
    const depth = sample - z;
    const far = projection(sample, scene);
    visibility.push({ depth, horizon });
    if (far.y < horizon && near.y > far.y) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, WIDTH, Math.ceil(horizon));
      ctx.clip();
      drawRoad(near, far, light);
      ctx.restore();
    }
    horizon = Math.min(horizon, far.y);
    near = far;
  }

  drawHeadlights(state, scene, visibility);
  const cars = state.traffic;
  const objects = cars.filter((car) => car.z >= z && car.z < z + 940)
    .map((car) => ({ ...car, type: 'car' }));
  const firstSection = Math.max(0, Math.floor((z - 26) / SECTION_LENGTH));
  const lastSection = Math.floor((z + 800) / SECTION_LENGTH);
  const signs = [];
  for (let index = firstSection; index <= lastSection; index++) {
    const entry = index * SECTION_LENGTH;
    const section = roadSection(course, entry);
    const lyric = lyricSigns[index % lyricSigns.length];
    signs.push({ ...lyric, z: entry + 490 }, { z: entry + 730, side: section.side, type: 'fork', depot: Boolean(state.cargo) });
    if (state.cargo && entry + 1500 > z - 26 && entry + 1500 < z + 800) {
      objects.push({ z: entry + 1500, type: 'depot', index });
    }
    if (section.seed % 3 === 0) objects.push({ z: entry + 1110, type: 'crane' }, { z: entry + 1360, type: 'crane' });
  }
  for (let i = Math.max(0, Math.floor(z / 88)); i * 88 < z + 780; i++) {
    const palmZ = i * 88 + random(i + 356) * 38;
    const side = i % 3 === 0 ? -1 : 1;
    const treeSection = roadSection(course, palmZ);
    if (state.cargo && sectionPosition(palmZ) > 1250 && side === treeSection.side) continue;
    if (signs.some((sign) => sign.side === side && Math.abs(sign.z - palmZ) < 108)) continue;
    objects.push({ z: palmZ, type: treeSection.scenic ? 'pine' : 'palm', seed: i });
  }
  for (const mark of signs) {
    if (mark.z > z - 26 && mark.z < z + 800) objects.push(mark);
  }
  for (let postZ = Math.ceil((z - 24) / REFLECTOR_SPACING) * REFLECTOR_SPACING; postZ < z + 480; postZ += REFLECTOR_SPACING) {
    objects.push({ z: postZ, type: 'reflectors' });
  }
  objects.sort((a, b) => b.z - a.z);
  for (const mark of objects) {
    if (mark.z < z - 24) continue;
    const point = projection(mark.z, scene);
    const cutoff = visibility.find((row) => row.depth >= mark.z - z)?.horizon ?? HEIGHT;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, Math.min(HEIGHT, Math.ceil(cutoff + 2)));
    ctx.clip();
    if (mark.type === 'car') {
      drawTrafficCar(mark, point);
    } else {
      drawLandmark(mark, point);
    }
    ctx.restore();
  }

  const player = projection(z, scene);
  const playerX = player.x + state.x * player.k;
  if (mode !== 'intro') drawSpeedTrails(scene, smooth((cameraSpeed - .24) / .76));
  if (state.v > 12 && (state.offroad || state.slip > .14)) {
    const count = state.offroad ? 12 : Math.ceil(state.slip * 12);
    for (let i = 0; i < count; i++) {
      const trail = random(z * .13 + i * 17);
      const x = playerX + (i % 2 ? 14 : -14) - state.lateral * trail * .24;
      const color = state.offroad ? '#ad6c8c' : '#cdb7cb';
      ctx.globalAlpha = (1 - trail) * .6;
      rect(color, x + random(z + i) * 5 - 2, player.y + trail * 17, 2 + trail * 4, 1 + trail * 2);
    }
    ctx.globalAlpha = 1;
  }
  if (state.hit > .12 && Math.floor(state.hit * 22) % 2 === 0) ctx.globalAlpha = .55;
  const playerScale = player.k * CAR_WIDTH_SCALE;
  drawCar(playerX, player.y, playerScale, state.cargo ? 'delivery' : profile.paint, {
    model: state.cargo ? 'kei' : 'sport', brake: state.braking, yaw: state.yaw, suspension: state.suspension,
    spoiler: !state.cargo && profile.spoiler,
    cargo: state.cargo ? state.cargo.boxes - Number(state.cargo.active && state.cargo.phase === 'delivery') : 0,
  });
  ctx.globalAlpha = 1;
  for (const car of cars.filter((car) => car.z >= z - 22 && car.z < z).sort((a, b) => b.z - a.z)) {
    drawTrafficCar(car, projection(car.z, scene));
  }
  if (state.sparks.length) drawContactSparks(state.sparks, playerX, player.y, playerScale);
  if (state.cargo) drawCargoTransfer(scene, playerX, player.y, playerScale);
}

function challengePercent() {
  const from = race.event.from ?? 0;
  return clamp(Math.floor((race.z - from) / (race.event.finish - from) * 100), 0, 100);
}

function updateHud() {
  if (mode === 'intro') return;
  updateHudPose();
  const durability = `${race.hitsLeft}/${MAX_HITS}`;
  if (hud.durability.textContent !== durability) {
    hud.durability.textContent = durability;
    hud.durability.parentElement.classList.toggle('danger', race.hitsLeft <= 1);
    hud['health-lamps'].className = `health-lamps health-${race.hitsLeft}`;
  }
  hud.speed.textContent = String(Math.round(race.v * KM_PER_HOUR)).padStart(3, '0');
  hud.velocity.style.width = `${Math.min(100, race.v / CRUISE_LIMIT * 100)}%`;
  const position = sectionPosition(race.z);
  const section = roadSection(race.course, race.z);
  const approachingFork = position >= EXIT_START - 175 && position < EXIT_CHOICE;
  hud['route-detail'].hidden = !approachingFork;
  if (position >= 165 && position < 385) hud.route.textContent = 'СУЖЕНИЕ · 2 ПОЛОСЫ';
  else if (approachingFork) {
    hud.route.textContent = section.side > 0 ? 'СЪЕЗД ›' : '‹ СЪЕЗД';
    hud['route-detail'].textContent = 'СЪЕЗД СВОБОДНЕЕ';
  } else if (race.event?.intact) hud.route.textContent = 'ЦЕЛЬ · 3/3';
  else if (race.event?.passes) hud.route.textContent = `ОБГОНЫ · ${Math.min(race.passes, race.event.passes)}/${race.event.passes}`;
  else hud.route.textContent = '';
  if (race.cargo) updateCargoHud();
  else if (race.event) {
    const bar = hud['challenge-progress'];
    const percent = challengePercent();
    if (Number(bar.value) !== percent) {
      bar.value = percent;
      hud['challenge-percent'].textContent = `${percent}%`;
    }
  }
  const message = race.countdown > 0 ? Math.ceil(race.countdown) : race.noticeFor > 0 ? race.notice : '';
  if (hud.message.textContent !== String(message)) hud.message.textContent = message;
  hud.message.classList.toggle('damage', race.damageFor > 0);
  const score = pointsFormat.format(race.score);
  if (hud.score.textContent !== score) hud.score.textContent = score;
  const multiplier = `×${race.multiplier}`;
  if (hud.multiplier.textContent !== multiplier) {
    hud.multiplier.textContent = multiplier;
    hud.multiplier.ariaLabel = `Множитель ${race.multiplier}`;
  }
  updateRewardHud(mode === 'running' && !race.damageFor ? race.rewards[0] : undefined);
}

function placeHudPanels() {
  hud.hud.style.perspective = `${HUD_VIEW_DISTANCE * 100}cqw`;
  const panels = [
    ['hud-health', .122, .103], ['hud-nav', .50, .087], ['hud-speed', .878, .103],
    ['hud-challenge', .18, .915], ['hud-score', .825, .915],
  ];
  for (const [id, x, y] of panels) {
    const u = x - .5;
    const v = (y - .5) * HEIGHT / WIDTH;
    // Normal of the sphere at the panel centre. Panels face into the dome.
    const normalZ = Math.sqrt(HUD_RADIUS ** 2 - u ** 2 - v ** 2);
    const depth = HUD_RADIUS - normalZ;
    const projection = 1 - depth / HUD_VIEW_DISTANCE;
    const yaw = -Math.atan2(u, normalZ) * 180 / Math.PI;
    const pitch = Math.atan2(v, Math.hypot(u, normalZ)) * 180 / Math.PI;
    const style = byId(id).style;
    style.left = `${50 + u * projection * 100}%`;
    style.top = `${50 + (y - .5) * projection * 100}%`;
    style.transform = `translate3d(-50%, -50%, ${depth * 100}cqw) rotateY(${yaw}deg) rotateX(${pitch}deg)`;
  }
}

function updateHudPose() {
  // Follow the road's screen-space motion with a small fraction of its travel.
  const x = reducedMotion?.matches ? 0 : -clamp(race.cameraOffset * .020, -.22, .22);
  const transform = x ? `translateX(${x.toFixed(3)}cqw)` : '';
  if (hud['hud-dome'].style.transform !== transform) {
    hud['hud-dome'].style.transform = transform;
  }
}

function updateRewardHud(reward) {
  if (displayedReward !== reward) {
    displayedReward = reward;
    rewardAnimation?.cancel();
    hud.reward.hidden = !reward;
    if (!reward) return;

    hud.reward.className = `reward reward-${reward.kind}`;
    hud['reward-title'].textContent = reward.phrase;
    hud['reward-points'].textContent = `+${pointsFormat.format(reward.points)}`;
    hud['reward-bonus'].hidden = reward.bonus === 0;
    hud['reward-bonus'].textContent = reward.bonus ? `МНОЖИТЕЛЬ ×${reward.previousMultiplier} → ×${reward.multiplier}` : '';
    if (!reducedMotion?.matches) {
      rewardAnimation = hud.reward.animate?.([
        { opacity: reward.kind === 'close' ? .38 : .62 },
        { opacity: 1 },
      ], { duration: 150, easing: 'ease-out' });
    }
  }
  if (reward) hud.reward.style.opacity = String(Math.min(1, reward.remaining / .22));
}

function initAudio() {
  if (muted || !window.AudioContext) return;
  if (!audio) {
    const context = new AudioContext();
    const motor = context.createOscillator();
    const motorBody = context.createOscillator();
    const bodyGain = context.createGain();
    const gain = context.createGain();
    const effects = context.createGain();
    const filter = context.createBiquadFilter();
    const wind = context.createBufferSource();
    const windFilter = context.createBiquadFilter();
    const windGain = context.createGain();
    wind.buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const noise = wind.buffer.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
    wind.loop = true;
    windFilter.type = 'bandpass';
    windFilter.Q.value = .65;
    windGain.gain.value = 0;
    wind.connect(windFilter).connect(windGain).connect(context.destination);
    // A few exhaust harmonics keep the engine tonal without the sawtooth's bright buzz.
    motor.setPeriodicWave(context.createPeriodicWave(
      new Float32Array(6), new Float32Array([0, 1, .32, .14, .06, .025])));
    motorBody.type = 'sine';
    bodyGain.gain.value = .45;
    gain.gain.value = 0;
    effects.gain.value = 1;
    effects.connect(context.destination);
    filter.frequency.value = 180;
    filter.Q.value = .45;
    motor.connect(filter).connect(gain).connect(context.destination);
    motorBody.connect(bodyGain).connect(filter);
    motor.start();
    motorBody.start();
    wind.start();
    const music = typeof SynthwaveScore === 'function' ? new SynthwaveScore(context) : null;
    if (race) music?.reset(race.seed);
    audio = { context, motor, motorBody, gain, filter, windFilter, windGain, effects, music,
      engine: { gear: 0, speed: race?.v ?? 0, time: context.currentTime, acceleration: 0, shiftUntil: 0 } };
  }
  if (!['running', 'closed'].includes(audio.context.state)) audio.context.resume().catch(() => {});
}

function playOvertakeSound(kind) {
  if (!audio || muted || audio.context.state !== 'running') return;
  audio.music?.duck();
  const { context, effects } = audio;
  const notes = kind === 'close' ? [494, 659, 784] : kind === 'near' ? [440, 587] : [392];
  for (const [index, frequency] of notes.entries()) {
    const time = context.currentTime + index * .042;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.type = 'triangle';
    tone.frequency.value = frequency;
    envelope.gain.setValueAtTime(.001, time);
    envelope.gain.linearRampToValueAtTime(.044, time + .014);
    envelope.gain.exponentialRampToValueAtTime(.001, time + .115);
    tone.connect(envelope).connect(effects);
    tone.start(time);
    tone.stop(time + .12);
  }
}

function updateAudio() {
  if (!audio) return;
  const { context, motor, motorBody, gain, filter, windFilter, windGain, effects } = audio;
  const now = context.currentTime;
  const active = mode === 'running' && !muted;
  const speed = race?.v ?? 0;
  const speedRatio = speed / CRUISE_LIMIT;
  const engine = audio.engine;
  const dt = clamp(now - engine.time, 0, .1);
  const acceleration = active && !race.countdown && dt > 0 ? (speed - engine.speed) / dt : 0;
  engine.acceleration = mix(engine.acceleration, acceleration, 1 - Math.exp(-5 * dt));
  engine.speed = speed;
  engine.time = now;
  const previousGear = engine.gear;
  while (engine.gear < ENGINE_GEARS.length - 1 && speed >= ENGINE_GEARS[engine.gear]) engine.gear++;
  // Separate downshift thresholds prevent hunting near a shift point.
  while (engine.gear > 0 && speed < ENGINE_GEARS[engine.gear - 1] * .78) engine.gear--;
  if (engine.gear !== previousGear) engine.shiftUntil = now + .18;
  const shifting = now < engine.shiftUntil;
  const gas = pressed('gas') && !race?.countdown;
  const load = gas ? .18 + .82 * smooth(Math.max(0, engine.acceleration) / 18) : .08;
  // The sixth gear is an overdrive: cruising at 300 km/h settles around 2700 RPM.
  const rpm = Math.max(850, speed / ENGINE_GEARS[engine.gear] * (engine.gear === 5 ? 2700 : 4400));
  const firingFrequency = rpm / 30;
  motor.frequency.setTargetAtTime(firingFrequency, now, .065);
  motorBody.frequency.setTargetAtTime(firingFrequency * .50, now, .09);
  filter.frequency.setTargetAtTime(150 + load * 300 + speedRatio * 65, now, .16);
  gain.gain.setTargetAtTime(active ? (.018 + load * .028) * (shifting ? .55 : 1) : 0, now, .08);
  windFilter.frequency.setTargetAtTime(420 + speed * 15, now, .1);
  windGain.gain.setTargetAtTime(active ? .018 * speedRatio ** 2 : 0, now, .15);
  effects.gain.setTargetAtTime(active ? 1 : 0, now, .025);
  const section = race && roadSection(race.course, race.z);
  audio.music?.update({
    active: active && !musicMuted,
    speed: Math.min(1, speedRatio),
    gas: pressed('gas'),
    offroad: Boolean(race?.offroad),
    collision: (race?.damageFor ?? 0) > 0,
    scenic: Boolean(section?.scenic || section?.choice === 1),
    night: clamp((race?.z ?? 0) / DUSK_DISTANCE, 0, 1),
  });
}

const keymap = { ArrowUp: 'gas', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'gas', KeyA: 'left', KeyD: 'right' };
function clearControls() {
  keys.clear();
  heldCodes.clear();
  pointerKeys.clear();
  for (const button of document.querySelectorAll('.touch .held')) button.classList.remove('held');
}

window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape') {
    if (!event.repeat) togglePause();
    return;
  }
  const key = keymap[event.code];
  if (!key || mode !== 'running' || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  heldCodes.add(event.code);
  keys.add(key);
});
window.addEventListener('keyup', (event) => {
  const key = keymap[event.code];
  if (!key || !heldCodes.delete(event.code)) return;
  if (![...heldCodes].some((code) => keymap[code] === key)) keys.delete(key);
});
window.addEventListener('blur', () => {
  clearControls();
  if (mode === 'running') setMode('paused');
});

for (const button of document.querySelectorAll('[data-key]')) {
  button.addEventListener('pointerdown', (event) => {
    if (mode !== 'running' || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pointerKeys.set(event.pointerId, button.dataset.key);
    button.classList.add('held');
  });
  const release = (event) => {
    pointerKeys.delete(event.pointerId);
    button.classList.toggle('held', [...pointerKeys.values()].includes(button.dataset.key));
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}

playButton.addEventListener('click', () => {
  const clickedAt = testResults ? performance.now() : 0;
  initAudio();
  if (mode === 'paused') {
    togglePause();
    return;
  }
  const retry = mode === 'lost' || mode === 'finished';
  if (testResults && retry) recordPlaytestDecision('repeats', clickedAt);
  start(mode === 'intro' ? null : race.event, retry);
});
challengeButton.addEventListener('click', showModes);
garageButton.addEventListener('click', showGarage);
resumeButton.addEventListener('click', () => {
  const event = returnEvent();
  if (!event || testResults) return;
  initAudio();
  start(event);
});
saveGoalButton.addEventListener('click', () => {
  profile.goal = profile.goal ? null : nextPersonalGoal() ?? null;
  writeSave(PROFILE_KEY, profile);
  updateGoalAction();
});
updateReturnAction();
menuButton.addEventListener('click', () => {
  if (exitPlaytest && mode === 'lost') recordPlaytestDecision('returns');
  setMode('intro');
});
pauseButton.addEventListener('click', togglePause);
soundButton.addEventListener('click', () => {
  muted = !muted;
  soundButton.setAttribute('aria-pressed', String(!muted));
  if (muted) audio?.music?.pause();
  else if (mode === 'running') initAudio();
});
musicButton.hidden = !window.AudioContext || typeof SynthwaveScore !== 'function';
musicButton.setAttribute('aria-pressed', String(!musicMuted));
musicButton.addEventListener('click', () => {
  musicMuted = !musicMuted;
  musicButton.setAttribute('aria-pressed', String(!musicMuted));
  writeSave(MUSIC_KEY, musicMuted);
  if (musicMuted) audio?.music?.pause();
  else if (mode === 'running') initAudio();
});

const lyricSigns = [
  { side: 1, lines: ['НОЧЬ', 'НЕ ОТПУСКАЕТ'], ink: '#f297b9' },
  { side: -1, lines: ['ДАЖЕ ТЬМА', 'УСТАЁТ'], ink: '#f6a4bd' },
  { side: 1, lines: ['МЫ ЕЩЁ', 'В ПУТИ'], ink: '#ffc8ab' },
  { side: -1, lines: ['УТРО', 'НАЙДЁТ НАС'], ink: '#ffdda8' },
].map((sign) => ({ ...sign, type: 'lyric' }));
const preview = newRace();
preview.z = 360;
preview.v = 47;
preview.traffic = [];
preview.x = previewLaneCenter(preview.z);
placeHudPanels();

function previewLaneCenter(z) {
  const position = sectionPosition(z);
  const road = {
    width: roadHalf(position, 0),
    narrowing: laneLayout(position, 0),
    dropSide: roadSection(preview.course, z).side,
  };
  return (laneDivider(road, false) + laneDivider(road, true)) / 2;
}

function updatePreview(dt) {
  if (reducedMotion?.matches) return;
  preview.elapsed += dt;
  preview.z += preview.v * TRACK_UNITS_PER_METRE * dt;
  preview.x = previewLaneCenter(preview.z);
  preview.yaw = Math.atan2(previewLaneCenter(preview.z + 2) - previewLaneCenter(preview.z - 2), 4);
  preview.suspension.heave = .16 * Math.sin(preview.z * .14);
  chooseRoad(preview);
}

function frame(timestamp) {
  const dt = lastFrame === undefined ? 0 : clamp((timestamp - lastFrame) / 1000, 0, .1);
  lastFrame = timestamp;
  if (mode === 'intro') updatePreview(dt);
  else if (mode === 'running') {
    accumulated += dt;
    while (accumulated >= STEP && mode === 'running') {
      accumulated -= STEP;
      update(STEP);
    }
  }
  render();
  updateHud();
  updateAudio();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
