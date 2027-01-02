// The app at iPhone size in Safari's engine (WebKit) and in Chromium. It is
// served from this machine, and every outside request is answered here instead
// of going out: the QR library comes from tests/node_modules, and no test
// reaches the live site, Google Fonts or the crash log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit, chromium, devices } from 'playwright';

// SITE points the tests at another copy of the app, to see them fail on an old one.
const ROOT = resolve(process.env.SITE || fileURLToPath(new URL('..', import.meta.url)));
const LIBRARY = fileURLToPath(new URL('node_modules/qr-code-styling/lib/qr-code-styling.js', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const PHONE = { ...devices['iPhone 14'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 };
const HISTORY = 'qrgen-history';
const SECRET = 'not-a-real-password';

let server, url;
before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname);
    try {
      const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'text/html' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server.close());

// Stand-ins for the phone's clipboard and share sheet, which note what they get.
const standIns = ({ share = true } = {}) => {
  window.copied = []; window.shared = []; window.shareSays = null;
  window.ClipboardItem = class { constructor(data) { this.data = data; } };
  Object.defineProperty(navigator, 'clipboard', { value: { write: async items => { copied.push(items[0].data['image/png']); } } });
  Object.defineProperty(navigator, 'canShare', { value: share ? () => true : undefined });
  Object.defineProperty(navigator, 'share', { value: async what => {
    if (shareSays) { const name = shareSays; shareSays = null; throw new DOMException('no', name); }
    shared.push(what.files[0]);
  } });
};

for (const [name, engine] of Object.entries({ webkit, chromium })) {
  test(name, async t => {
    const browser = await engine.launch();
    const open = async ({ share = true, history = null, real = false, ...options } = {}) => {
      const ctx = await browser.newContext({ ...PHONE, ...options });
      if (!real) await ctx.addInitScript(standIns, { share });
      if (history) await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [HISTORY, JSON.stringify(history)]);
      const page = await ctx.newPage();
      page.setDefaultTimeout(30_000);   // the first picture on a cold WebKit can take ten seconds
      page.problems = [];
      page.on('pageerror', e => page.problems.push(e.message));
      page.on('console', m => { if (m.type() === 'error') page.problems.push(m.text()); });
      await page.route(u => u.origin !== new URL(url).origin && /^https?:$/.test(u.protocol), async r => {
        const to = r.request().url();
        if (/murder-cycle/.test(to)) page.problems.push('asked for the crash log');
        if (/qr-code-styling/.test(to)) return r.fulfill({ contentType: 'text/javascript', body: await readFile(LIBRARY, 'utf8') });
        return r.fulfill({ contentType: 'text/css', body: '' });
      });
      await page.goto(url);
      return page;
    };
    const fits = async (page, where) => {
      const wide = await page.evaluate(() => document.scrollingElement.scrollWidth);
      assert.ok(wide <= 390, `${where} is ${wide}px wide on a 390px phone`);
    };
    const kept = page => page.evaluate(k => localStorage.getItem(k) || '', HISTORY);
    const typeLink = async page => {
      await page.fill('#f-link-url', 'example.com');
      await page.waitForSelector('#qr-preview canvas');
    };

    await t.test('loads, makes a code, downloads it and fits the screen', async () => {
      const page = await open();
      await typeLink(page);
      const [file] = await Promise.all([page.waitForEvent('download'), page.click('#dl-png')]);
      assert.match(file.suggestedFilename(), /^qr-link-.*\.png$/);
      await page.waitForSelector('.history-item');
      for (const tab of ['link', 'text', 'wifi', 'vcard', 'email', 'sms', 'phone']) {
        await page.click(`[data-tab="${tab}"]`);
        await fits(page, tab);
      }
      assert.deepEqual(page.problems, []);
    });

    await t.test('Copy reaches the clipboard inside the tap', async () => {
      const page = await open();
      await typeLink(page);
      const inTap = await page.evaluate(() => { document.getElementById('copy-btn').click(); return copied.length; });
      assert.equal(inTap, 1, 'the copy started after the tap was over');
      const png = await page.evaluate(async () => { const b = await copied[0]; return [b.type, b.size > 500]; });
      assert.deepEqual(png, ['image/png', true]);
      await page.waitForSelector('.history-item');
      assert.deepEqual(page.problems, []);
    });

    if (name === 'chromium') await t.test('Copy puts a picture on the real clipboard', async () => {
      const page = await open({ real: true, permissions: ['clipboard-read', 'clipboard-write'] });
      await typeLink(page);
      await page.click('#copy-btn');
      await page.waitForSelector('.history-item');
      assert.deepEqual(await page.evaluate(async () => (await navigator.clipboard.read())[0].types), ['image/png']);
    });

    await t.test('Share hands over a picture file, and is hidden where it cannot', async () => {
      const page = await open();
      await typeLink(page);
      await page.click('#share-btn');
      await page.waitForFunction(() => shared.length === 1);
      assert.deepEqual(await page.evaluate(() => [shared[0].type, /^qr-link-.*\.png$/.test(shared[0].name), shared[0].size > 500]), ['image/png', true, true]);
      // closing the sheet says nothing
      await page.evaluate(() => { document.getElementById('toast').textContent = ''; shareSays = 'AbortError'; });
      await page.click('#share-btn');
      await page.waitForFunction(() => shareSays === null);
      assert.equal(await page.textContent('#toast'), '');
      // a browser that lost the tap gets the finished picture on the next one
      await page.evaluate(() => { shareSays = 'NotAllowedError'; });
      await page.click('#share-btn');
      await page.waitForFunction(() => /once more/.test(document.getElementById('toast').textContent));
      await page.click('#share-btn');
      await page.waitForFunction(() => shared.length === 2);
      assert.deepEqual(page.problems, []);
      const other = await open({ share: false });
      assert.ok(await other.isHidden('#share-btn'));
      assert.deepEqual(other.problems, []);
    });

    await t.test('recent codes leave the Wi-Fi password out, and ask for it again', async () => {
      const page = await open();
      await page.click('[data-tab="wifi"]');
      await page.fill('#f-wifi-ssid', 'Cafe');
      await page.fill('#f-wifi-pass', SECRET);
      await page.waitForSelector('#qr-preview canvas');
      await page.click('#copy-btn');
      await page.waitForSelector('.history-item');
      assert.ok((await kept(page)).includes('Cafe') && !(await kept(page)).includes(SECRET), 'the password is in storage');
      await page.reload();
      await page.click('.history-item');
      await page.waitForSelector('#wifi-pass-note');
      assert.equal(await page.inputValue('#f-wifi-ssid'), 'Cafe');
      assert.equal(await page.inputValue('#f-wifi-pass'), '');
      assert.match(await page.textContent('#qr-empty'), /password again/);
      assert.ok(await page.isVisible('#qr-empty'), 'a code without its password is on show');
      await page.click('#copy-btn');
      assert.equal(await page.evaluate(() => copied.length), 0);
      await page.fill('#f-wifi-pass', SECRET);
      await page.waitForSelector('#wifi-pass-note', { state: 'hidden' });
      assert.ok(await page.isHidden('#qr-empty'));
      await page.click('#copy-btn');
      await page.waitForFunction(() => copied.length === 1);
      assert.ok(!(await kept(page)).includes(SECRET));
      assert.deepEqual(page.problems, []);
    });

    await t.test('passwords saved by the old version are removed on load', async () => {
      const blank = { link: { url: '' }, text: { text: '' }, vcard: { first: '', last: '', phone: '', email: '', org: '', title: '', url: '' }, email: { to: '', sub: '', body: '' }, sms: { num: '', msg: '' }, phone: { num: '' } };
      const style = { fg: '#111111', fg2: '#444444', bg: '#ffffff', gradient: false, transparent: false, dots: 'square', corners: 'square', ec: 'M', logo: null, logoSize: 0.3 };
      const wifi = { ssid: 'Cafe', pass: SECRET, enc: 'WPA', hidden: false };
      const page = await open({ history: [{ tab: 'wifi', fields: { ...blank, wifi }, style, ts: 1 }, { tab: 'link', fields: { ...blank, link: { url: 'example.com' }, wifi }, style, ts: 1 }] });
      assert.equal(await page.locator('.history-item').count(), 2);
      assert.ok((await kept(page)).includes('Cafe') && !(await kept(page)).includes(SECRET), 'the password is in storage');
      await page.locator('.history-item').nth(1).click();
      assert.ok(await page.isHidden('#wifi-pass-note'));
      await page.click('[data-tab="wifi"]');
      await page.waitForSelector('#wifi-pass-note');
    });

    await t.test('the preview comes first on a phone and stays beside the settings on a laptop', async () => {
      const page = await open();
      const box = id => page.locator(id).boundingBox();
      assert.ok((await box('.preview-card')).y < (await box('#content-card')).y, 'the preview is below the settings');
      assert.ok((await box('#style-card')).y < (await box('.export-card')).y);
      const first = await box('#f-link-url');
      assert.ok(first.y + first.height <= 844, `the first text box ends at ${first.y + first.height}px`);
      assert.doesNotMatch(await page.textContent('#qr-empty'), /left/);
      await page.setViewportSize({ width: 1280, height: 800 });
      const [settings, preview] = [await box('#content-card'), await box('.preview-card')];
      assert.ok(preview.x > settings.x + settings.width && Math.abs(preview.y - settings.y) < 20);
    });

    await t.test('touch areas are 44px and text boxes do not zoom', async () => {
      const page = await open();
      await typeLink(page);
      await page.click('#copy-btn');
      await page.waitForSelector('.history-item');
      for (const tab of ['link', 'text', 'wifi', 'vcard', 'email', 'sms', 'phone']) {
        await page.click(`[data-tab="${tab}"]`);
        const small = await page.evaluate(() => [...document.querySelectorAll('button, .file-btn, .check, .history-item, input[type="range"]')].filter(b => b.offsetParent).flatMap(b => {
          b.scrollIntoView({ block: 'center' });
          // 21, not 22: browsers round the edge to a whole pixel
          const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
          return [[0, -21], [0, 21], [-21, 0], [21, 0]].every(([dx, dy]) => b.contains(document.elementFromPoint(x + dx, y + dy)))
            ? [] : [`${b.id || b.textContent.trim()} ${Math.round(r.width)}x${Math.round(r.height)}`];
        }));
        assert.deepEqual(small, [], tab);
      }
      const tiny = await page.evaluate(() => [...document.querySelectorAll('input:not([type=color]):not([type=checkbox]):not([type=range]):not([type=file]), textarea, select')]
        .filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.id));
      assert.deepEqual(tiny, []);
      const css = await (await page.request.get(url + 'v2.css')).text();
      assert.equal(css.match(/min-height: 100vh;/g).length, css.match(/min-height: 100vh;\s*min-height: 100dvh;/g)?.length);
    });

    await t.test('less motion when the device asks for it', async () => {
      const page = await open({ reducedMotion: 'reduce' });
      assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.card')).animationName), 'none');
      await typeLink(page);
      await page.click('#copy-btn');
      await page.waitForSelector('.history-item');
      assert.equal(await page.locator('.confetti').count(), 0);
    });

    await t.test('the original 1.0 still opens', async () => {
      const page = await open();
      await page.click('#btn-v1');
      await page.frameLocator('#v1-frame').locator('#generateBtn').waitFor();
      await page.click('#btn-v2');
      assert.ok(await page.isVisible('#content-card'));
    });

    await browser.close();
  });
}
