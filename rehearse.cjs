// Run with Node 24 from either edition. Only the two reserved dashboards are exercised.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const tracks = [
  ['independent', 4201, 55441, '90013a35ebef578aba0a948371f939fb'],
  ['metabase', 4202, 55442, 'dc518fd227d155b8b132c75066f23473'],
].map(([name, port, pg, id]) => ({
  name, port, pg, id, base: 'http://127.0.0.1:' + port,
  cwd: path.resolve(__dirname, '..', 'universal-dashboard-' + name),
}));
const run = String(Date.now());

async function until(label, check, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await sleep(120);
  }
  throw Error('Timeout waiting for ' + label);
}

async function preflight() {
  for (const t of tracks) {
    assert(fs.existsSync(path.join(t.cwd, 'dist/dashboard-studio/browser/index.html')), 'Build both editions first');
    for (const port of [t.port, t.pg]) {
      const probe = net.createServer();
      probe.listen(port, '127.0.0.1');
      await once(probe, 'listening');
      await new Promise(resolve => probe.close(resolve));
    }
  }
}

async function start(t) {
  t.folder = path.join(t.cwd, 'platform-backend/data/rehearsal-' + run);
  fs.mkdirSync(t.folder, { recursive: true });
  fs.rmSync(path.join(t.folder, 'stop'), { force: true });
  const start = performance.now();
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', '.\\demo.ps1', '-Reset'], {
    cwd: t.cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, DEMO_REHEARSAL_ID: run },
  });
  t.closed = once(child, 'close');
  const record = await until(t.name + ' published endpoint', async () => {
    if (child.exitCode !== null) throw Error(t.name + ' exited before startup');
    const response = await fetch(t.base + '/api/published/' + t.id, { signal: AbortSignal.timeout(2000) }).catch(() => null);
    return response?.ok && response.json();
  }, 60000);
  console.log(t.name, 'ready in', ((performance.now() - start) / 1000).toFixed(2), 'seconds');
  assert.equal(record.config.schemaVersion, 1);
  assert.equal(record.config.widgets.length, 5);
  assert.equal(record.config.filters.length, 2);
  assert(record.is_published);
  const state = { config: record.config, name: record.name, description: record.description };
  if (t.initial) assert.deepEqual(state, t.initial);
  t.initial = state;
}

async function stop(t) {
  if (!t.closed) return;
  fs.writeFileSync(path.join(t.folder, 'stop'), '');
  const [code] = await t.closed;
  t.closed = null;
  assert.equal(code, 0);
}

