/**
 * 主题对比度守护测试。
 *
 * 为什么要有：六套主题的色值抄在 style.css（CSS 变量）和 theme/palettes.ts（Naive 只收真实色值）
 * 两个地方，改一处漏一处就会出现「按钮是新的、输入框是旧的」这种半亮半暗。
 * 而且对比度是肉眼估不准的 —— 这次审计里 --text-3 在六套主题上全部低于 4.5:1，
 * 靠看着"还行"是发现不了的。所以把两条底线钉成测试：
 *   1) 正文/次要/辅助文字对各层底色 ≥ 4.5:1，铜色底上的字 ≥ 4.5:1；
 *   2) style.css 与 theme/palettes.ts 里同名颜色必须一致。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../renderer/src/style.css', import.meta.url), 'utf8');
const palettesTs = readFileSync(new URL('../renderer/src/theme/palettes.ts', import.meta.url), 'utf8');

/** 末尾那段系统辅助设置里也有 --text-3 之类的重定义，会把基线值盖掉，先切掉 */
const baseCss = css.slice(0, css.indexOf('/* ---------------- 系统辅助设置的响应'));

const THEMES = ['dark', 'light', 'deep', 'tundra', 'dusk', 'sand'] as const;
/** palettes.ts 里的调色板常量名 */
const PALETTE_NAME: Record<(typeof THEMES)[number], string> = {
  dark: 'DARK_PALETTE',
  light: 'LIGHT_PALETTE',
  deep: 'DEEP_PALETTE',
  tundra: 'TUNDRA_PALETTE',
  dusk: 'DUSK_PALETTE',
  sand: 'SAND_PALETTE',
};

/** 抽出每个主题块的变量表。第一个 :root 就是 dark */
function cssVars(): Record<(typeof THEMES)[number], Record<string, string>> {
  const out = {} as Record<(typeof THEMES)[number], Record<string, string>>;
  const blockRe = /:root(\[data-theme='([\w-]+)'\])?\s*\{([\s\S]*?)\n\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(baseCss))) {
    const key = (m[2] ?? 'dark') as (typeof THEMES)[number];
    const body = m[3];
    const vars: Record<string, string> = {};
    const varRe = /--([\w-]+):\s*([^;]+);/g;
    let v: RegExpExecArray | null;
    while ((v = varRe.exec(body))) vars[v[1]] = v[2].trim();
    out[key] = vars;
  }
  return out;
}

function hexToRgb(h: string): [number, number, number] {
  const s = h.replace('#', '');
  assert.match(s, /^[0-9a-fA-F]{6}$/, `不是六位十六进制色值：${h}`);
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function luminance(h: string): number {
  const [r, g, b] = hexToRgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const VARS = cssVars();

test('六套主题都能从 style.css 解析出来', () => {
  for (const t of THEMES) assert.ok(VARS[t], `缺少 ${t} 主题变量块`);
});

test('正文 / 次要 / 辅助文字对各层底色不低于 4.5:1', () => {
  for (const theme of THEMES) {
    const v = VARS[theme];
    /* --text-1 只在默认暗色块里定义（其余主题靠层叠继承），这里按存在的检查 */
    for (const fg of ['text', 'text-1', 'text-2', 'text-3'].filter((k) => v[k])) {
      for (const bg of ['panel', 'panel-2', 'bg', 'elev']) {
        const color = v[fg].startsWith('var(') ? v[v[fg].slice(6, -1)] : v[fg];
        const r = contrast(color, v[bg]);
        assert.ok(r >= 4.5, `${theme}: --${fg} ${color} 在 --${bg} ${v[bg]} 上只有 ${r.toFixed(2)}:1`);
      }
    }
  }
});

test('铜色底上的文字（按钮、徽标、选中的分段控件）不低于 4.5:1', () => {
  for (const theme of THEMES) {
    const v = VARS[theme];
    for (const bg of ['brass', 'brass-hover', 'brass-pressed']) {
      const r = contrast(v['on-brass'], v[bg]);
      assert.ok(r >= 4.5, `${theme}: --on-brass ${v['on-brass']} 在 --${bg} ${v[bg]} 上只有 ${r.toFixed(2)}:1`);
    }
  }
});

test('强调色当文字用（链接、表头排序、选中项）不低于 4.5:1', () => {
  for (const theme of THEMES) {
    const v = VARS[theme];
    for (const bg of ['panel', 'panel-2', 'bg']) {
      const r = contrast(v['brass'], v[bg]);
      assert.ok(r >= 4.5, `${theme}: --brass ${v['brass']} 在 --${bg} 上只有 ${r.toFixed(2)}:1`);
    }
  }
});

test('状态色当文字用（错误、成功、警告、信息）不低于 4.5:1', () => {
  for (const theme of THEMES) {
    const v = VARS[theme];
    for (const fg of ['danger-text', 'ok', 'warn', 'info']) {
      const r = contrast(v[fg], v['panel']);
      assert.ok(r >= 4.5, `${theme}: --${fg} ${v[fg]} 在 --panel 上只有 ${r.toFixed(2)}:1`);
    }
  }
});

test('禁用态文字守住 3:1，看得出写的是什么', () => {
  for (const theme of THEMES) {
    const v = VARS[theme];
    const r = contrast(v['text-disabled'], v['panel']);
    assert.ok(r >= 3, `${theme}: --text-disabled ${v['text-disabled']} 在 --panel 上只有 ${r.toFixed(2)}:1`);
  }
});

test('style.css 与 theme/palettes.ts 的调色板同步，不存在两套色', () => {
  /* CSS 变量名 → palettes.ts 调色板字段名（取名不一致的这几对要靠这张表对上） */
  const PAIRS: [string, string][] = [
    ['text', 'text'],
    ['text-2', 'text2'],
    ['text-3', 'text3'],
    ['brass', 'brass'],
    ['brass-2', 'brass2'],
    ['on-brass', 'onBrass'],
    ['ok', 'ok'],
    ['warn', 'warn'],
    ['danger', 'danger'],
    ['danger-text', 'dangerText'],
    ['info', 'info'],
  ];
  for (const theme of THEMES) {
    const constName = PALETTE_NAME[theme];
    const start = palettesTs.indexOf(`const ${constName}: ForgePalette = {`);
    assert.ok(start > 0, `theme/palettes.ts 里找不到 ${constName}`);
    const body = palettesTs.slice(start, palettesTs.indexOf('\n};', start));
    for (const [cssName, field] of PAIRS) {
      const m = new RegExp(`\\b${field}:\\s*'([^']+)'`).exec(body);
      assert.ok(m, `${constName} 缺少字段 ${field}`);
      assert.equal(
        m[1].toLowerCase(),
        VARS[theme][cssName].toLowerCase(),
        `${theme} 主题里 ${cssName} 两处不一致：style.css 是 ${VARS[theme][cssName]}，theme/palettes.ts 是 ${m[1]}`,
      );
    }
  }
});