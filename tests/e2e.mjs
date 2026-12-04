/**
 * 真实浏览器冒烟测试（需要能访问 github.com）。
 *
 * 默认使用本机 Microsoft Edge 的有头模式；没有 Edge 时回退 Chromium。
 *
 *   npm run test:e2e
 *   EDGE_PATH=/path/to/msedge npm run test:e2e
 *   E2E_HEADLESS=1 npm run test:e2e   # 仅用于 CI/无桌面环境，不作为最终结论
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const EDGE_CANDIDATES = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/microsoft-edge'
].filter(Boolean);
const EXE = EDGE_CANDIDATES.find((p) => fs.existsSync(p))
  || process.env.CHROME_PATH
  || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe');
if (!EXE || !fs.existsSync(EXE)) {
  console.log('SKIP: 未找到 Edge/Chromium，设置 EDGE_PATH 或 CHROME_PATH 后重试');
  process.exit(0);
}
const isEdge = /msedge/i.test(EXE);
const headless = process.env.E2E_HEADLESS === '1';
const expectedVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;

const dict = fs.readFileSync('dist/dict.js', 'utf8');
const script = fs.readFileSync('main.user.js', 'utf8')
  .replace(/^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\n/, '');

const PAGES = [
  {
    url: 'https://github.com/maboloshi/github-chinese',
    expect: ['产品', '仓库导航', '代码', '议题', '拉取请求', '星标', '文件夹和文件'],
    absent: ['Folders and files', 'Pull requests']
  },
  {
    url: 'https://github.com/maboloshi/github-chinese/issues',
    expect: ['议题', '按作者筛选'],
    absent: ['Filter by author']
  }
];

const browser = await chromium.launch({ executablePath: EXE, headless });
console.log(`browser: ${isEdge ? 'Edge' : 'Chromium'} ${browser.version()} (${headless ? 'headless' : 'headed'})`);
let failed = 0;
let skipped = 0;

for (const spec of PAGES) {
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1400, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.addInitScript(dict);
  await page.addInitScript(`window.GM_addStyle=(s)=>{const st=document.createElement('style');st.textContent=s;(document.head||document.documentElement).appendChild(st);};window.GM_getValue=(k,d)=>d;window.GM_setValue=()=>{};window.GM_registerMenuCommand=()=>{};window.GM_unregisterMenuCommand=()=>{};window.GM_notification=()=>{};window.GM_setClipboard=()=>{};window.GM_xmlhttpRequest=()=>{};`);
  await page.addInitScript(script);
  if (!headless) await page.bringToFront();

  let loaded = false;
  for (let i = 0; i < 6 && !loaded; i++) {
    try {
      await page.goto(spec.url, { waitUntil: 'commit', timeout: 45000 });
      await page.waitForSelector('body', { timeout: 30000 });
      loaded = true;
    } catch (e) {
      console.log('retry', spec.url, String(e).slice(0, 80));
      await page.waitForTimeout(3000);
    }
  }
  if (!loaded) {
    console.log('SKIP (network):', spec.url);
    skipped++;
    await ctx.close();
    continue;
  }

  await page.waitForTimeout(3000);
  const result = await page.evaluate(() => ({
    version: document.documentElement.getAttribute('data-ghc-version'),
    lang: document.documentElement.lang,
    text: document.body.innerText,
    title: document.title
  }));
  const errorsHere = [];
  if (result.version !== expectedVersion) errorsHere.push(`version=${result.version} expected=${expectedVersion}`);
  if (result.lang !== 'zh-CN') errorsHere.push('lang=' + result.lang);
  for (const word of spec.expect) if (!result.text.includes(word)) errorsHere.push('missing ' + word);
  for (const word of spec.absent) if (result.text.includes(word)) errorsHere.push('still English: ' + word);
  if (errors.length) errorsHere.push(...errors.map((e) => 'pageerror: ' + e));

  console.log((errorsHere.length ? 'FAIL' : 'PASS'), spec.url, errorsHere.length ? '→ ' + errorsHere.join('; ') : '');
  if (errorsHere.length) failed++;
  await ctx.close();
}

await browser.close();
if (skipped) console.log('SKIPPED (network): ' + skipped);
if (failed) process.exit(1);
