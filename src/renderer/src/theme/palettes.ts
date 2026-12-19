import type { GlobalThemeOverrides } from 'naive-ui';

/** 六套主题：浅色走 naive 自己的亮色主题，其余五套都在深色底上换一份调色板 */
export type ThemeName = 'dark' | 'light' | 'deep' | 'tundra' | 'dusk' | 'sand';

/** 设置页色块卡片用；顺序就是顶栏轮转的顺序。name 存的是语言键，显示时再翻 */
export const THEME_META: { key: ThemeName; name: string; hint: string; bg: string; accent: string }[] = [
  { key: 'dark', name: 'theme.dark', hint: 'theme.hint.dark', bg: '#0d0f12', accent: '#c9a24d' },
  { key: 'light', name: 'theme.light', hint: 'theme.hint.light', bg: '#f2f0eb', accent: '#9a7626' },
  { key: 'deep', name: 'theme.deep', hint: 'theme.hint.deep', bg: '#080d14', accent: '#4f9ec4' },
  { key: 'tundra', name: 'theme.tundra', hint: 'theme.hint.tundra', bg: '#0b100e', accent: '#9ab55e' },
  { key: 'dusk', name: 'theme.dusk', hint: 'theme.hint.dusk', bg: '#0e0a14', accent: '#a07fd0' },
  { key: 'sand', name: 'theme.sand', hint: 'theme.hint.sand', bg: '#12100c', accent: '#d3a95a' },
];

/**
 * Naive 的颜色变量必须给真实色值：它内部会用 seemly 的 rgba() 去推 hover / pressed / 焦点环，
 * 传 var(--panel-2) 这种字符串会直接抛 "Invalid color value"，组件拿不到 CSS 变量就整体塌成 0 尺寸。
 * 所以这里按每套调色板和 style.css 的变量一一对应，主题一换就重新算一份。
 */