async function walkthrough(t, recovery) {
  const profile = fs.mkdtempSync(path.join(t.folder, 'chrome-'));
  const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run',
      '--disable-background-networking', t.base + '/view/' + t.id], { stdio: 'ignore', windowsHide: true });
  let ws;
  try {
    const file = path.join(profile, 'DevToolsActivePort');
    await until('Chrome', () => fs.existsSync(file) && fs.statSync(file).size);
    const debug = 'http://127.0.0.1:' + parseInt(fs.readFileSync(file, 'utf8'));
    const page = await until('viewer tab', async () =>
      (await (await fetch(debug + '/json')).json()).find(item => item.type === 'page'));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await once(ws, 'open');
    let serial = 0;
    const pending = new Map();
    ws.onmessage = event => {
      const msg = JSON.parse(event.data);
      pending.get(msg.id)?.(msg);
      pending.delete(msg.id);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial;
      const timer = setTimeout(() => reject(Error(method)), 10000);
      pending.set(id, msg => {
        clearTimeout(timer);
        if (msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const ev = async expression => {
      const result = await send('Runtime.evaluate', {
        expression: '(()=>{const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];return (' + expression + ')})()',
        returnByValue: true,
      });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception.description);
      return result.result.value;
    };
    const wait = async expr => {
      try { await until(t.name + ' ' + expr, () => ev(expr)); }
      catch(error) { console.log(t.name,expr,await ev('document.body.innerText.slice(0,1000)')); throw error; }
    };
    const click = async selector => {
      const el = 'q(' + JSON.stringify(selector) + ')';
      await wait(el + ' && !' + el + '.disabled && !!' + el + '.getClientRects().length');
      await ev(el + '.click()');
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1720, height: 3200, deviceScaleFactor: 1, mobile: false });
    const government = () => require('./government-rehearsal.cjs')({t,send,ev,click,wait,profile});
    if (process.argv.includes('--publish-templates')) return await government();
    const figures = async (total, count, region, amount) => {
      const expected = JSON.stringify([String(total), String(count)]);
      await wait("JSON.stringify(all('.statistic-card').map(e=>e.innerText.trim().split(/\\s+/).pop()))===" + JSON.stringify(expected));
      await wait("q('.bar-chart')?.innerText.includes('" + (region ? region + "\\n" : "") + (region ? total : 15940) + "')");
      await wait("q('uds-data-table tbody')?.innerText.includes('" + (region || 'East') + "\\t" + amount + "')");
      await wait("all('uds-data-table tbody tr').length===" + (region ? 1 : 4));
      if (t.name === 'metabase') {
        await wait("q('.horizontal-bar-chart')?.innerText.includes('Local Mock Snapshot (Offline Demo Mode)')");
        await wait("q('.horizontal-bar-chart')?.innerText.includes('" + (region || 'East') + "\\n" + amount + "')");
      }
      assert.equal(await ev("all('.dashboard-renderer__error').length"), 0);
      console.log(t.name, region || 'All', total, count, 'feed', amount);
    };
    await figures(63080, 80, '', 4570);
    if (recovery) return;
    await wait("all('.dashboard-filters option').some(o=>o.value==='East')");
    await ev("(()=>{const el=q('.dashboard-filters select');el.value='East';el.dispatchEvent(new Event('change'))})()");
    await figures(15940, 20, 'East', 4570);
    await click('#reset-filters');
    await figures(63080, 80, '', 4570);
    await sleep(1200);
    const [x,y] = await ev("(()=>{const el=q('.bar-chart canvas');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return [r.left+r.width*.43,r.top+r.height*.5]})()");
    for (const type of ['mouseMoved','mousePressed','mouseReleased']) {
      await send('Input.dispatchMouseEvent', {type,x,y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
    }
    await wait("q('.dashboard-filters select')?.value==='North'");
    await click('studio-details dialog[open] button');
    await figures(15260, 20, 'North', 4230);
    await ev("all('.dashboard-filters input').forEach((e,i)=>{e.value=i?'2026-10-31':'2026-10-01';e.dispatchEvent(new Event('change'))})");
    await figures(2840, 8, 'North', 2840);
    await click('#reset-filters');
    await figures(63080, 80, '', 4570);
    await click('header a');
    await sleep(800);
    await wait("q('#publish')?.innerText==='Unpublish'");
    // Use actual mouse events so an invisible overlay or a fixed chart canvas fails this rehearsal.
    await click('.edit-toggle');
    await wait("all('.frame').length===5 && all('.source-pill').every(el=>/PostgreSQL|REST API/.test(el.innerText))");
    await sleep(500);
    const widget = id => "[data-widget-id=" + id + "]";
    const layout = id => "JSON.parse(q('.json-preview').value).widgets.find(w=>w.id==='" + id + "').layout";
    const history = async label => {
      await ev("all('button').find(b=>b.innerText==='" + label + "').click()");
      await sleep(250);
    };
    const drag = async (id, action, dx, dy) => {
      const selector = '[data-tile=' + id + '] .' + action;
      const [x,y] = await ev("(()=>{const el=q('" + selector + "');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
      const mouse = (type,x,y,buttons=1) => send('Input.dispatchMouseEvent', {type,x,y,button:'left',buttons,clickCount:1});
      await mouse('mouseMoved',x,y,0);
      await mouse('mousePressed',x,y);
      for (let j=1; j<=8; j++) await mouse('mouseMoved',x+dx*j/8,y+dy*j/8);
      console.log(t.name,action,x,y,dx,dy,await ev("q('.edit-info')?.innerText"));
      await mouse('mouseReleased',x+dx,y+dy,0);
      await sleep(350);
    };
    const pitch = await ev("all('.move')[1].getBoundingClientRect().left - q('.move').getBoundingClientRect().left");
    await drag('revenue','move',pitch,0);
    console.log(t.name,await ev(layout('revenue')),await ev(layout('transactions')));
    await wait(layout('revenue') + '.column===7 && ' + layout('transactions') + '.column===1');
    await history('Undo');
    await wait(layout('revenue') + '.column===1');
    const card = "q('" + widget('revenue') + " .statistic-card').offsetHeight";
    const chart = "q('" + widget('sales') + " canvas')";
    const height = await ev(card);
    const [cw,ch] = await ev("[" + chart + ".offsetWidth," + chart + ".offsetHeight]");
    await drag('revenue','height',0,80);
    await wait(card + '===' + (height + 80));
    await wait(layout('sales') + '.row===4');
    await history('Undo');
    await drag('sales','both',-pitch/6,80);
    await wait(chart + '.offsetWidth<' + cw + ' && ' + chart + '.offsetHeight>' + ch);
    await wait(layout('regional') + '.row===9');
    await history('Undo');
    await history('Redo');
    await wait(layout('sales') + '.rowSpan===6');
    await click('.edit-toggle');
    await wait(chart + '.offsetHeight>' + ch);
    console.log(t.name, 'swap, card resize, chart resize, reflow, undo and redo passed');
    const title = "JSON.parse(q('.json-preview').value).title";
    await click('.studio-toolbar-actions .panel-switch:last-child');
    const edit = () => ev("(()=>{const e=q('.field-input');e.value='Rehearsal draft';e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('blur'))})()");
    await edit();
    await wait(title + "==='Rehearsal draft'");
    await ev("all('button').find(b=>b.innerText==='Undo').click()");
    await wait(title + '===' + JSON.stringify(t.initial.config.title));
    await edit();
    await wait(title + "==='Rehearsal draft'");
    await click('#dashboards');
    await click('#save-dashboard');
    await wait("!q('studio-library dialog').open");
    const saved = await (await fetch(t.base + '/api/published/' + t.id)).json();
    assert.equal(saved.config.title, 'Rehearsal draft');
    assert.equal(saved.config.widgets.find(w => w.id === 'sales').layout.rowSpan, 6);
    await click('#dashboards');
    await click('.duplicate');
    await wait("q('.studio-title')?.innerText.includes('(Copy)') && q('#publish')?.innerText==='Publish'");
    const list = (await (await fetch(t.base + '/api/dashboards')).json()).dashboards;
    assert(list.some(r => r.id !== t.id && !r.is_published && r.name === saved.name + ' (Copy)'));
    await send('Page.navigate', {url: t.base + '/view/' + t.id});
    await sleep(900);
    await wait("q('published-viewer .bar-chart canvas') && q('published-viewer .bar-chart').offsetHeight===447");
    await wait("q('[data-widget-id=sales]').offsetWidth < q('[data-widget-id=revenue]').offsetWidth");
    console.log(t.name, 'edit, undo, save, unpublished duplicate and published dimensions passed');
    await government();
  } finally {
    if (ws?.readyState === 1) ws.send(JSON.stringify({id:99999,method:'Browser.close'}));
    else chrome.kill();
  }
}

async function together(task) {
  const results = await Promise.allSettled(tracks.map(task));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
}

(async () => {
  if (process.argv.includes('--publish-templates')) {
    for (const t of tracks) t.folder = path.join(t.cwd,'platform-backend/data');
    return together(t => walkthrough(t,false));
  }
  for (const recovery of [false, true]) {
    console.log(recovery ? 'Reset recovery' : 'Cold start');
    await preflight();
    try {
      await together(start);
      await together(t => walkthrough(t, recovery));
    } finally {
      await together(stop);
    }
  }
  await preflight();
  console.log('Both editions restored. All four ports released.');
})().catch(error => { console.error(error); process.exitCode = 1; });
