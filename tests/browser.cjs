// Run with npm --prefix tests test. All requests are answered locally, including guest mode.
const { before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1';
const sample = path.join(root, 'demo/sb/storage/v1/object/public/listing-photos/calc.png');
let browser;
before(async () => { browser = await chromium.launch({ channel: 'chrome' }); });
after(async () => { await browser?.close(); });

// The demo handles database calls inside the page. Inject failures before the client captures fetch.
function installFaults() {
  const fetchDemo = window.fetch;
  window.fetch = async (url, init) => {
    if (window.rejectNext && init?.method === 'POST' && String(url).includes(window.rejectNext)) {
      window.rejectNext = null;
      return new Response(JSON.stringify({ message: 'Test failure', error: 'Unavailable', statusCode: 503 }),
        { status: 503, headers: { 'Content-Type': 'application/json' } });
    }
    return fetchDemo(url, init);
  };
}

async function open(t, { guest = false, width = 1366 } = {}) {
  // SW offline delivery runs in a separate real HTTP context in pwa.cjs.
  const page = await browser.newPage({ serviceWorkers:'block', viewport: { width, height: 844 }, isMobile: width < 600,
    hasTouch: width < 600, reducedMotion: 'reduce', timezoneId: 'Asia/Manila' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  let unavailable = guest;
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.endsWith('/supabase.min.js')) {
      return route.fulfill({ path: path.join(__dirname, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js') });
    }
    if (u.hostname.endsWith('.supabase.co')) {
      assert.equal(route.request().method(), 'GET');
      if (unavailable && u.pathname.endsWith('/listings')) {
        unavailable = false;
        return route.fulfill({ status: 503, json: { message: 'Offline' } });
      }
      return route.fulfill({ json: [] });
    }
    if (u.origin !== origin) return route.fulfill({ status: 204 });
    const file = path.join(root, u.pathname);
    if (u.pathname === '/demo/demo.js') {
      return route.fulfill({ contentType: 'application/javascript',
        body: fs.readFileSync(file, 'utf8') + '\n;(' + installFaults + ')();' });
    }
    return route.fulfill({ path: file });
  });
  await page.goto(origin + (guest ? '/index.html' : '/judges.html?explore'));
  if (!guest) await page.waitForSelector('#grid .card[data-id]');
  return page;
}

const failNext = (p, url) => p.evaluate(match => { window.rejectNext = match; }, url);
const rows = p => p.evaluate(() => (JSON.parse(sessionStorage.getItem('pasau-demo-db')) ||
  window.PASAU_DEMO_DATA.tables).listings.filter(l => l.title === 'Test book'));
const button = (p, name) => p.getByRole('button', { name, exact: true });
module.exports = { open, origin, sample, button, failNext, rows };
