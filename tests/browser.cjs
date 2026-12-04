'use strict';

// Технический сценарий реального Chrome/CDP; Node.js 22+, без npm-зависимостей.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = resolve(__dirname, '..');
const output = fs.mkdtempSync(join(os.tmpdir(), 'last-light-browser-'));
const profile = join(output, 'profile');
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--disable-crashpad-for-testing',
  '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const delay = ms => new Promise(done => setTimeout(done, ms));
let connection, launchError;
browser.on('error', error => { launchError = error; });
(async () => {
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 120 && !fs.existsSync(portFile) && !launchError; i++) await delay(100);
  if (launchError) throw launchError;
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  connection = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, fail) => { connection.onopen = done; connection.onerror = fail; });
  let id = 0;
  const pending = new Map(), errors = [];
  connection.onmessage = ({ data }) => {
    const answer = JSON.parse(data);
    if (answer.id) {
      const request = pending.get(answer.id); pending.delete(answer.id);
      if (answer.error) request.fail(new Error(JSON.stringify(answer.error)));
      else request.done(answer.result);
    } else if (answer.method === 'Runtime.exceptionThrown') errors.push(answer.params.exceptionDetails);
  };
  const call = (method, params = {}) => new Promise((done, fail) => {
    const serial = ++id; pending.set(serial, { done, fail });
    connection.send(JSON.stringify({ id: serial, method, params }));
  });
  const run = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const shot = async name => {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(join(output, name + '.png'), Buffer.from(data, 'base64'));
  };
  const click = async selector => {
    const box = await run(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
    assert.ok(box.width && box.height, selector);
    for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', {
      type, x: box.x + box.width / 2, y: box.y + box.height / 2, button: 'left', clickCount: 1,
    });
  };
  const key = (code, down, virtualKey) => call('Input.dispatchKeyEvent', {
    type: down ? 'rawKeyDown' : 'keyUp', code, key: code === 'Escape' ? 'Escape' : code,
    windowsVirtualKeyCode: virtualKey,
  });
  const size = async (width, height, touch = false) => {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
    await call('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: 2 });
    await delay(80);
  };
  await call('Page.enable'); await call('Runtime.enable');
  await size(1000, 820);
  await call('Page.navigate', { url: pathToFileURL(resolve(root, 'index.html')).href });
  for (let i = 0; i < 100 && !await run(`typeof preview !== 'undefined'`); i++) await delay(100);
  await run('document.fonts.ready');
  await click('#play'); await key('ArrowUp', true, 38); await delay(3800);
  assert.ok(await run('race.v') > 4);
  await key('ArrowRight', true, 39); await delay(300); await key('ArrowRight', false, 39);
  assert.ok(await run('race.x') > 0);
  await key('Escape', true, 27); await key('Escape', false, 27);
  assert.equal(await run('mode'), 'paused');
  const pausedZ = await run('race.z'); await delay(120); assert.equal(await run('race.z'), pausedZ);
  await click('#play'); assert.equal(await run('mode'), 'running');
  await key('ArrowUp', false, 38);
  await run('window.requestAnimationFrame = () => 0'); await delay(100);
  const scenes = {
    intro: `if (!race) race = newRace(); setMode('intro'); preview.z = 360; preview.v = 47; preview.x = previewLaneCenter(360); preview.yaw = 0;`,
    road: `start(); race.countdown = 0; race.z = 180; race.v = 65; race.elapsed = 12; race.traffic = [];`,
    night: `start(); race.countdown = 0; for (let i=0;i<3;i++){race.z=i*SECTION_LENGTH+EXIT_CHOICE;race.x=0;chooseRoad();} race.z=5200;race.v=65;race.elapsed=40;race.traffic=[{z:5280,x:-28,v:22,lane:-1,branch:0,model:'sedan',paint:'teal'}];`,
    reward: `start(); race.countdown=0;race.z=180;race.v=65;race.elapsed=12;race.traffic=[];for(let i=0;i<3;i++)scoreOvertake(12);race.rewards.splice(0,2);`,
  };
  const metrics = {};
  for (const [name, setup] of Object.entries(scenes)) {
    await run(`${setup} clearControls(); render(); updateHud();`); await delay(180); await shot(name);
    metrics[name] = await run(`(() => {const times=[];for(let i=0;i<40;i++)render();for(let i=0;i<200;i++){const t=performance.now();render();updateHud();times.push(performance.now()-t);}times.sort((a,b)=>a-b);return {median:times[100],p95:times[190]};})()`);
  }
  const layout = [];
  for (const [w,h] of [[320,568],[390,844],[640,360]]) {
    await size(w,h,true);
    for (const name of ['intro','reward']) {
      await run(`${scenes[name]} placeHudPanels();render();updateHud();`); await delay(200);
      assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'),true);
      if(name==='intro') {
        for (const selector of ['#play','#challenge','#garage','.home-kicker','.home-mode','.home-controls']) {
          const box = await run(`(() => {const b=document.querySelector('${selector}').getBoundingClientRect(),s=gameScreen.getBoundingClientRect();return {inside:b.left>=s.left&&b.right<=s.right&&b.top>=s.top&&b.bottom<=s.bottom,height:b.height};})()`);
          assert.equal(box.inside,true,`${w}: ${selector}`);
          assert.ok(box.height >= (selector.startsWith('#') ? 44 : 1),`${w}: ${selector}`);
        }
        assert.equal(await run('overlay.scrollHeight <= overlay.clientHeight + 1'),true,`прокрутка меню ${w}`);
      }
      if(name==='reward') {
        const boxes = await run(`['hud-score','reward','score-series'].map(id=>({id,hidden:byId(id).hidden,opacity:getComputedStyle(byId(id)).opacity,box:byId(id).getBoundingClientRect().toJSON(),screen:gameScreen.getBoundingClientRect().toJSON()}))`);
        layout.push({ width:w, boxes });
        for (const { id, hidden, box, screen } of boxes) {
          assert.equal(hidden,false,id);
          assert.ok(box.width>0&&box.height>0,id);
          assert.ok(box.left>=screen.left-1&&box.right<=screen.right+1&&box.top>=screen.top-1&&box.bottom<=screen.bottom+1,JSON.stringify({w,id,box,screen}));
        }
        assert.equal(await run(`byId('reward-bonus').textContent`),'×1 → ×2 · СЕРИЯ 3');
        assert.equal(await run(`byId('reward-bonus').scrollWidth <= byId('reward-bonus').clientWidth`),true,`подпись награды ${w}`);
        assert.ok(await run(`byId('reward-bonus').getBoundingClientRect().height <= parseFloat(getComputedStyle(byId('reward-bonus')).lineHeight) + 1`),`перенос подписи награды ${w}`);
      }
      await shot(`${name}-${w}`);
    }
  }
  // Фиксированный манёвр: кузов и следы используют настоящее состояние новой физики.
  await size(1000,820);
  const handling = await run(`(() => {
    start();race.countdown=0;race.traffic=[];race.nextTrafficAt=Infinity;race.v=65;
    keys.add('gas');keys.add('right');for(let i=0;i<30;i++)update(STEP);
    const accelerating={lateral:race.lateral,roll:race.suspension.roll,pitch:race.suspension.pitch};
    keys.delete('right');keys.add('left');for(let i=0;i<24;i++)update(STEP);
    render();updateHud();return {accelerating,correcting:{lateral:race.lateral,slip:race.slip,roll:race.suspension.roll},marks:race.marks.length};
  })()`);
  assert.ok(handling.accelerating.lateral>40&&handling.correcting.lateral<20);
  assert.ok(handling.correcting.slip>.2&&handling.marks>0);
  await shot('countersteer');
  await run(`clearControls();for(let i=0;i<60;i++)update(STEP);render();updateHud();`);
  assert.ok(await run('race.weightTransfer.longitudinal')<-.5);
  await shot('lift-off');
  await size(640,360,true);
  await run(`setMode('paused');`);
  await click('#menu');await click('#garage');
  assert.equal(await run('garagePicker.open'),true);
  await key('Escape',true,27);await key('Escape',false,27);
  assert.equal(await run('garagePicker.open'),false);
  assert.equal(await run('document.activeElement===garageButton'),true);
  // Регрессия отложенного режима: существующие переходы и доставка, не развитие.
  await click('#challenge'); await click('#mode-list button');
  await run(`race.countdown=0;race.course[0].choice=1;race.z=CARGO_ZONE_START+20;race.traffic=[];race.x=0;race.v=0;clearControls();for(let i=0;i<900;i++)update(STEP);`);
  assert.equal(await run('race.cargo.phase'),'delivery');
  await click('#pause'); await click('#play');
  await run(`race.z=SECTION_LENGTH+CARGO_ZONE_START+20;race.course[1].choice=1;race.traffic=[];race.x=0;race.v=0;for(let i=0;i<900&&mode==='running';i++)update(STEP);render();updateHud();`);
  assert.equal(await run('mode'),'finished'); await click('#play'); assert.equal(await run('race.countdown'),1);
  // Проверяем запуск дрифта из меню и автоматическую тягу в настоящем браузере.
  await click('#pause'); await click('#menu'); await click('#challenge');
  await run(`document.querySelector('#mode-list button:nth-of-type(2)').scrollIntoView({block:'center'})`);
  await click('#mode-list button:nth-of-type(2)');
  assert.equal(await run('race.kind'), 'drift');
  await run(`race.countdown=0;race.v=35;keys.add('right');for(let i=0;i<65;i++)update(STEP);render();updateHud();`);
  assert.ok(await run('race.yaw') > .6);
  assert.ok(await run('Math.abs(race.lateral)') > 3, `lateral=${await run('race.lateral')}`);
  assert.ok(await run('race.slip') > .35);
  assert.equal(await run("document.querySelector('#touch-brake').hidden"), false);
  await shot('drift');
  await run(`keys.delete('right');keys.add('left');update(STEP)`);
  assert.ok(await run('race.lateral') > 0);
  await run('clearControls()');
  const touchResults = {};
  for(const cargo of [false,true]) {
    await size(390,844,true);
    await run(`start(${cargo?'EVENTS.cargo':''});race.countdown=0;race.traffic=[];race.nextTrafficAt=Infinity;render();updateHud();`);
    const point = async (name,id) => {
      const b=await run(`document.querySelector('[data-key="${name}"]').getBoundingClientRect().toJSON()`);
      return {x:b.x+b.width/2,y:b.y+b.height/2,id};
    };
    const gas=await point('gas',1),right=await point('right',2);
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gas,right]});
    assert.equal(await run(`pressed('gas')&&pressed('right')`),true);
    await run('for(let i=0;i<72;i++)update(STEP);render();updateHud();');
    const driven=await run('({speed:race.v,x:race.x})'); assert.ok(driven.speed>0&&driven.x>0);
    await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]}); assert.equal(await run('pointerKeys.size'),0);
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[gas]}); await click('#pause');
    assert.equal(await run('pointerKeys.size+keys.size'),0); await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await click('#play');
    touchResults[cargo?'cargo':'sport']=driven;
  }
  await click('#pause'); await click('#menu'); await click('#garage');
  await click('#paint-options button:nth-child(2)'); await click('#bodywork-options button:nth-child(2)'); await shot('garage');
  await click('#garage-picker form button'); await click('#play');
  await run(`race.countdown=0;race.traffic=[];scoreOvertake(40);race.z=800;race.hitsLeft=0;update(STEP);render();updateHud();`);
  assert.equal(await run('mode'),'lost'); await shot('result');
  const saved=await run('JSON.stringify(progress)'); await call('Page.reload'); await delay(500);
  assert.equal(await run('JSON.stringify(progress)'),saved); assert.equal(await run('profile.paint'),'midnight'); assert.equal(await run('profile.spoiler'),true);
  await run(`window.requestAnimationFrame=()=>0`); await delay(100);
  await run(scenes.intro+'render();'); await shot('returned');
  assert.deepEqual(errors,[]);
  const report = {metrics,touchResults,handling,layout,errors};
  fs.writeFileSync(join(output,'metrics.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({output,...report},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{connection?.close();browser.kill();});
