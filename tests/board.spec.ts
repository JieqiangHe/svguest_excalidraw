import { test, expect, type Page } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const root = 'https://whiteboard.test/';
const subpath = root + 'svguest_excalidraw/';
const standalone = pathToFileURL(resolve('dist-offline/svguest_excalidraw.html')).href;
const text = '样品 Sample A';
const nonce = '2da39c52669f43b39dbbe8ae49d21bae';
const prefix = 'svguest:excalidraw:';

// Serve only the built tree. Any accidental CDN dependency fails the test.
async function intercept(page: Page, base: string) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message.slice(0, 200)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 180));
  });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('file:')) return route.continue();
    if (url.startsWith(base) && base.startsWith(root)) {
      const file = 'dist-web/' + (url.slice(base.length).split(/[?#]/)[0] || 'index.html');
      if (existsSync(file)) return route.fulfill({ path: file });
    }
    errors.push(url.slice(0, 130));
    return route.abort();
  });
  return errors;
}

async function draw(page: Page) {
  await page.locator('canvas.interactive').waitFor();
  await page.mouse.click(500, 240);
  await page.keyboard.press('r');
  await page.mouse.move(365, 245);
  await page.mouse.down();
  await page.mouse.move(635, 340, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await page.keyboard.press('t');
  await page.mouse.click(385, 400);
  await page.locator('textarea.excalidraw-wysiwyg').waitFor();
  await page.keyboard.insertText(text);
  await page.keyboard.press('Escape');
  await page.mouse.click(735, 480);
}

async function download(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 12000 }),
    page.locator(button).click()
  ]);
  return readFileSync(await file.path(), 'utf8');
}

