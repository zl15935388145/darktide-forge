/**
 * 文案键自检：渲染层 src 下所有 .ts / .vue 里 t('a.b') 用到的每一个键，
 * 在 zh / en 里都必须能取到值。
 *
 * 为什么这个脚本要递归扫整个渲染层：界面逻辑拆到 composables / utils 后，
 * 只扫 App.vue 会漏掉拆出去的文案键，键名写错时界面直接把原始 key 显示给用户。
 *
 * 用法：node --experimental-strip-types scripts/check-i18n.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, extname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rendererSrc = join(root, 'src/renderer/src');

function collectSources(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name === 'i18n') continue; // 词典本身不是界面调用点（注释里可能出现示例 key）
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectSources(full));
    else if (['.ts', '.vue'].includes(extname(entry.name))) files.push(full);
  }
  return files;
}

const sourceFiles = collectSources(rendererSrc);
const sourceText = sourceFiles.map((file) => readFileSync(file, 'utf8')).join('\n');

// 项目在 Z: 网络盘上，Windows 下 import 绝对路径必须先转成 file:// URL
const { default: zh } = await import(pathToFileURL(join(root, 'src/renderer/src/i18n/zh.ts')).href);
const { default: en } = await import(pathToFileURL(join(root, 'src/renderer/src/i18n/en.ts')).href);

/** 取 'settings.rows.modDb' 这样的路径；取不到返回 undefined */
function pick(obj, key) {
  return key.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), obj);
}

const keys = [...new Set([...sourceText.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]))];

const missingZh = keys.filter((k) => typeof pick(zh, k) !== 'string');
const missingEn = keys.filter((k) => typeof pick(en, k) !== 'string');

// 占位符对不上：{n} 写成 {count} 时，界面上会原样显示花括号
const broken = [];
for (const k of keys) {
  const a = pick(zh, k);
  const b = pick(en, k);
  if (typeof a !== 'string' || typeof b !== 'string') continue;
  const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  if (placeholders(a) !== placeholders(b)) broken.push(`${k}: zh={${placeholders(a)}} en={${placeholders(b)}}`);
}

console.log(`渲染层 ${sourceFiles.length} 个源码文件用到 ${keys.length} 个键`);
console.log(missingZh.length ? `中文缺 ${missingZh.length}：\n  ${missingZh.join('\n  ')}` : '中文齐全');
console.log(missingEn.length ? `英文缺 ${missingEn.length}：\n  ${missingEn.join('\n  ')}` : '英文齐全');
console.log(broken.length ? `占位符不一致 ${broken.length}：\n  ${broken.join('\n  ')}` : '占位符一致');

if (missingZh.length || missingEn.length || broken.length) process.exitCode = 1;