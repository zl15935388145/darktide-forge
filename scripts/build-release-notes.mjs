import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANGELOG } from '../src/renderer/src/data/changelog.ts';

// electron-updater 的 GitHub provider 从 releases.atom 取到的是 HTML，
// 把同一份 Markdown 更新日志写进 latest.yml，旧版本客户端也能直接按 Markdown 解析。
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const entry = CHANGELOG.find((e) => e.version === pkg.version);
if (!entry) {
  throw new Error(`changelog.ts 里找不到当前版本 ${pkg.version} 的更新日志`);
}
const headings = { add: '新增', tweak: '调整', fix: '修复' };
const lines = [];
for (const kind of ['add', 'tweak', 'fix']) {
  const items = entry.items.filter((item) => item.kind === kind);
  if (items.length === 0) continue;
  if (lines.length > 0) lines.push('');
  const label = headings[kind];
  lines.push(
    `### ${label}`,
    ...items.map((item) => `- ${label} ${item.zh.replace(new RegExp(`^${label}\\s*`), '').trim()}`),
  );
}
const out = path.join(root, 'build', 'release-notes.md');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(`build/release-notes.md 已生成（${entry.version}，${entry.items.length} 条）`);