for (const [mode, base] of [['web', subpath], ['standalone', standalone]]) {
  test(mode + ' draws, changes language and theme, saves and restores a draft', async ({ page }) => {
    const errors = await intercept(page, base);
    await page.goto(base);
    await expect(page).toHaveTitle('Excalidraw');
    await expect(page.getByRole('button', { name: 'English', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bar > :first-child')).toHaveText('Excalidraw');
    await expect(page.locator('.bar > a, .bar .divider')).toHaveCount(0);
    const actions = page.locator('.bar button:visible');
    await expect(actions.nth(-2)).toHaveAccessibleName('Save');
    await expect(actions.last()).toHaveAccessibleName('Export SVG');
    expect(await actions.evaluateAll(buttons => buttons.every(b => b.getBoundingClientRect().left > innerWidth / 2))).toBe(true);
    await draw(page);
    await expect(page.locator('.bar .status')).toHaveText('Draft saved');
    await page.getByRole('button', { name: '简体中文' }).click();
    await expect(page.getByRole('region', { name: '形状' })).toBeVisible();
    await expect(page.getByRole('button', { name: '简体中文' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.bar .status')).toHaveText('草稿已保存');
    await expect(page.getByText('按住空格键或鼠标中键拖动画布')).toBeVisible();
    await expect(page.locator('.bar .file')).toHaveAccessibleName('保存');
    await expect(page.locator('.bar .primary')).toHaveAccessibleName('导出 SVG');
    await page.getByRole('button', { name: '切换到深色模式' }).click();
    await expect(page.locator('.excalidraw.theme--dark').first()).toBeVisible();
    const first = JSON.parse(await download(page, '.bar .file'));
    expect(first.elements.map((e: { type: string }) => e.type)).toEqual(['rectangle', 'text']);
    expect(first.elements[1].text).toBe(text);
    const svg = await download(page, '.bar > .primary');
    expect(svg).toContain('payload-start');
    expect(svg).toContain(text);
    expect(svg).toContain('<path');
    expect(svg).toContain('data:font');
    expect(svg).not.toMatch(/url\(['"]?https?:/);
    await page.reload();
    await page.locator('canvas.interactive').waitFor();
    await expect(page.getByRole('region', { name: '形状' })).toBeVisible();
    await expect(page.locator('.excalidraw.theme--dark').first()).toBeVisible();
    const again = JSON.parse(await download(page, '.bar .file'));
    expect(again.elements.map((e: { id: string }) => e.id)).toEqual(first.elements.map((e: { id: string }) => e.id));
    expect(again.elements[1].text).toBe(text);
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Shapes' })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('root, small viewport, empty whiteboard, About and local notices', async ({ page }) => {
  const errors = await intercept(page, root);
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto(root + '?theme=dark&lang=zh');
  await page.locator('canvas.interactive').waitFor();
  await expect(page.locator('.bar .product')).toBeVisible();
  await expect(page.locator('.bar .file')).toBeVisible();
  expect(await page.locator('.bar').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.locator('.bar > .primary').click();
  await expect(page.getByText('画布为空，无法导出 SVG。')).toBeVisible();
  await page.getByRole('button', { name: '关于' }).click();
  const about = page.getByRole('dialog', { name: 'Excalidraw' });
  await expect(about).toBeVisible();
  await expect(about.getByRole('button', { name: '开源许可' })).toBeVisible();
  await expect(about.getByRole('link', { name: '问题反馈' })).toHaveAttribute('href', /\/issues$/);
  expect(await about.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(readFileSync('dist-web/THIRD_PARTY_LICENSES.txt', 'utf8')).toContain('2020 Excalidraw');
  expect(errors).toEqual([]);
});

test('About shows the editor version, credit links and offline licenses', async ({ page }) => {
  const errors = await intercept(page, standalone);
  const { version, excalidrawVersion } = JSON.parse(readFileSync('dist-offline/manifest.json', 'utf8'));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (value: string) => { document.body.dataset.copied = value }
    }});
  });
  await page.goto(standalone);
  await page.locator('canvas.interactive').waitFor();
  const open = page.locator('.bar .info');
  const modal = page.getByRole('dialog', { name: 'Excalidraw' });
  await open.click();
  await expect(modal).toContainText('svguest integration v' + version);
  await expect(modal.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/JieqiangHe/svguest_excalidraw');
  const copy = modal.getByRole('button', { name: 'Copy version number' });
  await expect(copy).toHaveText('v' + excalidrawVersion);
  await copy.click();
  await expect(page.locator('body')).toHaveAttribute('data-copied', 'Excalidraw v' + excalidrawVersion);
  await expect(copy).toContainText('Copied');
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toHaveCount(0);
  await open.click();
  await expect(copy).toHaveText('v' + excalidrawVersion);
  expect(await download(page, '.about .links button')).toContain('2020 Excalidraw');
  await page.mouse.click(22, 22);
  await expect(modal).toHaveCount(0);
  expect(errors).toEqual([]);
});

function unpack() {
  const file = 'svguest_excalidraw.plugin.js';
  const plugin = readFileSync('dist-offline/' + file, 'utf8');
  const manifest = JSON.parse(readFileSync('dist-web/manifest.json', 'utf8'));
  const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
  expect(hash(plugin)).toBe(manifest.pluginSha256);
  expect(hash(readFileSync('dist-web/' + file))).toBe(manifest.pluginSha256);
  const json = plugin.split('globalThis.__SVGUEST_EXCALIDRAW_PLUGIN__ = ')[1].trim().slice(0, -1);
  const payload = JSON.parse(json);
  const gz = Buffer.from(payload.gzipBase64, 'base64');
  expect(hash(gz)).toBe(manifest.gzSha256);
  const html = gunzipSync(gz);
  expect(hash(html)).toBe(manifest.htmlSha256);
  expect(html.toString()).toBe(readFileSync('dist-offline/svguest_excalidraw.html', 'utf8'));
  return html.toString();
}

interface Reply { type: string; nonce: string; reqId: string; scene: string; svg: string; code: string }
declare global { interface Window { replies: Reply[] } }

for (const offline of [false, true]) {
  test((offline ? 'opaque plugin' : 'web iframe') + ' validates messages and restores scenes', async ({ page }) => {
    const errors = await intercept(page, offline ? standalone : subpath);
    const html = offline ? unpack() : '';
    await page.evaluate(({ html, subpath, nonce }) => {
      const frame = document.createElement('iframe');
      window.replies = [];
      frame.width = '1000';
      frame.height = '680';
      frame.sandbox.add('allow-scripts');
      if (!html) frame.sandbox.add('allow-same-origin');
      window.addEventListener('message', e => {
        if (e.source === frame.contentWindow && e.data?.nonce === nonce) window.replies.push(e.data);
      });
      const src = html ? URL.createObjectURL(new Blob([html], { type: 'text/html' })) : subpath;
      frame.src = src + '#nonce=' + nonce + '&lang=zh&theme=dark';
      document.body.appendChild(frame);
    }, { html, subpath, nonce });
    const frame = page.frameLocator('iframe');
    await expect(frame.locator('canvas.interactive')).toBeVisible();
    await expect(frame.locator('.bar')).toHaveCount(0);
    await expect(frame.getByRole('region', { name: '形状' })).toBeVisible();
    const send = (type: string, reqId = '', fields = {}) => page.evaluate(message => {
      document.querySelector('iframe')!.contentWindow!.postMessage(message, '*');
    }, { type: prefix + type, nonce, reqId, ...fields });
    async function reply(reqId: string) {
      await page.waitForFunction(id => window.replies.some(r => r.reqId === id), reqId, { timeout: 10000 });
      return page.evaluate(id => window.replies.find(r => r.reqId === id)!, reqId);
    }
    await expect.poll(() => page.evaluate(() => window.replies[0]?.type)).toBe(prefix + 'ready');
    await send('request-export', 'wrong', { nonce: 'wrong' });
    await send('request-export', 'empty');
    expect((await reply('empty')).code).toBe('empty');
    await send('set-lang', '', { lang: 'en' });
    await send('set-theme', '', { theme: 'light' });
    await expect(frame.getByRole('region', { name: 'Shapes' })).toBeVisible();
    await expect(frame.locator('.excalidraw.theme--dark')).toHaveCount(0);
    await frame.locator('canvas.interactive').click({ position: { x: 490, y: 240 } });
    await page.keyboard.press('t');
    await frame.locator('canvas.interactive').click({ position: { x: 420, y: 320 } });
    await frame.locator('textarea.excalidraw-wysiwyg').waitFor();
    await page.keyboard.insertText(text);
    await page.keyboard.press('Escape');
    await send('request-export', 'first');
    const first = await reply('first');
    expect(first.type).toBe(prefix + 'export');
    expect(first.svg).toContain(text);
    expect(first.svg).not.toContain('payload-start');
    const scene = JSON.parse(first.scene);
    expect(scene.elements[0].text).toBe(text);
    scene.elements[0].text = scene.elements[0].originalText = '修订 Sample B';
    await send('load', 'edit', { scene: JSON.stringify(scene) });
    expect((await reply('edit')).type).toBe(prefix + 'loaded');
    await send('load', 'invalid', { scene: '{' });
    expect((await reply('invalid')).code).toBe('invalid-scene');
    await send('request-export', 'second');
    const second = await reply('second');
    expect(second.svg).toContain('修订 Sample B');
    expect(JSON.parse(second.scene).elements[0].id).toBe(scene.elements[0].id);
    expect(await page.evaluate(() => window.replies.some(r => r.reqId === 'wrong'))).toBe(false);
    expect(errors).toEqual([]);
  });
}

test('reopen the downloaded SVG and scene in fresh whiteboards, then undo and redo', async ({ page, context }) => {
  const errors = await intercept(page, root);
  await page.goto(root);
  await draw(page);
  const svg = await download(page, '.bar > .primary');
  const scene = await download(page, '.bar .file');
  for (const [name, type, contents] of [
    ['layout.svg', 'image/svg+xml', svg],
    ['layout.excalidraw', 'application/vnd.excalidraw+json', scene],
  ]) {
    const target = await context.newPage();
    const base = root + name + '/';
    const targetErrors = await intercept(target, base);
    await target.goto(base);
    await target.locator('canvas.interactive').waitFor();
    const dataTransfer = await target.evaluateHandle(({ contents, name, type }) => {
      const data = new DataTransfer();
      data.items.add(new File([contents], name, { type }));
      return data;
    }, { contents, name, type });
    await target.locator('canvas.interactive').dispatchEvent('drop', { dataTransfer });
    await expect(target.locator('.bar .status')).toHaveText('Draft saved');
    const reopened = JSON.parse(await download(target, '.bar .file'));
    expect(reopened.elements[1].text).toBe(text);
    expect(reopened.elements[0].type).toBe('rectangle');
    await target.mouse.click(790, 520);
    await target.keyboard.press('4');
    await expect(target.getByRole('radio', { name: 'Ellipse' })).toBeChecked();
    await target.mouse.move(720, 410);
    await target.mouse.down();
    await target.mouse.move(800, 490, { steps: 8 });
    await target.mouse.up();
    expect(JSON.parse(await download(target, '.bar .file')).elements).toHaveLength(3);
    await target.getByTestId('button-undo').click();
    expect(JSON.parse(await download(target, '.bar .file')).elements).toHaveLength(2);
    await target.getByTestId('button-redo').click();
    expect(JSON.parse(await download(target, '.bar .file')).elements).toHaveLength(3);
    expect(targetErrors).toEqual([]);
    await target.close();
  }
  expect(errors).toEqual([]);
});

test('offline Mermaid paste creates editable shapes', async ({ page }) => {
  const errors = await intercept(page, standalone);
  await page.goto(standalone);
  await page.locator('canvas.interactive').click();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'flowchart LR\n  A[Start] --> B[End]');
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  });
  await expect(page.locator('.bar .status')).toHaveText('Draft saved');
  const scene = JSON.parse(await download(page, '.bar .file'));
  expect(scene.elements.map((e: { type: string }) => e.type)).toContain('arrow');
  expect(errors).toEqual([]);
});
