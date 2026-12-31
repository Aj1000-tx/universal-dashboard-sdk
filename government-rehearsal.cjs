const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

module.exports = async function government({ t, send, ev, click, wait, profile }) {
  const go = async (url) => {
    await send('Page.navigate', { url });
    await sleep(800);
  };
  const drawer = 'studio-details dialog[open]';
  const close = () => click(drawer + ' button');
  const rows = "all('studio-details dialog[open] tbody tr').length";
  const live = (n) =>
    wait(
      "all('.source-pill').length===" +
        n +
        " && all('.source-pill').every(e=>/PostgreSQL|REST API/.test(e.textContent)) && q('uds-data-table tbody tr') && !q('.dashboard-renderer__error')",
    );
  const north = async () => {
    await ev(
      "(()=>{const el=q('.dashboard-filters select');el.value='North';el.dispatchEvent(new Event('change'))})()",
    );
    await wait(
      "q('[data-widget-id=total] .statistic-card')?.innerText.includes('24') && all('uds-data-table tbody tr').every(r=>r.innerText.includes('North')) && q('uds-data-table tbody tr')",
    );
  };
  const hit = async (id) => {
    await sleep(1300);
    // Select a painted pixel within the first navy segment, avoiding labels and gridlines.
    const pt = await ev(
      "(()=>{const c=q('[data-widget-id=" +
        id +
        "] canvas');c.scrollIntoView({block:'center'});const b=c.getBoundingClientRect(),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let y=Math.floor(c.height*.4);y<c.height-12;y+=3)for(let x=12;x<c.width-12;x+=3){if([0,-6,6,-6*c.width,6*c.width].every(o=>{let i=(y*c.width+x+o)*4;return d[i]===30&&d[i+1]===58&&d[i+2]===138}))return [b.left+x*b.width/c.width,b.top+y*b.height/c.height]}})()",
    );
    assert(pt, 'missing segment ' + id);
    const [x, y] = pt;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 1,
      });
    console.log(t.name, 'drill', id, x, y);
    await wait(rows + '>0');
    await wait(
      "all('studio-details dialog[open] tbody tr').every(r=>r.innerText.includes(q('studio-details h2').innerText.split(' / ').pop()))",
    );
  };
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
  for (const index of [3, 0, 1, 2]) {
    await go(t.base + '/');
    await click('.template-btn');
    await click('.gallery>div button:nth-child(' + (index + 1) + ')');
    await wait("!q('.gallery').open");
    if (index === 3) {
      await wait("q('.studio-title').innerText==='Blank Clean Grid' && !q('.source-pill')");
      continue;
    }
    const n = index === 0 ? 7 : 5;
    await live(n);
    assert(await ev("all('.source-pill').some(e=>e.innerText.includes('REST API'))"));
    await wait("all('.dashboard-filters option').some(o=>o.value==='Central')");
    for (const key of [
      ['total', 'completed', 'pending', 'rate'],
      ['sanctioned', 'utilized'],
      ['rate', 'pending'],
    ][index]) {
      await click('[data-widget-id=' + key + '] uds-statistic-card');
      await wait(rows + '===80');
      await close();
    }
    if (index === 0) {
      await hit('district');
      await wait(
        "q('.dashboard-filters select').value==='Central' && all('.statistic-card__value').map(v=>v.innerText).join(',')==='8,6,2,75' && all('uds-data-table tbody tr').length===4 && all('uds-data-table tbody tr').every(r=>r.innerText.includes('Central'))",
      );
      await live(n);
      await wait(rows + '===8');
      await close();
      await north();
      await live(n);
      await wait(
        "q('.bar-chart')?.innerText.includes('North') && !q('.bar-chart').innerText.includes('Central')",
      );
      await hit('district');
      await wait(rows + '===24');
      await click(drawer + ' button:nth-of-type(2)');
      const file = path.join(profile, 'records.csv');
      for (let i = 0; i < 50 && !fs.existsSync(file); i++) await sleep(100);
      const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      assert.equal(lines.length, 25);
      assert(lines.slice(1).every((line) => line.includes('North')));
      await close();
    }
    if (index === 1) {
      for (const id of ['department', 'allocation']) {
        await hit(id);
        await close();
      }
    }
    await click('#dashboards');
    await click('#save-dashboard');
    await wait("q('#publish') && !q('studio-library dialog').open");
    await click('#publish');
    await wait("q('#viewer-link')");
    const url = await ev("q('#viewer-link').href");
    await go(url);
    await live(n);
    assert(
      await ev("!!q('published-viewer') && !q('.studio-toolbar,.grip,.json-preview,.studio-inspector')"),
    );
    if (index === 0) {
      await north();
      await click('[data-widget-id=total] uds-statistic-card');
      await wait(rows + '===24');
      await close();
    }
    console.log(t.name, 'verified', index, url);
  }
};
