/**
 * 真实页面冒烟测试（需要能访问 github.com，且本机安装了 Playwright Chromium）。
 *
 *   npm run test:e2e
 *   CHROME_PATH=/path/to/chrome npm run test:e2e
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const EXE = process.env.CHROME_PATH
  || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe');
if (!fs.existsSync(EXE)) {
  console.log('SKIP: 未找到 Chromium，设置 CHROME_PATH 后重试');
  process.exit(0);
}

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

const browser = await chromium.launch({ executablePath: EXE, headless: true });
let failed = 0;

for (const spec of PAGES) {
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1400, height: 1000 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.addInitScript(dict);
  await page.addInitScript(`window.GM_addStyle=(s)=>{const st=document.createElement('style');st.textContent=s;(document.head||document.documentElement).appendChild(st);};window.GM_getValue=(k,d)=>d;window.GM_setValue=()=>{};window.GM_registerMenuCommand=()=>{};window.GM_unregisterMenuCommand=()=>{};window.GM_notification=()=>{};window.GM_setClipboard=()=>{};window.GM_xmlhttpRequest=()=>{};`);
  await page.addInitScript(script);

  let loaded = false;
  for (let i = 0; i < 3 && !loaded; i++) {
    try {
      await page.goto(spec.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      loaded = true;
    } catch (e) {
      console.log('retry', spec.url, String(e).slice(0, 80));
      await page.waitForTimeout(2000);
    }
  }
  if (!loaded) {
    console.log('SKIP (network):', spec.url);
    failed++;
    await ctx.close();
    continue;
  }

  await page.waitForTimeout(2500);
  const result = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    text: document.body.innerText,
    title: document.title
  }));
  const errorsHere = [];
  if (result.lang !== 'zh-CN') errorsHere.push('lang=' + result.lang);
  for (const word of spec.expect) if (!result.text.includes(word)) errorsHere.push('missing ' + word);
  for (const word of spec.absent) if (result.text.includes(word)) errorsHere.push('still English: ' + word);
  if (errors.length) errorsHere.push(...errors.map((e) => 'pageerror: ' + e));

  console.log((errorsHere.length ? 'FAIL' : 'PASS'), spec.url, errorsHere.length ? '→ ' + errorsHere.join('; ') : '');
  if (errorsHere.length) failed++;
  await ctx.close();
}

await browser.close();
if (failed) process.exit(1);
