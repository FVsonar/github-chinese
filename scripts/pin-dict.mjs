#!/usr/bin/env node
/**
 * 把当前 HEAD 固定为词库 commit，并重建产物。
 *
 * 使用前提：dist/dict.js 已经提交到 HEAD。
 * 发布流程：提交词库数据 → node scripts/pin-dict.mjs → 提交 main.user.js / dict-sha.txt。
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (!/^[a-f0-9]{40}$/i.test(sha)) throw new Error('无法获取 HEAD commit');

try {
  execFileSync('git', ['cat-file', '-e', sha + ':dist/dict.js'], { stdio: 'ignore' });
} catch {
  throw new Error('当前 HEAD 还没有 dist/dict.js，请先提交词库数据再运行');
}

fs.writeFileSync('dict-sha.txt', sha + '\n', 'utf8');
execFileSync(process.execPath, ['build.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, DICT_SHA: sha }
});
console.log('✓ 已固定词库 @' + sha.slice(0, 7) + '，请提交 dict-sha.txt / main.user.js / dist/');
