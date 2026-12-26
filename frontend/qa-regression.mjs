import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const appUrl = 'http://127.0.0.1:5173';
const apiUrl = 'http://127.0.0.1:8000';
const recoveryKey = 'code-archive.unsaved-snippets.v1:' + apiUrl;
const screenshotDir = process.env.QA_SCREENSHOT_DIR;
const app = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
  cwd: process.cwd(),
  env: { ...process.env, VITE_API_BASE_URL: apiUrl },
  stdio: 'ignore',
});

let snippets = [{
  id: 1,
  title: 'Retry helper',
  code: 'async function retrylogic() {\n  return "ready";\n}',
  language: 'javascript',
  description: 'Network resilience example',
  tags: 'network, retry',
}];
let nextId = 2;
let failReads = false;
let failWrites = false;
let browser;

async function waitForApp() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(appUrl);
      if (response.ok) return;
    } catch {
      await delay(250);
    }
  }
  throw new Error('Vite did not become ready in time');
}

async function main() {
  try {
    await waitForApp();
    browser = await chromium.launch({ headless: true, executablePath: process.env.QA_CHROMIUM_PATH });
    const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1440, height: 960 } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: appUrl });
    const page = await context.newPage();

    await page.route(`${apiUrl}/**`, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();

      if (failReads && method === 'GET' && url.pathname === '/snippets/') {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"offline"}' });
        return;
      }
      if (failWrites && (method === 'POST' || method === 'PUT')) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{"detail":"write unavailable"}' });
        return;
      }

      if (method === 'GET' && url.pathname === '/snippets/') {
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(snippets) });
      } else if (method === 'POST' && url.pathname === '/snippets/') {
        const body = await request.postDataJSON();
        const saved = { ...body, id: nextId++ };
        snippets = [saved, ...snippets];
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(saved) });
      } else if (method === 'PUT' && url.pathname.startsWith('/snippets/')) {
        const id = Number(url.pathname.split('/').at(-1));
        const body = await request.postDataJSON();
        snippets = snippets.map((snippet) => snippet.id === id ? { ...snippet, ...body } : snippet);
        const saved = snippets.find((snippet) => snippet.id === id);
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(saved) });
      } else if (method === 'DELETE') {
        const id = Number(url.pathname.split('/').at(-1));
        snippets = snippets.filter((snippet) => snippet.id !== id);
        await route.fulfill({ contentType: 'application/json', body: '{"ok":true}' });
      } else {
        await route.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"not found"}' });
      }
    });

    await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
    const title = page.getByLabel('Snippet Title');
    await title.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'midnight');
    assert.match(
      await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-primary').trim()),
      /^lch\(4%/,
    );
    assert.match(
      await page.locator('.sidebar').evaluate((element) => getComputedStyle(element).backdropFilter),
      /blur\(/,
    );
    assert.ok(
      Number.parseFloat(await page.locator('.sidebar').evaluate((element) => getComputedStyle(element).borderRadius)) >= 20,
    );
    const opticalFinish = await page.evaluate(() => ({
      ambientLayers: (getComputedStyle(document.body).backgroundImage.match(/radial-gradient/g) ?? []).length,
      workspaceRadius: Number.parseFloat(getComputedStyle(document.querySelector('.workspace-bar')).borderRadius),
      editorDepth: getComputedStyle(document.querySelector('.code-container')).boxShadow,
      createActionColor: getComputedStyle(document.querySelector('.new-btn')).backgroundImage,
    }));
    assert.ok(opticalFinish.ambientLayers >= 3, 'The canvas should retain its layered ambient lighting.');
    assert.ok(opticalFinish.workspaceRadius >= 16, 'Workspace controls should read as a distinct floating toolbar.');
    assert.notEqual(opticalFinish.editorDepth, 'none', 'The code stage should retain its recessed depth treatment.');
    assert.match(opticalFinish.createActionColor, /linear-gradient/, 'The primary create action should use the polished glass palette.');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: path.join(screenshotDir, 'codearch-black-glass.png'), fullPage: true });
    }

    // Theme choices update the LCH palette and survive later reloads.
    await page.getByRole('button', { name: 'More appearance options' }).click();
    await page.getByRole('button', { name: 'Aurora', exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'aurora');

    // The mini-map offers direct keyboard-accessible navigation into code.
    await page.getByRole('button', { name: 'Jump to line 2' }).click();
    assert.equal(await page.getByLabel('Code Editor').evaluate((element) => document.activeElement === element), true);

    // Snippet context fields are directly editable and persisted with the snippet.
    await page.locator('.snippet-context summary').click();
    await page.getByLabel('Snippet description').fill('A resilient retry pattern');
    await page.getByLabel('Snippet tags').fill('network, retry');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(snippets[0].description, 'A resilient retry pattern');
    assert.equal(snippets[0].tags, 'network, retry');

    // Editor text size is adjustable and saved as a local workspace preference.
    await page.getByRole('button', { name: 'Increase editor text size' }).click();
    assert.equal(await page.locator('.editor-scale-controls').innerText(), '110%');
    assert.equal(await page.evaluate(() => localStorage.getItem('code-archive.editor-scale.v1')), '1.1');

    // Copy works from a shortcut and gives accessible confirmation.
    await page.getByLabel('Code Editor').focus();
    await page.keyboard.press('Control+Shift+C');
    await page.getByRole('status').filter({ hasText: 'Copied to clipboard' }).waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /retrylogic/);

    // The slash shortcut focuses archive search from outside editable controls.
    await page.locator('.workspace-context').click();
    await page.keyboard.press('/');
    assert.equal(await page.getByLabel('Search snippets').evaluate((element) => document.activeElement === element), true);

    // Search finds source code and metadata, not only the visible title.
    await page.getByLabel('Search snippets').fill('retrylogic');
    assert.equal(await page.locator('.snippet-item').count(), 1);
    await page.getByLabel('Search snippets').fill('network');
    assert.equal(await page.locator('.snippet-item').count(), 1);
    await page.getByLabel('Search snippets').fill('');

    // The global shortcut opens a native modal and the command can select snippets.
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor();
    await page.getByLabel('Search commands and snippets').fill('retry helper');
    await page.getByRole('button', { name: /Retry helper/ }).last().click();
    assert.equal(await title.inputValue(), 'Retry helper');

    // The archive map is an interactive grouped view that opens a snippet.
    await page.getByRole('button', { name: 'Archive map' }).click();
    await page.getByRole('region', { name: 'Interactive snippet archive map' }).waitFor();
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: path.join(screenshotDir, 'codearch-map.png'), fullPage: true });
    }
    await page.getByRole('button', { name: /Open Retry helper/ }).click();
    assert.equal(await title.inputValue(), 'Retry helper');

    // A changed snippet is written after the autosave debounce.
    await title.fill('Retry helper autosaved');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(snippets[0].title, 'Retry helper autosaved');

    // Failed writes stay visible and can be retried without losing the local draft.
    failWrites = true;
    await title.fill('Retry helper awaiting recovery');
    await page.getByRole('alert').getByRole('button', { name: 'Retry save' }).waitFor({ timeout: 5000 });
    failWrites = false;
    await page.getByRole('button', { name: 'Retry save' }).click();
    await page.getByRole('alert').waitFor({ state: 'detached' });
    assert.equal(snippets[0].title, 'Retry helper awaiting recovery');

    // A recent edit remains locally recoverable when the page reloads immediately.
    await page.getByLabel('Code Editor').fill('function recoverMe() { return true; }');
    await page.waitForFunction(key => localStorage.getItem(key) !== null, recoveryKey);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByLabel('Code Editor').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'aurora');
    assert.equal(await page.locator('.editor-scale-controls').innerText(), '110%');
    assert.equal(await page.getByLabel('Code Editor').inputValue(), 'function recoverMe() { return true; }');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });

    // Focus mode persists across reload and is reversible from the workspace.
    await page.keyboard.press('Control+k');
    await page.getByRole('button', { name: 'Enter focus mode' }).click();
    assert.equal(await page.locator('.sidebar').count(), 0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator('.sidebar').count(), 0);
    await page.getByRole('button', { name: 'Exit focus' }).click();
    assert.equal(await page.locator('.sidebar').count(), 1);
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: path.join(screenshotDir, 'codearch-desktop.png'), fullPage: true });
    }

    // Duplicating preserves source, language, and searchable context while creating a new record.
    const savedTitleBeforeDuplicate = await title.inputValue();
    const codeBeforeDuplicate = await page.getByLabel('Code Editor').inputValue();
    const descriptionBeforeDuplicate = await page.getByLabel('Snippet description').inputValue();
    const tagsBeforeDuplicate = await page.getByLabel('Snippet tags').inputValue();
    await page.getByRole('button', { name: 'Duplicate snippet' }).click();
    await page.waitForFunction(() =>
      document.querySelector('[aria-label="Snippet Title"]')?.value?.endsWith('(copy)'),
    );
    assert.equal(await page.getByLabel('Code Editor').inputValue(), codeBeforeDuplicate);
    assert.equal(await page.getByLabel('Snippet description').inputValue(), descriptionBeforeDuplicate);
    assert.equal(await page.getByLabel('Snippet tags').inputValue(), tagsBeforeDuplicate);
    assert.equal(await page.getByLabel('Select Language').inputValue(), 'javascript');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    assert.ok(snippets.some((snippet) => snippet.title === `${savedTitleBeforeDuplicate} (copy)`));

    // The local quality inspector reports actionable findings and navigates to their source line.
    await page.getByLabel('Code Editor').fill(
      `// TODO: remove debug\nconsole.log("debug");\n${'x'.repeat(130)}\ndebugger;`,
    );
    await page.getByRole('button', { name: 'Inspect code quality' }).click();
    const healthPanel = page.getByRole('region', { name: 'Local code health inspection' });
    await healthPanel.waitFor();
    assert.match(await healthPanel.innerText(), /4 findings/);
    assert.match(await healthPanel.innerText(), /code stays local/);
    await healthPanel.getByRole('button', { name: /Jump to line 2: Console debug output/ }).click();
    assert.equal(await page.getByLabel('Code Editor').evaluate((element) => document.activeElement === element), true);
    await page.getByLabel('Select Language').selectOption('python');
    await page.getByLabel('Code Editor').fill('try:\n    perform_work()\nexcept:\n    pass');
    assert.match(await healthPanel.innerText(), /Bare except catches every exception/);
    assert.doesNotMatch(await healthPanel.innerText(), /Console debug output/);
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });

    // A mixed archive exercises shared ordering, keyboard selection and local preferences.
    snippets = [
      { id: 21, title: 'Retry with backoff', language: 'javascript', code: 'async function retry(fn) {\n  return await fn();\n}' },
      { id: 22, title: 'Rolling average', language: 'python', code: 'def average(data):\n    return sum(data) / len(data)', tags: 'forecast' },
      { id: 23, title: 'Grid layout', language: 'css', code: '.grid {\n  display: grid;\n  gap: 1rem;\n}' },
      { id: 24, title: 'Accessible form', language: 'html', code: '<form>\n  <label>Name <input></label>\n</form>' },
      { id: 25, title: 'Clean data', language: 'python', code: 'values = [x for x in data if x]' },
    ];
    const navKey = 'code-archive.navigation.v1:' + apiUrl;
    await page.evaluate((key) => localStorage.setItem(key, '{bad json'), navKey);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await title.waitFor();
    const search = page.getByLabel('Search snippets');
    const language = page.getByLabel('Filter by language');
    const pinned = page.getByRole('button', { name: /^Pinned / });
    const pin = page.getByRole('button', { name: 'Pin Rolling average', exact: true });
    const items = page.locator('.snippet-item');
    await pin.click();
    assert.equal(await title.inputValue(), 'Retry with backoff');
    assert.match(await items.first().innerText(), /Rolling average/);
    await page.getByRole('button', { name: 'Focus', exact: true }).click();
    await page.keyboard.press('/');
    await search.waitFor();
    await page.waitForFunction(() => document.activeElement?.classList.contains('search-bar'));
    await search.press('ArrowDown');
    assert.equal(await items.first().evaluate((el) => el === document.activeElement), true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.classList.contains('code-input'));
    assert.equal(await title.inputValue(), 'Rolling average');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await title.waitFor();
    assert.equal(await title.inputValue(), 'Rolling average');
    assert.equal(await pin.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), navKey),
      { last: 22, pins: [22] });

    await page.getByRole('button', { name: 'Archive map', exact: true }).click();
    const ring = page.locator('.atlas-ring [data-language]');
    assert.equal(await ring.count(), 4);
    if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'atlas.png'), fullPage: true });
    const python = page.locator('.atlas-legend button[data-language="python"]');
    await python.click();
    assert.equal(await language.inputValue(), 'python');
    assert.equal(await items.count(), 2);
    await pinned.click();
    await search.fill('forecast');
    assert.equal(await items.count(), 1);
    assert.equal(await page.locator('.map-node').count(), 1);
    assert.equal(await ring.first().getAttribute('stroke-dasharray'), '100 100');
    await language.selectOption('css');
    assert.equal(await items.count(), 0);
    assert.equal(await ring.count(), 0);
    assert.match(await page.locator('.workspace-context').innerText(), /0 of 5/);
    await search.press('Escape');
    assert.equal(await items.count(), 5);
    await search.fill('Clean data');
    await search.press('Enter');
    assert.equal(await title.inputValue(), 'Clean data');
    await page.getByRole('button', { name: 'Reset filters' }).click();
    await pinned.click();
    await pin.click();
    assert.equal(await items.count(), 0);
    assert.equal(await search.evaluate((el) => el === document.activeElement), true);
    await search.press('Escape');

    // Removed IDs cannot leave ghost pins, and a recovered draft wins over last opened.
    await page.evaluate(({ key, recoveryKey, draft }) => {
      localStorage.setItem(key, JSON.stringify({ last: 23, pins: [999, 'bad'] }));
      localStorage.setItem(recoveryKey,
        JSON.stringify([{ snippet: draft, savedAt: Date.now() }]));
    }, { key: navKey, recoveryKey, draft: { ...snippets[1], title: 'Recovered average' } });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await title.waitFor();
    assert.equal(await title.inputValue(), 'Recovered average');
    await page.getByText('Saved', { exact: true }).waitFor({ timeout: 5000 });
    assert.deepEqual(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), navKey),
      { last: 22, pins: [] });
    snippets = snippets.filter((item) => item.id !== 22);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await title.waitFor();
    assert.equal(await title.inputValue(), 'Retry with backoff');
    await page.getByRole('button', { name: 'Archive map', exact: true }).click();
    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await page.locator('.atlas-ring').isVisible());
      if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, 'atlas-' + width + '.png'), fullPage: true });
    }

    // Empty and failed archive states provide an explicit next action and retry path.
    snippets = [];
    await page.evaluate(key => localStorage.removeItem(key), recoveryKey);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Create your first snippet' }).waitFor();
    failReads = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('alert').waitFor();
    failReads = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: 'Create your first snippet' }).waitFor();
    await page.getByRole('button', { name: 'Create your first snippet' }).click();
    await page.getByLabel('Snippet Title').waitFor();
    await page.locator('.brand').click();
    await delay(900);
    assert.equal(snippets.length, 0);
    await page.evaluate(key => localStorage.removeItem(key), recoveryKey);

    // Core design tokens use LCH; the mobile canvas stays within the viewport.
    snippets = [{
      id: 3,
      title: 'Mobile snippet',
      code: 'const mobile = true;',
      language: 'javascript',
      description: '',
      tags: '',
    }];
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByLabel('Snippet Title').waitFor();
    const trimColor = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--trim-blue').trim(),
    );
    assert.match(trimColor, /^lch\(/);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      true,
    );
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const transition = await page.locator('.workspace-action').first().evaluate((element) =>
      getComputedStyle(element).transitionDuration,
    );
    assert.ok(Number.parseFloat(transition) <= 0.00001);
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'codearch-mobile.png'), fullPage: true });
    }

    console.log('Passed: pins, resume, filters, keyboard browsing, snippet cards, atlas chart, command navigation, full-text search, autosave/recovery, focus/theme persistence, black glass material, contextual metadata, copy shortcut, snippet duplication, local code health inspection, editor scaling/code map, recovery states, responsive layout, and reduced motion.');
    await context.close();
  } finally {
    if (browser) await browser.close();
    app.kill();
  }
}

await main();
