// Exercise the built UI and real FastAPI routes together, isolated from production databases.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const client = 'http://127.0.0.1:4194';
const api = 'http://127.0.0.1:8194';
const expectedApi = process.env.QA_API_URL ?? 'https://code-arch-api.vercel.app';
const localApi = spawn(process.env.PYTHON || 'python', ['-c', `
from sqlalchemy.pool import StaticPool
from sqlmodel import create_engine, SQLModel
from backend import main, database
import uvicorn
database.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
SQLModel.metadata.create_all(database.engine)
main.hosted = database.hosted = True
uvicorn.run(main.app, host="127.0.0.1", port=8194, log_level="warning")
`], { cwd: '..', env: { ...process.env, DATABASE_URL: '', VERCEL: '' }, stdio: 'inherit' });
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
  '--port', '4194', '--strictPort'], { stdio: 'inherit' });
let browser;
try {
  for (const endpoint of [api + '/health', client]) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await fetch(endpoint).then(response => response.ok).catch(() => false)) break;
      await delay(250);
    }
  }
  assert.equal(localApi.exitCode, null);
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  page.setDefaultTimeout(18000);
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', {name, exact:true});
  const label = name => page.getByLabel(name, {exact:true});
  const code = label('Code Editor');
  const selection = () => code.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
  const shot = async name => {
    if (process.env.QA_SCREENSHOT_DIR) await page.screenshot({ path: process.env.QA_SCREENSHOT_DIR + '/' + name + '.png' });
  };
  const demo = [
    'from datetime import datetime, timezone',
    'from typing import Iterable',
    '',
    'def bucket_events(rows: Iterable[dict]) -> dict:',
    '    """Group successful requests by hour."""',
    '    counts = {}',
    '    for row in rows:',
    '        if row["status"] >= 400:',
    '            continue',
    '        date = datetime.fromtimestamp(row["ts"], timezone.utc)',
    '        key = date.strftime("%H:00")',
    '        counts[key] = counts.get(key, 0) + 1',
    '    return counts',
  ].join('\n');
  const key = 'Bearer ' + 'd'.repeat(64);
  const headers = { authorization: key, 'content-type': 'application/json' };
  const add = async data => (await fetch(api + '/snippets/', { method: 'POST', headers, body: JSON.stringify(data) })).json();
  const long = Array.from({length: 1000}, (_, i) => (i === 740 ? '\t' + ' '.repeat(200) + 'do_work(42)' : 'item = ' + i)).join('\r\n');
  await add({ title: 'Long example', language: 'python', tags: 'api, numeric', code: long });
  const item = await add({ title: 'Hourly requests', language: 'python', tags: 'api, logs', code: demo });
  let requests = 0;
  const origins = new Set();
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === client) return route.continue();
    if (!url.pathname.startsWith('/snippets/')) return route.abort();
    origins.add(url.origin);
    requests++;
    const response = await route.fetch({ url: api + url.pathname + url.search, headers });
    await route.fulfill({ response });
  });
  await page.goto(client);
  await code.waitFor();
  assert.equal(await code.inputValue(), demo);
  await button('Version history').click();
  await button('Start history').click();
  await page.getByText('1 of 12 saves').waitFor();
  await button('Close history').click();
  const edited = demo.replace('400', '500').replace('    return counts', '    return dict(sorted(counts.items()))');
  await code.fill(edited);
  await code.press('Control+s');
  await page.locator('.save-status.saved').waitFor();
  await page.reload();
  await code.waitFor();
  assert.equal(await code.inputValue(), edited);
  await button('Version history').click();
  await page.locator('.line-compare').waitFor();
  assert.equal(await page.locator('.line-compare .add').count(), 2);
  assert.equal(await page.locator('.line-compare .remove').count(), 2);
  // The compare view needs room for real lines of code after the narrow loading state.
  assert.ok((await page.locator('.version-body').boundingBox()).width >= 600);
  await shot('compare');
  await page.setViewportSize({width:320, height:780});
  assert.ok(await page.locator('.version-dialog').evaluate(el => el.scrollWidth <= el.clientWidth));
  await shot('compare-mobile');
  await button('Preview').click();
  assert.equal(await page.locator('.version-body pre').textContent(), demo);
  await button('Restore').click();
  await button('Confirm restore').click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  assert.equal(await code.inputValue(), demo);
  await button('Version history').click();
  await page.getByText('3 of 12 saves').waitFor();
  await button('Open as copy').click();
  await page.locator('.save-status.saved').waitFor();
  assert.equal(await code.inputValue(), edited);
  assert.equal(await label('Snippet Title').inputValue(), 'Hourly requests (copy)');
  await page.setViewportSize({width:1400, height:900});
  await button('Jump to line 7').hover();
  await page.locator('.map-preview').waitFor();
  await shot('live-map');
  await button('Jump to line 7').click();
  await page.getByText('Ln 7 · Col 1').waitFor();
  const before = requests;
  const search = label('Search commands and snippets');
  await page.keyboard.press('Control+k');
  await search.fill('lang:python tag:api return');
  await shot('line-results');
  assert.equal(requests, before);
  await search.press('Enter');
  assert.equal(await selection(), 'return');
  await page.keyboard.press('Control+k');
  await search.fill('item = ');
  await button('Show more results').click();
  assert.ok(await page.locator('.hit-label').count() > 12);
  await search.fill('lang:python tag:numeric do_work(42)');
  await search.press('Enter');
  assert.equal(await selection(), 'do_work(42)');
  assert.ok(await code.evaluate(el => el.scrollLeft > 0 && el.scrollTop > 0));
  await page.locator('.line-gutter span[data-current="true"]').filter({hasText:'741'}).waitFor();
  assert.ok(await page.locator('.line-gutter span').count() < 80);
  await page.keyboard.press('Control+k');
  await search.fill(':1001');
  await page.getByText('Enter a line from 1 to 1000.').waitFor();
  await search.fill(':902');
  await search.press('Enter');
  assert.equal(await selection(), 'item = 901');
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Open code map').click();
  await label('Line number').fill('313');
  await shot('scrub-mobile');
  await button('Go to line').click();
  await page.getByText('Ln 313 · Col 1').waitFor();
  await page.keyboard.press('Control+k');
  await search.fill('Hourly requests');
  await search.press('Enter');
  await button('Version history').click();
  await page.locator('.line-compare').waitFor();
  // A concurrent edit must block in-place restore until the user sees the new head.
  const update = await fetch(api + '/snippets/' + item.id, {method:'PUT', headers, body:JSON.stringify({title:'Changed elsewhere'})});
  assert.ok(update.ok);
  await button('Restore').click();
  await button('Confirm restore').click();
  await button('Refresh history').click();
  await button('Load latest save').click();
  assert.equal(await label('Snippet Title').inputValue(), 'Changed elsewhere');
  await button('Version history').click();
  await button('Stop & clear').click();
  await button('Confirm clear').click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  assert.equal(await code.inputValue(), demo);
  await button('Version history').click();
  await button('Start history').waitFor();
  await button('Close history').click();
  assert.deepEqual([...origins], [expectedApi], 'The built UI must target the intended archive service');
  // Reusing an ID from the previous API must never overwrite the current cloud record.
  const oldDraft = { ...item, title: 'Earlier draft', code: 'print(42)' };
  await page.evaluate(snippet => localStorage.setItem('code-archive.unsaved-snippets.v1',
    JSON.stringify([{ snippet, savedAt: Date.now() }])), oldDraft);
  await page.reload();
  await code.waitFor();
  assert.equal(await label('Snippet Title').inputValue(), 'Changed elsewhere');
  await button('Archive backup').click();
  await button('Review earlier drafts').click();
  await page.getByText('Earlier draft · python').waitFor();
  await button('Add 1 to archive').click();
  await page.getByText(/1 restored/).waitFor();
  await button('Review earlier drafts').click();
  await page.getByText(/1 duplicate skipped/).waitFor();
  const saved = await (await fetch(api + '/snippets/', {headers})).json();
  assert.equal(saved.find(row => row.id === item.id).title, 'Changed elsewhere');
  assert.equal(saved.filter(row => row.title === 'Earlier draft' && row.id !== item.id).length, 1);
  assert.deepEqual(errors, []);
  console.log('Passed history, concurrency, exact line search, code map, deployed API origin and isolated draft recovery.');
} finally {
  await browser?.close();
  localApi.kill();
  vite.kill();
}
