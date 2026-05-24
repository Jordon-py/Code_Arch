import { chromium } from 'playwright';
import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [, , iteration = 'iteration', note = 'frontend pass'] = process.argv;
const url = process.env.QA_URL ?? 'http://127.0.0.1:5173';
const apiUrl = process.env.QA_API_URL ?? 'http://127.0.0.1:8000';
const root = path.resolve('qa-artifacts', iteration);
const videoDir = path.join(root, 'video-raw');
const screenshotPath = path.join(root, `${iteration}.png`);
const videoPath = path.join(root, `${iteration}.webm`);
const metadataPath = path.join(root, `${iteration}.json`);

async function ensureVisualSnippet() {
  try {
    const response = await fetch(`${apiUrl}/snippets/`);
    if (!response.ok) return;
    const snippets = await response.json();
    const hasVisualSnippet = snippets.some((snippet) => snippet.title === 'Premium Save Flow');
    if (hasVisualSnippet || snippets.length > 0) return;

    await fetch(`${apiUrl}/snippets/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Premium Save Flow',
        language: 'javascript',
        code: 'const pulse = 1 + Math.sin(time * 2) * 0.2;\\nreturn {\\n  rotation: [time * 0.3, time * 0.5, 0],\\n  scale: [pulse, pulse, pulse],\\n  color: \"#f6c96b\"\\n};',
      }),
    });
  } catch {
    // The browser pass can still capture the empty state if the API is offline.
  }
}

await mkdir(videoDir, { recursive: true });
await ensureVisualSnippet();

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 920 },
  recordVideo: {
    dir: videoDir,
    size: { width: 1440, height: 920 },
  },
});
const page = await context.newPage();
const consoleMessages = [];

page.on('console', (message) => {
  consoleMessages.push({
    type: message.type(),
    text: message.text(),
  });
});

await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });

const titleInput = page.getByLabel('Snippet Title');
if (await titleInput.count()) {
  await titleInput.click();
  await page.keyboard.press('Control+S');
}

await page.screenshot({ path: screenshotPath, fullPage: true });
const video = page.video();
await context.close();
await browser.close();

if (video) {
  await copyFile(await video.path(), videoPath);
}

await writeFile(
  metadataPath,
  JSON.stringify(
    {
      iteration,
      note,
      url,
      screenshotPath,
      videoPath,
      consoleMessages,
      capturedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);

console.log(JSON.stringify({ screenshotPath, videoPath, metadataPath }));
