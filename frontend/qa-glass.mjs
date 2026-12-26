// Test the production CSS and theme lifecycle without sending archive requests over the network.
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { chromium } from 'playwright';

const server = await preview({ preview: { host: '127.0.0.1', port: 4196, strictPort: true } });
const url = server.resolvedUrls.local[0];
const key = 'code-archive.theme.v1';
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH });
  const context = await browser.newContext({ colorScheme: 'light', reducedMotion: 'reduce' });
  context.setDefaultTimeout(6000);
  const rows = [], errors = [], writes = [];
  context.on('page', tab => tab.on('pageerror', error => errors.push(error.message)));
  await context.route('**/snippets/**', route => {
    if (route.request().method() !== 'GET') writes.push(route.request().method());
    return route.fulfill({ json: rows });
  });
  const page = await context.newPage();
  const button = name => page.getByRole('button', { name, exact: true });
  const theme = (value, tab = page) => tab.locator('html[data-theme="' + value + '"] .appearance[data-mode="' + value + '"]').waitFor();
  const menu = button('More appearance options');
  const value = () => page.evaluate(k => localStorage.getItem(k), key);

  // The welcome screen should retain crisp artwork outside the frosted sample.
  await page.goto(url);
  await theme('light');
  assert.equal(await value(), null);
  assert.equal(await page.locator('main').evaluate(el => getComputedStyle(el).backdropFilter), 'none');
  assert.match(await page.locator('.demo-panel').evaluate(el => getComputedStyle(el).backdropFilter), /blur/);
  assert.equal(await button('Light glass').getAttribute('aria-pressed'), 'true');
  const panel = page.locator('.demo-panel');
  await panel.hover({ position: { x: 100, y: 20 } });
  assert.equal(await panel.evaluate(el => el.style.getPropertyValue('--glint-x')), '');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await panel.hover({ position: { x: 200, y: 20 } });
  assert.match(await panel.evaluate(el => el.style.getPropertyValue('--glint-x')), /^\d+%$/);
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('slider', { name: 'Try the map' }).press('End');
  assert.equal(await page.locator('.demo-row[aria-pressed=true] span').innerText(), '8');
  await page.emulateMedia({ colorScheme: 'dark' });
  await theme('midnight');
  assert.equal(await value(), null);
  await button('Light glass').click();
  await page.reload();
  await theme('light');
  assert.equal(await value(), 'light');
  await menu.click();
  await button('Ember').click();
  await page.reload();
  await theme('ember');
  await menu.click();
  await button('Use device setting').click();
  await theme('midnight');
  assert.equal(await value(), null);

  // Verify preference changes propagate to an already-open editor and preserve long lines.
  rows.push({id:1, language:'python', title:'Long line', code:'# Test\ndef sample():\n    return "' + 'x'.repeat(240) + '"'});
  const second = await context.newPage();
  await second.goto(url);
  await theme('light', second);
  await button('Dark glass').click();
  await theme('midnight', second);
  await second.close();
  await page.reload();
  const input = page.getByLabel('Code Editor');
  await input.waitFor();
  for (const [name, palette] of [['Light', 'light'], ['Dark', 'midnight']]) {
    await button(name + ' glass').click();
    await theme(palette);
    // Convert actual LCH values with the browser before testing contrast against the code surface.
    const ratios = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const style = getComputedStyle(document.documentElement);
      const luminance = token => {
        ctx.fillStyle = style.getPropertyValue(token);
        ctx.fillRect(0, 0, 1, 1);
        const [r,g,b] = Array.from(ctx.getImageData(0,0,1,1).data, value => {
          const channel = value / 255;
          return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return .2126 * r + .7152 * g + .0722 * b;
      };
      const base = luminance('--bg-primary');
      return [...style].filter(token => /^--(syntax-|text-|trim-(mint|rose)$)/.test(token)).map(token => {
        const ink = luminance(token);
        return [token, (Math.max(base, ink) + .05) / (Math.min(base, ink) + .05)];
      });
    });
    assert.ok(ratios.length >= 14);
    for (const [token, ratio] of ratios) assert.ok(ratio >= 4.5, palette + ' ' + token + ' ' + ratio);
    console.log(name, 'minimum base contrast', Math.min(...ratios.map(([, ratio]) => ratio)).toFixed(2));
  }

  // Include both sides of the library breakpoint. No menu or editor layer can protrude.
  for (const width of [1440, 1231, 1024, 981, 980, 768, 681, 680, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await menu.press('Enter');
    await button('Aurora').waitFor();
    const fits = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const {left, right, top} = box('.appearance-menu');
      const bar = document.querySelector('.workspace-bar');
      const editor = box('.code-input');
      return left >= 0 && right <= innerWidth && !!document.elementFromPoint(left + 20, top + 20)?.closest('.appearance-menu')
        && bar.scrollWidth <= bar.clientWidth + 1 && document.documentElement.scrollWidth === innerWidth
        && editor.right <= box('.source-map').left && editor.left >= box('.line-gutter').right - .01
        && editor.width === box('.code-display').width;
    });
    assert.ok(fits, 'Layout at ' + width);
    await page.keyboard.press('Escape');
    assert.ok(await menu.evaluate(el => el === document.activeElement && el.getAttribute('aria-expanded') === 'false'));
  }
  await input.press('Control+End');
  await page.waitForFunction(() => {
    const left = document.querySelector('.code-input').scrollLeft;
    return left > 0 && Math.abs(left - document.querySelector('.code-display').scrollLeft) < 2;
  });
  assert.equal(await menu.evaluate(el => getComputedStyle(el.parentNode, '::before').transitionDuration), '0s');
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  assert.equal(await page.locator('.glass-backdrop').isVisible(), false);
  assert.equal(await page.locator('.main-content').evaluate(el => getComputedStyle(el).backdropFilter), 'none');
  await session.detach();
  await page.emulateMedia({ forcedColors: 'active' });
  assert.equal(await page.locator('.code-display').isVisible(), false);
  assert.notEqual(await input.evaluate(el => getComputedStyle(el).color), 'rgba(0, 0, 0, 0)');

  // A blocked preference key must not disable the theme buttons or affect the separate archive key.
  await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' });
  await page.addInitScript(k => {
    for (const method of ['setItem', 'getItem', 'removeItem']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (name, ...args) {
        if (name === k) throw new DOMException('Blocked', 'SecurityError');
        return original.call(this, name, ...args);
      };
    }
  }, key);
  await page.reload();
  await theme('light');
  await button('Dark glass').click();
  await theme('midnight');
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
  console.log('Passed appearance, palette contrast, motion, transparency, forced colors and editor geometry.');
} finally {
  await browser?.close();
  await server.close();
}
