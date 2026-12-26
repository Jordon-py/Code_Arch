// Test the production bundle against an isolated API fixture and real Chromium rendering.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const url = 'http://127.0.0.1:4189';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
  '--port', '4189', '--strictPort'], { stdio: 'inherit' });
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(url).then(r => r.ok).catch(() => false)) break;
    await delay(200);
  }
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  for (const flat of [false, true]) {
    const page = await browser.newPage({ viewport: { width: flat ? 390 : 1320, height: 880 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    if (flat) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        return type.startsWith('webgl') ? null : original.call(this, type, ...args);
      };
    });
    const code = ['window.__unexpectedExecution = true;', 'function group(rows) {',
      ...Array.from({length: 39}, (_, i) => ' '.repeat((i % 6) * 2) + 'const n' + i + ' = ' + '1'.repeat(i % 21 + 1) + ';'), '}'].join('\n');
    await page.route('**/snippets/**', async route => {
      const request = route.request();
      assert.match(request.headers().authorization ?? '', /^Bearer [0-9a-f]{64}$/);
      await route.fulfill({ json: [{id: 14, language: 'javascript', title: 'Group event streams', code}] });
    });
    await page.goto(url);
    await page.getByRole('button', {name:'3D view'}).click({timeout:40000});
    const orbit = page.getByRole('region', {name:'3D code explorer'});
    await orbit.waitFor();
    if (flat) {
      await orbit.getByText(/WebGL unavailable/).waitFor({timeout:10000});
    } else {
      await orbit.locator('canvas').waitFor();
      await page.waitForFunction(() => document.querySelector('.orbit canvas')?.width > 100);
      await orbit.getByRole('button', {name:'Play rotation'}).click();
      await orbit.getByRole('button', {name:'Pause rotation'}).click();
      await orbit.getByRole('button', {name:'Reset camera'}).click();
    }
    await orbit.getByRole('slider').press('ArrowRight');
    await orbit.getByText('Line 2', {exact:true}).waitFor();
    await delay(1000);
    if (!flat) {
      assert.equal(await orbit.locator('canvas').isVisible(), true);
      assert.equal(await orbit.locator('canvas').evaluate(el => !!el.getContext('webgl2') && !el.getContext('webgl2').isContextLost()), true);
    }
    assert.equal(await page.evaluate(() => window.__unexpectedExecution), undefined);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.QA_SCREENSHOT_DIR) await page.screenshot({path: process.env.QA_SCREENSHOT_DIR + '/orbit-' + flat + '.png', fullPage:true});
    await orbit.getByRole('button', {name:'Open line'}).click();
    await page.waitForFunction(() => document.activeElement?.classList.contains('code-input'));
    assert.equal(await page.getByLabel('Code Editor').evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), 'function group(rows) {');
    assert.deepEqual(errors, []);
    console.log(flat ? 'Fallback verified' : 'WebGL verified');
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