export type ForgePalette = {
  bg: string;
  panel: string;
  panel2: string;
  elev: string;
  line: string;
  lineSoft: string;
  text: string;
  text2: string;
  text3: string;
  brass: string;
  brass2: string;
  /** 主按钮上的文字色：暗色下用深色字压金色底，亮色下金色更深，得换成白字 */
  onBrass: string;
  ok: string;
  warn: string;
  danger: string;
  dangerText: string;
  /** 信息色：原来 infoColor 写死 #7196b5，六套主题共用一个蓝，跟配色不搭 */
  info: string;
  /** 亮色系标记：悬停/按下要往「更深」走，深色系往「更亮」走 */
  light?: boolean;
};
/* 默认暗色：与 style.css 的 :root 一一对应（帝国军事终端色板） */
const DARK_PALETTE: ForgePalette = {
  bg: '#141516',
  panel: '#1c1e20',
  panel2: '#242729',
  elev: '#2d3133',
  line: '#353a3d',
  lineSoft: '#2a2e30',
  text: '#e5e1d8',
  text2: '#a7a69f',
  /* 辅助文字：与 style.css 的 --text-3 保持一致（原 #737875 只有 3.7:1） */
  text3: '#959896',
  brass: '#d6a34a',
  brass2: '#e6bd75',
  onBrass: '#171717',
  ok: '#6eaa78',
  warn: '#d6a34a',
  danger: '#b94b43',
  dangerText: '#e0938d',
  info: '#7196b5',
};
const LIGHT_PALETTE: ForgePalette = {
  bg: '#f2f0eb',
  panel: '#ffffff',
  panel2: '#faf9f6',
  elev: '#ffffff',
  line: '#e2ded5',
  lineSoft: '#ece8e0',
  text: '#1d1f23',
  text2: '#5c6068',
  text3: '#6a6d74',
  /* 亮色下的铜色压深：#9a7626 放白字只有 4.21:1；#87661b 白底 5.32、页面底 4.67 */
  brass: '#87661b',
  brass2: '#6d5316',
  onBrass: '#ffffff',
  ok: '#2f7a58',
  warn: '#9a6f1d',
  danger: '#a83f38',
  dangerText: '#a83f38',
  info: '#3f6f95',
  light: true,
};
/** 深海：蓝黑底 + 冰蓝强调，冷到发青的那种工业舱室 */
const DEEP_PALETTE: ForgePalette = {
  bg: '#080d14',
  panel: '#0e1620',
  panel2: '#131d29',
  elev: '#18242f',
  line: '#1e2c3a',
  lineSoft: '#16222e',
  text: '#dbe6f0',
  text2: '#93a5b8',
  text3: '#7d8d9d',
  brass: '#4f9ec4',
  brass2: '#7cc2e0',
  onBrass: '#04141d',
  ok: '#3f9c7a',
  warn: '#c9963f',
  danger: '#c4514a',
  dangerText: '#e0938d',
  info: '#5b9ec9',
};
/** 苔原：墨绿底 + 苔绿强调，像潮湿的废旧管线 */
const TUNDRA_PALETTE: ForgePalette = {
  bg: '#0b100e',
  panel: '#111815',
  panel2: '#161f1a',
  elev: '#1c2721',
  line: '#24312b',
  lineSoft: '#1a241f',
  text: '#e2e8e0',
  text2: '#9baaa0',
  text3: '#818f88',
  brass: '#9ab55e',
  brass2: '#b8d17e',
  onBrass: '#10180c',
  ok: '#4f9070',
  warn: '#c9a94f',
  danger: '#c4544a',
  dangerText: '#e0938d',
  info: '#6a9bb5',
};
/** 暮紫：紫黑底 + 紫罗兰强调，尽头是亚空间的颜色 */
const DUSK_PALETTE: ForgePalette = {
  bg: '#0e0a14',
  panel: '#16101f',
  panel2: '#1c1526',
  elev: '#241b30',
  line: '#2e2439',
  lineSoft: '#241c2e',
  text: '#e8e2f0',
  text2: '#a89db8',
  text3: '#8e849f',
  brass: '#a07fd0',
  brass2: '#c0a2e6',
  onBrass: '#14091f',
  ok: '#4f9c80',
  warn: '#c9963f',
  danger: '#c4514a',
  dangerText: '#e0938d',
  info: '#8195c9',
};
/** 暖沙：暗褐底 + 沙金强调，比默认的铜色更暖更旧 */
const SAND_PALETTE: ForgePalette = {
  bg: '#12100c',
  panel: '#1a1712',
  panel2: '#211d17',
  elev: '#2a251d',
  line: '#332d24',
  lineSoft: '#29241c',
  text: '#ece5d8',
  text2: '#b0a692',
  text3: '#948e82',
  brass: '#d3a95a',
  brass2: '#e8c684',
  onBrass: '#1a1408',
  ok: '#6d9a72',
  warn: '#d0a24f',
  danger: '#c0604f',
  dangerText: '#e89a8c',
  info: '#7d97ad',
};
export const PALETTES: Record<ThemeName, ForgePalette> = {
  dark: DARK_PALETTE,
  light: LIGHT_PALETTE,
  deep: DEEP_PALETTE,
  tundra: TUNDRA_PALETTE,
  dusk: DUSK_PALETTE,
  sand: SAND_PALETTE,
};
/** hex → rgba 字符串：危险按钮要按当前主题的红算半透明底，不能写死 */
function rgbaOf(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
/**
 * 按比例把颜色推向黑 / 白。
 * Naive 只收真实色值（不认 var()），而 hover / pressed 两档要跟每套调色板走，
 * 所以这里统一算一遍：六套主题不用各自维护三份铜色。
 */
function shadeOf(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const mix = (c: string): number => Math.round(parseInt(c, 16) * (1 - amount));
  return `#${[mix(h.slice(0, 2)), mix(h.slice(2, 4)), mix(h.slice(4, 6))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
}
function lightenOf(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const mix = (c: string): number => {
    const v = parseInt(c, 16);
    return Math.round(v + (255 - v) * amount);
  };
  return `#${[mix(h.slice(0, 2)), mix(h.slice(2, 4)), mix(h.slice(4, 6))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
}
export function buildThemeOverrides(p: ForgePalette): GlobalThemeOverrides {
  /* 主色三档：深色主题悬停提亮、按下压暗；亮色主题反过来 ——
     亮色底上的铜色已经压得很深，再提亮会掉到 4.5:1 以下，所以悬停也往深走。
     按下只压 10%：原来压 16%，暮紫按下态上的深色字只剩 4.35:1 */
  const brassHover = p.light ? shadeOf(p.brass, 0.1) : lightenOf(p.brass, 0.12);
  const brassPressed = p.light ? shadeOf(p.brass, 0.2) : shadeOf(p.brass, 0.1);
  return {
    common: {
      primaryColor: p.brass,
      primaryColorHover: brassHover,
      primaryColorPressed: brassPressed,
      primaryColorSuppl: brassHover,
      infoColor: p.info,
      successColor: p.ok,
      warningColor: p.warn,
      errorColor: p.danger,
      bodyColor: p.bg,
      cardColor: p.panel,
      modalColor: p.elev,
      popoverColor: p.elev,
      tableColor: p.panel,
      inputColor: p.panel2,
      actionColor: p.panel2,
      borderColor: p.line,
      dividerColor: p.lineSoft,
      hoverColor: p.elev,
      textColorBase: p.text,
      textColor1: p.text,
      textColor2: p.text2,
      textColor3: p.text3,
      textColorDisabled: p.text3,
      placeholderColor: p.text3,
      // 面板 5~7px、按钮 4~6px：全局取 6px，按钮再单独收到 5px
      borderRadius: '6px',
      fontSize: '13px',
    },
    Button: {
      /* 三档尺寸（UX 规范）：XS 26 表格内 / SM 30 工具栏 / MD 34 常规
       * 规范写 MD 38，但本项目工具栏和行内按钮密集，34 是既能撑起层级、
       * 又不会把 46px 的工具栏和 56px 的列表行顶掉的高度 */
      heightTiny: '26px',
      heightSmall: '30px',
      heightMedium: '34px',
      paddingTiny: '0 10px',
      paddingSmall: '0 12px',
      paddingMedium: '0 14px',
      fontSizeTiny: '12px',
      fontSizeSmall: '12.5px',
      fontSizeMedium: '13px',
      borderRadiusTiny: '5px',
      borderRadiusSmall: '5px',
      borderRadiusMedium: '5px',
      fontWeight: '500',
      /* 次要按钮：深灰底 + 明确描边，不跟主按钮抢焦点 */
      color: p.panel2,
      colorHover: p.elev,
      colorPressed: p.line,
      colorFocus: p.elev,
      textColor: p.text,
      textColorHover: p.text,
      textColorPressed: p.text,
      textColorFocus: p.text,
      border: `1px solid ${p.line}`,
      borderHover: `1px solid ${p.text3}`,
      borderPressed: `1px solid ${p.text3}`,
      borderFocus: `1px solid ${p.brass}`,
      textColorDisabled: p.text3,
      colorDisabled: p.panel2,
      borderDisabled: `1px dashed ${p.lineSoft}`,
      /* 主按钮：铜色纯底 + 深色字（亮色主题下改白字），保证 4.5:1 以上对比度 */
      textColorPrimary: p.onBrass,
      textColorPrimaryHover: p.onBrass,
      textColorPrimaryPressed: p.onBrass,
      textColorPrimaryFocus: p.onBrass,
      /* 危险按钮：半透明红底 + 主题红字，卸载这类不可逆动作要一眼区分 */
      colorError: rgbaOf(p.danger, 0.12),
      colorErrorHover: rgbaOf(p.danger, 0.2),
      colorErrorPressed: rgbaOf(p.danger, 0.22),
      colorErrorFocus: rgbaOf(p.danger, 0.2),
      colorErrorSuppl: rgbaOf(p.danger, 0.2),
      borderError: `1px solid ${p.danger}`,
      borderErrorHover: `1px solid ${p.danger}`,
      borderErrorPressed: `1px solid ${p.danger}`,
      borderErrorFocus: `1px solid ${p.danger}`,
      textColorError: p.dangerText,
      textColorErrorHover: p.dangerText,
      textColorErrorPressed: p.dangerText,
      textColorErrorFocus: p.dangerText,
    },
    Input: {
      color: p.panel2,
      colorFocus: p.panel2,
      border: `1px solid ${p.line}`,
      borderHover: `1px solid ${p.brass}`,
      borderFocus: `1px solid ${p.brass}`,
      textColor: p.text,
      placeholderColor: p.text3,
      caretColor: p.brass,
      heightMedium: '30px',
      heightSmall: '26px',
      borderRadius: '5px',
      fontSizeMedium: '13px',
      fontSizeSmall: '12px',
    },
    Select: {
      peers: {
        InternalSelection: {
          color: p.panel2,
          colorActive: p.panel2,
          border: `1px solid ${p.line}`,
          borderHover: `1px solid ${p.brass}`,
          borderActive: `1px solid ${p.brass}`,
          borderFocus: `1px solid ${p.brass}`,
          textColor: p.text,
          placeholderColor: p.text3,
          arrowColor: p.text3,
          heightMedium: '26px',
          heightSmall: '26px',
          borderRadius: '5px',
          fontSizeMedium: '12px',
          fontSizeSmall: '12px',
        },
        InternalSelectMenu: {
          color: p.elev,
          optionTextColor: p.text2,
          optionTextColorActive: p.brass,
          optionColorPending: p.panel2,
          borderRadius: '6px',
        },
      },
    },
    Checkbox: {
      color: p.panel2,
      colorChecked: p.brass,
      border: `1px solid ${p.line}`,
      borderChecked: `1px solid ${p.brass}`,
      checkMarkColor: p.onBrass,
      textColor: p.text,
      sizeMedium: '15px',
      sizeSmall: '14px',
      borderRadius: '3px',
    },
    Switch: {
      /* 滑块用近白：开关的「开/关」不能只靠轨道颜色，滑块位置 + 明暗对比才算清楚。
         不用纯白，暗色下纯白圆点太跳，会跟主按钮抢注意力。 */
      railColor: p.line,
      railColorActive: p.brass,
      buttonColor: '#d8d3c7',
      buttonBoxShadow: `0 1px 2px rgba(0, 0, 0, ${p.bg === '#f2f0eb' ? 0.18 : 0.45})`,
    },
    // 配额条：轨道要明确一个底色，默认的浅灰在暗色主题下几乎看不见
    Progress: {
      railColor: p.line,
      fillColor: p.brass,
    },
    // 行尾「⋯」下拉：naive 默认那块灰面板和这里的暗面 + 铜色高亮差得远，按项目调色板改一遍。
    // 内边距 / 圆角 / 描边交给 style.css 里的 .n-dropdown-menu 统一，这里只管颜色
    Dropdown: {
      color: p.elev,
      optionColorHover: p.panel2,
      optionColorActive: rgbaOf(p.brass, 0.16),
      optionTextColor: p.text2,
      optionTextColorHover: p.text,
      optionTextColorActive: p.brass,
      dividerColor: p.lineSoft,
      borderRadius: '6px',
      fontSizeMedium: '12.5px',
    },
    /* 弹窗：浮层比内容面板亮一档，标题与内容之间靠分隔线切开（style.css 里补） */
    Dialog: {
      color: p.elev,
      titleTextColor: p.text,
      textColor: p.text2,
      borderRadius: '7px',
      padding: '18px 20px',
      iconSize: '22px',
    },
    /* 浮层提示：小一号圆角，背景与弹窗同层 */
    Popover: {
      color: p.elev,
      textColor: p.text2,
      borderRadius: '6px',
      padding: '8px 11px',
      fontSize: '12.5px',
    },
    Tooltip: {
      color: p.elev,
      textColor: p.text,
      borderRadius: '5px',
      padding: '6px 9px',
      fontSize: '12px',
    },
    Tag: {
      color: p.panel2,
      textColor: p.text2,
      border: `1px solid ${p.line}`,
      borderRadius: '4px',
      heightSmall: '20px',
      fontSizeSmall: '11px',
    },
  };
}
