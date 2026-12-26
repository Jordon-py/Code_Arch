// Exercise the built workspace with isolated in-memory cloud data and deterministic slow writes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const url = 'http://127.0.0.1:4192';
const recoveryKey = 'code-archive.unsaved-snippets.v1:' + (process.env.QA_API_URL ?? 'https://code-arch-api.vercel.app');
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
  '--port', '4192', '--strictPort'], { stdio: 'inherit' });
const screenshots = process.env.QA_SCREENSHOT_DIR;
let browser;
try {
  for (let i = 0; i < 80; i++) {
    if (await fetch(url).then(r => r.ok).catch(() => false)) break;
    await delay(200);
  }
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const label = name => page.getByLabel(name, { exact: true });
  const editor = label('Code Editor');
  const shots = async name => {
    if (!screenshots) return;
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: screenshots + '/' + name + '.png', fullPage: true });
  };
  const sizes = async (name, inspectEditor = false) => {
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll('html, .main-content, .sidebar, .workspace-bar, .editor-header, .find-bar > div')]
          .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          .map(el => [el.className, el.clientWidth, el.scrollWidth]));
      if (inspectEditor) assert.ok((await editor.boundingBox()).y < 400, 'Code should appear above the fold');
      if ([1440, 390, 320].includes(width)) await shots(name + width);
      assert.deepEqual(overflow, [], name + ' at ' + width + 'px ' + JSON.stringify(overflow));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  const rows = [];
  let posts = 0, puts = 0, inflight = 0, peak = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let failNext = false;
  await page.route('**/snippets/**', async route => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill({ json: rows });
    const data = req.postDataJSON();
    inflight++;
    peak = Math.max(inflight, peak);
    try {
      if (req.method() === 'POST') {
        posts++;
        if (posts === 1) await gate;
        assert.equal(data.id, undefined);
        rows.push({ ...data, id: posts, owner_digest: 'server-only' });
        return route.fulfill({ json: rows.at(-1) });
      }
      assert.equal(req.method(), 'PUT');
      puts++;
      await delay(125);
      if (failNext) {
        failNext = false;
        return route.fulfill({ status: 503, json: {} });
      }
      const item = rows.find(r => r.id === data.id);
      return route.fulfill({ json: Object.assign(item, data) });
    } finally {
      inflight--;
    }
  });
  await page.goto(url);
  await button('Create your first snippet').waitFor();
  await sizes('welcome');
  await button('Create your first snippet').click();
  await label('Snippet Title').fill('Parse a request');
  await editor.fill('early draft');
  await editor.press('Control+s');
  const original = 'fetch(x)\nFetch(x)\nfetch(x)';
  await editor.fill(original);
  await editor.press('Control+s');
  await editor.press('Control+s');
  await page.waitForTimeout(900);
  assert.equal(posts, 1);
  release();
  await page.locator('.save-status.saved').waitFor();
  assert.equal(await editor.evaluate(el => document.activeElement === el && el.selectionStart === el.value.length), true);
  assert.equal(posts, 1);
  assert.equal(puts, 1);
  assert.equal(peak, 1);
  assert.equal(rows[0].code, original);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), recoveryKey), null);
  await sizes('studio', true);
  await editor.press('Control+f');
  const find = label('Find in code');
  await find.fill('fetch(x)');
  const counter = page.locator('.find-bar output');
  assert.equal(await counter.innerText(), '1/3');
  await find.press('Shift+Enter');
  assert.equal(await counter.innerText(), '3/3');
  await find.press('Enter');
  await button('Match case').click();
  assert.equal(await counter.innerText(), '1/2');
  await label('Replace with').fill('$&');
  await button('Replace all').click();
  assert.equal(await editor.inputValue(), '$&\nFetch(x)\n$&');
  await button('Undo replacement').click();
  assert.equal(await editor.inputValue(), original);
  await label('Replace with').fill('resolve(x)');
  await button('Replace').click();
  assert.equal(await editor.inputValue(), 'resolve(x)\nFetch(x)\nfetch(x)');
  await sizes('find');
  await page.keyboard.press('Escape');
  assert.equal(await editor.evaluate(el => document.activeElement === el), true);
  await editor.fill(' '.repeat(300) + 'needle');
  await editor.press('Control+f');
  await find.fill('needle');
  await page.waitForFunction(() => {
    const input = document.querySelector('.code-input');
    return input.scrollLeft > 0 && Math.abs(input.scrollLeft - document.querySelector('.code-display').scrollLeft) <= 1;
  });
  await find.press('Escape');
  await editor.fill(original);
  await editor.press('Control+s');
  await page.locator('.save-status.saved').waitFor();

  page.once('dialog', dialog => dialog.dismiss());
  await button('Delete Snippet').click();
  assert.equal(rows.length, 1);
  await button('Pin Parse a request').click();
  await button('Archive backup').click();
  const downloaded = page.waitForEvent('download');
  await button('Download all (1)').click();
  const json = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'));
  const exported = json.snippets[0];
  assert.deepEqual(Object.keys(exported).sort(), ['code', 'description', 'language', 'pinned', 'tags', 'title']);
  assert.equal(exported.pinned, true);
  assert.equal(exported.code, original);
  const choose = data => label('Choose a backup').setInputFiles({
    name: 'archive.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await choose({ ...json, snippets: [exported, { code: 42 }] });
  await page.getByRole('alert').waitFor();
  const changed = { ...exported, title: 'Build a request', id: 101, code: 'different', owner_digest: 'ignore' };
  await choose({ ...json, snippets: [exported, changed, changed, { ...exported, code: 'same name' }] });
  await button('Add 2 to archive').waitFor();
  assert.equal(posts, 1);
  await shots('backup');
  await button('Add 2 to archive').click();
  await page.getByText(/2 restored/).waitFor();
  assert.equal(posts, 3);
  assert.equal(rows[0].code, original);
  assert.equal(rows[1].owner_digest, 'server-only');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Library').click();
  await shots('library');
  assert.equal(await button('Pin Build a request').getAttribute('aria-pressed'), 'true');
  await page.locator('.snippet-item', { hasText: 'Build a request' }).click();
  assert.equal(await button('Library').getAttribute('aria-expanded'), 'false');
  assert.equal(await editor.inputValue(), 'different');
  await page.keyboard.press('/');
  assert.equal(await label('Search snippets').evaluate(el => document.activeElement === el), true);
  await page.keyboard.press('Escape');
  assert.equal(await button('Library').getAttribute('aria-expanded'), 'false');
  failNext = true;
  await editor.fill('retry the right row');
  await editor.press('Control+s');
  await button('Retry save').waitFor();
  await button('New Snippet').click();
  await button('Retry save').click();
  await page.getByRole('alert').waitFor({ state: 'detached' });
  assert.equal(await editor.inputValue(), '');
  assert.equal(rows[1].code, 'retry the right row');
  // Restore into a fresh archive, then import the very same file again.
  rows.length = 0;
  await page.evaluate(key => localStorage.removeItem(key), recoveryKey);
  await page.reload();
  await button('Restore backup').click();
  await choose(json);
  await button('Add 1 to archive').click();
  await page.getByText(/1 restored/).waitFor();
  await button('Close backup').click();
  assert.equal(await editor.inputValue(), original);
  await button('Archive backup').click();
  await choose(json);
  await page.getByText(/0 new · 1 duplicate skipped/).waitFor();
  assert.equal(posts, 4);
  assert.deepEqual(errors, []);
  console.log('Passed workspace layout, delayed saves, retry isolation, find/replace, backups, deduplication, pins and mobile library.');
} finally {
  await browser?.close();
  server.kill();
}
