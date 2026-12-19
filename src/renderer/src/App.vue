<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import type {
  AutoLinkSummary,
  CacheCleanResult,
  CacheCleanupKind,
  CacheStatsResponse,
  DiagnoseGroup,
  DiagnoseItem,
  DiagnoseStatus,
  GameProbe,
  InstalledMod,
  InstallPreview,
  LinkCandidate,
  LinkCandidateSeed,
  LinkMiss,
  LoaderInstallResult,
  LogLine,
  ModSource,
  ModUpdateRow,
  ModDbStatus,
  ModNetDetail,
  NexusFile,
  NexusMod,
  OfflineStatus,
  OrderEntry,
  OrderIssue,
  PendingNxm,
  PendingPick,
  RuleFindings,
  RulesStatus,
  Settings,
  TrashItem,
  UpdateState,
} from './types';
import { glossaryName, shouldTranslateName, tidyNameTranslation, toQueryName } from '../../core/translateName.ts';
import { modIdFromHomepage } from '../../core/nexusLink.ts';
import { mergeNetDetail } from '../../core/netDetail.ts';
import { sortUpdateRows } from '../../core/updates.ts';
import { isReservedFolder } from '../../core/reserved.ts';
import { moveMods, type MovePosition } from '../../core/moveMods.ts';
import { OFFLINE_MODEL_BYTES, formatMb } from '../../core/offlineTranslate.ts';
import type { ExportModRow } from '../../core/export.ts';
import {
  NCheckbox,
  NConfigProvider,
  NDropdown,
  NInput,
  NPopconfirm,
  NPopover,
  NProgress,
  NRadio,
  NRadioGroup,
  NSelect,
  NSlider,
  darkTheme,
  dateEnUS,
  dateZhCN,
  enUS,
  zhCN,
  type GlobalThemeOverrides,
} from 'naive-ui';
import { useI18n } from 'vue-i18n';
import { applyLang, type LangSetting } from './i18n';
import { tToast } from './i18n/toast';
import { tLog } from './i18n/log';
import Icon from './components/Icon.vue';
import { AppBadge, AppButton, AppDialog, AppPanel, AppSwitch, AppTooltip } from './components/ui';
import type { IconName } from './components/icons';
import { changelogOf, changelogSorted, compareVersion, parseReleaseNotes, type ChangeItem, type ChangeKind, type ChangeVersion } from './data/changelog';
const { t, te, locale } = useI18n();
/**
 * 界面是不是中文。
 *
 * 模组名、作者、简介、分类这些都是从 N 网 / 本地库里搬来的原始数据，
 * 不是我们自己的界面文案：英文界面下就该老老实实显示作者写的英文原名，
 * 把「Error Tracker」换成「错误追踪器」反而看不懂。
 * 所以中文名库、简介翻译、后台名称翻译都只在中文界面下启用。
 */
const zhUi = computed(() => locale.value.toLowerCase().startsWith('zh'));
/**
 * Naive UI 自带文案（popconfirm 的确定/取消、空状态、分页、日期选择）不归 vue-i18n 管，
 * 得由 n-config-provider 的 locale 决定。不传就永远是默认的英文，
 * 表现就是「界面全中文，只有弹窗按钮写着 Yes / No」。
 */
const naiveLocale = computed(() => (zhUi.value ? zhCN : enUS));
const naiveDateLocale = computed(() => (zhUi.value ? dateZhCN : dateEnUS));
/**
 * Naive UI 的主题覆盖全部指向 style.css 里的 CSS 变量。
 * 这样明暗两套主题只维护一份配置 —— 变量值一换，组件跟着变，
 * 不用把每个颜色在两个 themeOverrides 里各写一遍。
 */
/** 六套主题：浅色走 naive 自己的亮色主题，其余五套都在深色底上换一份调色板 */
type ThemeName = 'dark' | 'light' | 'deep' | 'tundra' | 'dusk' | 'sand';
const currentTheme = computed<ThemeName>(() => (settings.value?.theme ?? 'dark') as ThemeName);
const naiveTheme = computed(() => (currentTheme.value === 'light' ? null : darkTheme));
/**
 * Naive 的颜色变量必须给真实色值：它内部会用 seemly 的 rgba() 去推 hover / pressed / 焦点环，
 * 传 var(--panel-2) 这种字符串会直接抛 "Invalid color value"，组件拿不到 CSS 变量就整体塌成 0 尺寸。
 * 所以这里按每套调色板和 style.css 的变量一一对应，主题一换就重新算一份。
 */
type ForgePalette = {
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
const PALETTES: Record<ThemeName, ForgePalette> = {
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
function buildThemeOverrides(p: ForgePalette): GlobalThemeOverrides {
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
const themeOverrides = computed<GlobalThemeOverrides>(() => buildThemeOverrides(PALETTES[currentTheme.value]));
const view = ref<'installed' | 'order' | 'browse' | 'diag' | 'translate' | 'settings'>('installed');
const settings = ref<Settings | null>(null);
const probe = ref<GameProbe | null>(null);
const mods = ref<InstalledMod[]>([]);
const issues = ref<OrderIssue[]>([]);
const entries = ref<OrderEntry[]>([]);
const selected = ref<string | null>(null);
/** 详情面板上半段（封面 + 状态）的滚动容器；换选中模组时要把它滚回顶部 */
const detailScroll = ref<HTMLElement | null>(null);
watch(selected, () => {
  // DOM 复用：不手动复位的话，切换到下一个模组还停在上一个的滚动位置，头部直接被滚没了
  nextTick(() => {
    if (detailScroll.value) detailScroll.value.scrollTop = 0;
  });
  // 换模组时把灯箱关掉，否则还停在上一个的封面上
  lightboxAnim?.cancel();
  lightboxAnim = null;
  lightboxSrc.value = null;
  lightboxLabel.value = null;
  lightboxOrigin.value = null;
});
/** 详情封面放大：存当前放大的图地址；fit 为 true 表示整图适配屏幕，点一下切成原尺寸可拖看 */
const lightboxSrc = ref<string | null>(null);
const lightboxFit = ref(true);
/** 灯箱底部显示的名字：从候选/待挑弹窗点开时没有选中模组，由调用方把这一行的名字传进来 */
const lightboxLabel = ref<string | null>(null);
/** 打开灯箱时被点的那块缩略图的位置：灯箱从它这里放大出来（emil-apple-design › 空间一致性：从触发源出发） */
type LightboxOrigin = { left: number; top: number; width: number; height: number };
const lightboxOrigin = ref<LightboxOrigin | null>(null);
const lightboxImgEl = ref<HTMLImageElement | null>(null);
let lightboxAnim: Animation | null = null;
function openLightbox(src: string | undefined, label?: string, from?: EventTarget | null): void {
  if (!src) return;
  const host = from instanceof Element ? from : document.activeElement instanceof Element ? document.activeElement : null;
  const rect = host?.getBoundingClientRect();
  lightboxOrigin.value =
    rect && rect.width > 2 && rect.height > 2
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      : null;
  lightboxSrc.value = src;
  lightboxFit.value = true;
  lightboxLabel.value = label ?? null;
}
function closeLightbox(): void {
  lightboxAnim?.cancel();
  lightboxAnim = null;
  lightboxSrc.value = null;
  lightboxLabel.value = null;
}
// 灯箱出场：从被点缩略图的位置/大小放大到屏幕中央的最终尺寸（FLIP，只动 transform/opacity，走合成层）。
// 用 Web Animations 而不是 CSS transition：中途关掉时 cancel() 即可打断，不会出现「动画抢着把图再弹回来」。
watch(lightboxSrc, async (src) => {
  if (!src) return;
  const origin = lightboxOrigin.value;
  if (!origin) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  await nextTick();
  const img = lightboxImgEl.value;
  if (!img) return;
  if (!(img.complete && img.naturalWidth > 0)) {
    // 等原图尺寸落定再量最终位置；最多等 320ms，网络慢就直接按当前位置淡入，不拖住交互
    await new Promise<void>((resolve) => {
      const done = (): void => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
      setTimeout(done, 320);
    });
  }
  if (lightboxSrc.value !== src) return;
  const box = img.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return;
  const dx = origin.left + origin.width / 2 - (box.left + box.width / 2);
  const dy = origin.top + origin.height / 2 - (box.top + box.height / 2);
  // 方形缩略图放到宽幅封面时宽高比不同：取较小比例（等比缩放），让它从缩略图那一块「长」出来且不拉变形
  const scale = Math.max(0.06, Math.min(origin.width / box.width, origin.height / box.height));
  lightboxAnim?.cancel();
  lightboxAnim = img.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.35 },
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    ],
    { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
  );
  lightboxAnim.onfinish = () => {
    lightboxAnim = null;
  };
});
const loading = ref(false);
const query = ref('');
/** 安装是两段式的：先批量体检，用户勾选确认后才逐个落盘 */
interface PendingItem extends InstallPreview {
  chosen: boolean;
}
const pending = ref<PendingItem[]>([]);
const rejectedFiles = ref<{ path: string; reason: string }[]>([]);
const addToOrder = ref(true);
const installing = ref(false);
const planning = ref(false);
const chosenCount = computed(() => pending.value.filter((p) => p.chosen).length);
const modalOpen = computed(() => planning.value || pending.value.length > 0);
const allChosen = computed(() => pending.value.filter((p) => p.canInstall).every((p) => p.chosen));
function badgeText(item: InstallPreview): string {
  if (item.kind === 'modLoader') return t('installed.tagLoader');
  if (!item.canInstall) return t('installed.tagUninstallable');
  return item.targetExists ? t('installed.tagOverwrite') : t('installed.tagInstallable');
}
function badgeClass(item: InstallPreview): 'ok' | 'warn' | 'err' {
  // DML 不是「装不了」，是「装在别处」——用 warn 色和真正的错误区分开
  if (item.kind === 'modLoader') return 'warn';
  if (!item.canInstall) return 'err';
  return item.targetExists ? 'warn' : 'ok';
}
/** Mod Loader 的安装结果：它不进 mods，装完还要打补丁，单独留一份状态给弹窗用 */
const loaderBusy = ref(false);
const loaderResult = ref<LoaderInstallResult | null>(null);
async function installModLoader(item: PendingItem): Promise<void> {
  if (loaderBusy.value || !item.archivePath) return;
  loaderBusy.value = true;
  try {
    const res = await window.api.installModLoader([item.archivePath]);
    const r = res.results?.[0] ?? null;
    if (!res.ok || !r?.ok) {
      loaderResult.value = r;
      notify(`${r?.name ?? item.archiveName}：${r?.error ?? res.message ?? '安装失败'}`, 'err', 7000);
      return;
    }
    loaderResult.value = r;
    notify(
      t('installed.okRoot', {
        name: r.name,
        n: r.written ?? 0,
        extra: r.replaced ? t('installed.okRootOver', { n: r.replaced }) : '',
      }),
      'ok',
      6500,
    );
    // 装完重探一次：诊断里「没装 DML」那一项应该自己消失
    probe.value = await window.api.probeGame();
  } catch (err) {
    notify(`安装失败：${(err as Error).message}`, 'err');
  } finally {
    loaderBusy.value = false;
  }
}
/* ---------------- 发现页 / Nexus 账号 ---------------- */
const nexus = ref<{ hasKey: boolean; account: { name: string; isPremium: boolean } | null }>({ hasKey: false, account: null });
/** 头像弹层是否展开：点「去设置里填 Key」要能自己关掉，不然挡住刚跳过去的设置页 */
const acctOpen = ref(false);
const keyInput = ref('');
const keyBusy = ref(false);
const browseSort = ref<'downloads' | 'endorsements' | 'createdAt' | 'updatedAt'>('downloads');
const browseKeyword = ref('');
const browseOffset = ref(0);
const browseTotal = ref(0);
/** 一屏 4 列 × 6 行；改动这里要同步 CSS 的列宽才不会出现半行 */
const browseCount = 24;
const browseList = ref<NexusMod[]>([]);
const browseLoading = ref(false);
const browseError = ref<string | null>(null);
const browsePage = computed(() => Math.floor(browseOffset.value / browseCount) + 1);
const browsePages = computed(() => Math.max(1, Math.ceil(browseTotal.value / browseCount)));
/** 发现页两种视图：全部（走 N 网搜索分页）/ 我的收藏（一次取回，前端过滤和排序） */
const browseMode = ref<'all' | 'tracked'>('all');
/** 已收藏的模组编号：卡片右上角那颗星的状态，也让第二趟只花一次请求 */
const trackedIds = ref<Set<number>>(new Set());
/** 收藏请求还在路上时禁用星星，避免连点打出互相打架的两个请求 */
const trackBusy = ref<number | null>(null);
/** 收藏里取不到详情的那几条（作者删了或隐藏了），列表顶部要交代一句 */
const trackedMissing = ref(0);
const trackedCount = computed(() => trackedIds.value.size);
/** 收藏模式下列表已整个取回，搜索框改成前端过滤，不打扰 N 网接口 */
const browseShown = computed(() => {
  if (browseMode.value === 'all') return browseList.value;
  const kw = browseKeyword.value.trim().toLowerCase();
  if (!kw) return browseList.value;
  return browseList.value.filter((mod) => `${mod.name} ${mod.author ?? ''} ${mod.summary ?? ''}`.toLowerCase().includes(kw));
});
/** 封面挂了就记下来，别让破损图标一直闪 */
const brokenCovers = ref<Set<number>>(new Set());
const pendingNxm = ref<PendingNxm[]>([]);
const protocolDone = ref(false);
async function loadNexusStatus() {
  nexus.value = await window.api.nexusStatus();
}
/* ---------- 顶栏账号入口 ---------- */
/** 头像里放名字首字母：没有头像图可拉，首字母加真实名字已经够认人 */
const accountInitial = computed(() => (nexus.value.account?.name ?? 'N').trim().charAt(0).toUpperCase() || 'N');
/** 未连接时的引导：直接落到设置页的「账号」分页，不再让用户自己找 */
function goAccountSettings() {
  acctOpen.value = false;
  setTab.value = 'account';
  gotoView('settings');
}
/**
 * 打开账号弹层时顺手查一次配额：数据在主进程，界面不主动拉就一直是空的。
 * 已经有数字就不重复请求，免得每点一下都消耗一次 Nexus 配额。
 */
function onAccountPopover(open: boolean) {
  if (open && nexus.value.hasKey && !quota.value && !quotaBusy.value) void loadQuota();
}
/**
 * 退出账号：只清 key 和缓存的账号名，模组、分类、翻译缓存都不动。
 * 清完把界面上的配额也一起抹掉，否则弹层里还挂着上一个账号的数字。
 */
async function logoutNexus() {
  const result = await window.api.nexusClearKey();
  if (!result.ok) {
    notify(result.message ?? '退出失败', 'err');
    return;
  }
  quota.value = null;
  quotaError.value = '';
  await loadNexusStatus();
  notify('已退出 Nexus 账号，随时可以重新填 Key');
}
/* ---------- Nexus 账号配额：数据全在主进程，界面只负责显示 ---------- */
interface QuotaInfo {
  dailyLimit: number;
  dailyRemaining: number;
  dailyReset: string;
  hourlyLimit: number;
  hourlyRemaining: number;
  hourlyReset: string;
}
const quota = ref<QuotaInfo | null>(null);
const quotaError = ref('');
const quotaBusy = ref(false);
/** 进度条画「已用」，数字写「剩余」：用户关心的是还剩多少能花 */
function usedPct(remaining: number, limit: number): number {
  if (!limit) return 0;
  return Math.min(100, Math.max(0, Math.round(((limit - remaining) / limit) * 100)));
}
function quotaStatus(remaining: number, limit: number): 'success' | 'warning' | 'error' {
  if (!limit) return 'warning';
  const left = remaining / limit;
  if (left <= 0.05) return 'error';
  if (left <= 0.2) return 'warning';
  return 'success';
}
async function loadQuota(): Promise<void> {
  quotaBusy.value = true;
  quotaError.value = '';
  try {
    const result = await window.api.nexusQuota();
    if (!result.ok) {
      quotaError.value = result.message ?? t('installed.errQuota');
      return;
    }
    quota.value = result.quota ?? null;
    if (!result.quota && result.message) quotaError.value = result.message;
    if (result.user) nexus.value = { hasKey: true, account: { name: result.user.name, isPremium: result.user.isPremium } };
  } finally {
    quotaBusy.value = false;
  }
}
/** 存 key 前先让主进程校验一次：key 不对就在这一步拦住，不要留个坏 key 让后面全 401 */
async function saveKey() {
  const key = keyInput.value.trim();
  if (!key) {
    notify('先把 API Key 粘进来', 'err');
    return;
  }
  keyBusy.value = true;
  try {
    const result = await window.api.nexusSetKey(key);
    if (!result.ok) {
      notify(result.message ?? '校验失败', 'err');
      return;
    }
    notify(
      t('installed.connectedAs', {
        name: result.user?.name,
        tier: result.user?.isPremium ? t('installed.tierPremium') : t('installed.tierFree'),
      }),
    );
    keyInput.value = '';
    await loadNexusStatus();
    // 换 key 就是换账号，收藏也得跟着换
    await loadTrackedIds();
    await loadMods();
  } finally {
    keyBusy.value = false;
  }
}
async function loadMods() {
  if (!nexus.value.hasKey) return;
  browseLoading.value = true;
  browseError.value = null;
  try {
    if (browseMode.value === 'tracked') {
      // 收藏一次全取（最多几十条），没有分页；名字封面由主进程按编号补齐
      const result = await window.api.nexusTracked(true);
      if (!result.ok) {
        browseError.value = result.message ?? t('installed.errBrowse');
        browseList.value = [];
        browseTotal.value = 0;
        return;
      }
      browseList.value = result.mods ?? [];
      browseTotal.value = browseList.value.length;
      trackedIds.value = new Set(result.ids ?? browseList.value.map((mod) => mod.id));
      trackedMissing.value = result.missing?.length ?? 0;
      browseOffset.value = 0;
      return;
    }
    const result = await window.api.nexusSearch({
      keyword: browseKeyword.value.trim(),
      sort: browseSort.value,
      offset: browseOffset.value,
      count: browseCount,
    });
    if (!result.ok) {
      browseError.value = result.message ?? t('installed.errBrowse');
      browseList.value = [];
      browseTotal.value = 0;
      return;
    }
    browseList.value = result.mods ?? [];
    browseTotal.value = result.totalCount ?? browseList.value.length;
    // 最后一页被搜空（比如换了关键词）就退回前一页，避免停在空白页
    if (browseList.value.length === 0 && browseOffset.value > 0) {
      browseOffset.value = 0;
      await loadMods();
    }
  } catch (err) {
    browseError.value = (err as Error).message;
  } finally {
    browseLoading.value = false;
  }
}
/** 只拉收藏编号（1 个请求），用来给卡片上的星星上色 */
async function loadTrackedIds() {
  if (!nexus.value.hasKey) {
    trackedIds.value = new Set();
    return;
  }
  try {
    const result = await window.api.nexusTracked(false);
    if (result.ok && result.ids) trackedIds.value = new Set(result.ids);
  } catch {
    // 星星状态拿不到不影响浏览，静默算了
  }
}
/** 切换「全部 / 我的收藏」 */
async function setBrowseMode(mode: 'all' | 'tracked') {
  if (browseMode.value === mode) return;
  browseMode.value = mode;
  browseOffset.value = 0;
  browseKeyword.value = '';
  await loadMods();
}
/**
 * 卡片上点星星：加收藏 / 取消收藏。
 * 先发请求再改本地状态——失败时界面不能显示成「已收藏」，那是在骗人。
 */
async function toggleTracked(mod: NexusMod) {
  if (trackBusy.value !== null) return;
  const on = !trackedIds.value.has(mod.id);
  trackBusy.value = mod.id;
  try {
    const result = await window.api.nexusTrack(mod.id, on);
    if (!result.ok) {
      notify(result.message ?? t('browse.trackFail'), 'err');
      return;
    }
    const next = new Set(trackedIds.value);
    if (on) next.add(mod.id);
    else next.delete(mod.id);
    trackedIds.value = next;
    // 收藏视图里取消收藏就当场从列表消失，留着一张卡反而让人以为没生效
    if (browseMode.value === 'tracked' && !on) {
      browseList.value = browseList.value.filter((item) => item.id !== mod.id);
      browseTotal.value = browseList.value.length;
    }
    notify(on ? t('browse.trackedOn', { name: zhNameOf(mod.name) }) : t('browse.trackedOff', { name: zhNameOf(mod.name) }), 'ok', 2500);
  } catch (err) {
    notify((err as Error).message, 'err');
  } finally {
    trackBusy.value = null;
  }
}
/** 换关键词必须从头开始，否则会落在不相干的位置 */
async function searchMods() {
  // 收藏视图是前端过滤，关键词一变列表就跟着变，不用再打接口
  if (browseMode.value === 'tracked') return;
  browseOffset.value = 0;
  await loadMods();
}
async function setSort(sort: 'downloads' | 'endorsements' | 'createdAt' | 'updatedAt') {
  if (browseSort.value === sort) return;
  browseSort.value = sort;
  browseOffset.value = 0;
  await loadMods();
}
async function goPage(delta: number) {
  const next = browseOffset.value + delta * browseCount;
  if (next < 0 || next >= browseTotal.value) return;
  browseOffset.value = next;
  await loadMods();
}
async function refreshNxm() {
  pendingNxm.value = await window.api.listNxm();
}
async function dropNxm(id: string) {
  await window.api.removeNxm(id);
  await refreshNxm();
}
/* ---------- nxm 请求：不带下载器，直接开文件页 ---------- */
async function downloadNxm(item: PendingNxm) {
  const result = await window.api.nxmDownload(item.id);
  notify(result.message ?? '已打开文件页', result.ok ? 'ok' : 'err');
  await refreshNxm();
}
/* ---------- 发现页卡片：版本下拉 + 下载 ---------- */
const menuMod = ref<NexusMod | null>(null);
const menuFiles = ref<NexusFile[]>([]);
const menuLoading = ref(false);
const menuError = ref<string | null>(null);
/** 历史版本（旧版/归档）默认折叠：绝大多数时候只需要最新的主文件 */
const menuExpanded = ref(false);
const menuVisible = computed(() => {
  if (menuExpanded.value) return menuFiles.value;
  const current = menuFiles.value.filter((f) => {
    const c = (f.category ?? '').toUpperCase();
    return c === 'MAIN' || c === 'OPTIONAL';
  });
  return current.length > 0 ? current : menuFiles.value;
});
const hiddenVersionCount = computed(() => menuFiles.value.length - menuVisible.value.length);
const startingFile = ref<string | null>(null);
const sources = ref<ModSource[]>([]);
/** 「mods/xxx」这种目录名 vs 模组名：去掉空格标点再比，能对上大部分手装的模组 */
function normalizeName(text: string): string {
  return text.toLowerCase().replace(/[\s_\-.'’]/g, '');
}
async function loadSources() {
  const result = await window.api.modSources();
  sources.value = result.items ?? [];
}
function installedSource(mod: NexusMod): ModSource | null {
  return sources.value.find((s) => s.modId === mod.id) ?? null;
}
/** 没有来源记录的老模组按名字猜：目录名和模组名去掉空格后相同就算装上过 */
function installedByFolder(mod: NexusMod): boolean {
  const target = normalizeName(mod.name);
  if (!target) return false;
  return mods.value.some((m) => normalizeName(m.folder) === target || normalizeName(m.name) === target);
}
function modInstalled(mod: NexusMod): boolean {
  return Boolean(installedSource(mod)) || installedByFolder(mod);
}
function fileInstalled(task: NexusFile): boolean {
  return sources.value.some((s) => s.modId === menuMod.value?.id && s.fileId === task.fileId);
}
async function openFileMenu(mod: NexusMod) {
  if (menuMod.value?.id === mod.id) {
    menuMod.value = null;
    return;
  }
  menuMod.value = mod;
  menuFiles.value = [];
  menuExpanded.value = false;
  menuError.value = null;
  menuLoading.value = true;
  try {
    const result = await window.api.nexusFiles(mod.id);
    if (menuMod.value?.id !== mod.id) return; // 用户已经点去别的卡片了
    if (!result.ok) {
      menuError.value = result.message ?? t('installed.errVersionList');
      return;
    }
    menuFiles.value = result.files ?? [];
    if (menuFiles.value.length === 0) menuError.value = t('installed.errNoFiles');
  } catch (err) {
    menuError.value = (err as Error).message;
  } finally {
    menuLoading.value = false;
  }
}
/** 没有下载器：把「文件页」交给系统浏览器，用户下完把压缩包拖进来装 */
async function startDownload(mod: NexusMod, file: NexusFile) {
  const key = `${mod.id}:${file.fileId}`;
  startingFile.value = key;
  try {
    // 直接开文件页（?tab=files&file_id=…）：落到介绍页还得让用户自己找 Files 标签
    const result = await window.api.openModFilePage(mod.id, file.fileId);
    if (result.ok) {
      notify(`已在浏览器打开「${mod.name}」的下载页，下载后把压缩包拖进本程序即可安装`);
    } else {
      notify(result.message ?? '打开下载页失败', 'err');
    }
  } catch (err) {
    notify((err as Error).message, 'err');
  } finally {
    startingFile.value = null;
  }
}
/** 离线模型状态徽标：文案跟界面语言走，core 里那份仍留给测试与日志用 */
function offlineBadgeText(status: { state: string; progress: number; bytes: number; message: string }): string {
  switch (status.state) {
    case 'ready':
      return t('translateCenter.offlineBadgeReady', { size: formatMb(status.bytes) });
    case 'downloading':
      return status.progress >= 0
        ? t('translateCenter.offlineBadgeDownloading', { n: status.progress })
        : t('translateCenter.offlineBadgePreparing');
    case 'error':
      return status.message || t('translateCenter.modelLoadFailed');
    default:
      return t('translateCenter.offlineBadgeMissing', { size: formatMb(OFFLINE_MODEL_BYTES) });
  }
}
function fileCategoryLabel(category: string | null): string {
  switch ((category ?? '').toUpperCase()) {
    case 'MAIN':
      return t('browse.catMain');
    case 'OPTIONAL':
      return t('browse.catOptional');
    case 'OLD_VERSION':
      return t('browse.catOld');
    case 'ARCHIVED':
      return t('browse.catArchived');
    default:
      return t('browse.catFile');
  }
}
/** 点空白处收起版本下拉；下拉自己和触发按钮都 stop 掉了，不会误关 */
function closeFileMenu() {
  menuMod.value = null;
}
/** 切到发现页：第一次进来才拉列表，之后靠缓存 */
async function openBrowse() {
  view.value = 'browse';
  // 卡片上的星星要先知道哪些已收藏，这一趟只要编号，很便宜
  if (nexus.value.hasKey && trackedIds.value.size === 0) await loadTrackedIds();
  if (nexus.value.hasKey && browseList.value.length === 0 && !browseLoading.value) await loadMods();
}
/** 注册 nxm:// 协议：注册后网站的「Mod manager download」才能把链接交给本程序 */
async function registerProtocol() {
  const result = await window.api.registerNxmProtocol();
  protocolDone.value = result.ok;
  notify(result.message, result.ok ? 'ok' : 'err');
}
/** 清空 nxm 待办列表 */
async function clearNxmAll() {
  await window.api.clearNxm();
  await refreshNxm();
}
/** 在系统浏览器里打开模组页 */
async function openModPage(modId: number) {
  await window.api.openModPage(modId);
}
/** 打开 N 网的 API Key 申请页 */
async function openKeyPage() {
  await window.api.openKeyPage();
}
function remainingText(item: PendingNxm): string {
  if (!item.expires) return t('browse.nxmNoExpiry');
  const left = Math.floor(item.expires - Date.now() / 1000);
  if (left <= 0) return t('browse.nxmExpired');
  if (left < 3600) return t('browse.nxmMin', { n: Math.floor(left / 60) });
  return t('browse.nxmHour', { n: Math.floor(left / 3600) });
}
function fmtCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}${t('browse.tenThousand')}`;
  return String(n);
}
function hideCover(id: number) {
  brokenCovers.value = new Set(brokenCovers.value).add(id);
}
/**
 * 右下角通知栈。
 *
 * 以前只有一条 toast，后来的会顶掉前一条 —— 批量安装 6 个模组时，前 5 条结果直接消失，
 * 用户只能看到最后一条。安装结果又确实是一条一件事（成功几个、哪个失败），
 * 所以改成「按条堆叠、各自计时消失」：成功 3 秒、错误 8 秒（要看清原因），
 * 右上角小 × 可以手动关掉。最多同时留 6 条，超过就从最旧的开始丢。
 */
interface ToastItem {
  id: number;
  text: string;
  /* ok 成功 / warn 需要留意 / err 失败 / info 中性说明（四个色调各自有图标） */
  type: 'ok' | 'warn' | 'err' | 'info';
  /** 这条一共活多久（毫秒）：进度条时长和自动消失都按它算 */
  life: number;
}
const toasts = ref<ToastItem[]>([]);
let toastSeq = 0;
/**
 * 计时器单独放，不塞进响应式对象：
 * 悬停/移开会反复改它，塞进去等于每次鼠标划过都触发一轮无关重渲染。
 */
const toastTimers = new Map<number, { timer: number; left: number; at: number }>();
function armToast(id: number, ms: number): void {
  toastTimers.set(id, { timer: window.setTimeout(() => dropToast(id), ms), left: ms, at: performance.now() });
}
function dropToast(id: number): void {
  const rec = toastTimers.get(id);
  if (rec) {
    window.clearTimeout(rec.timer);
    toastTimers.delete(id);
  }
  toasts.value = toasts.value.filter((t) => t.id !== id);
}
/* 鼠标停在某条通知上：条子读着读着突然消失最烦，这时连计时带进度条一起冻住。
   进度条是靠 CSS 的 :hover 暂停的，这里只负责把「还剩多久」算准 */
function pauseToast(id: number): void {
  const rec = toastTimers.get(id);
  if (!rec) return;
  window.clearTimeout(rec.timer);
  rec.left = Math.max(0, rec.left - (performance.now() - rec.at));
  rec.timer = 0;
}
function resumeToast(id: number): void {
  const rec = toastTimers.get(id);
  if (!rec || rec.timer) return;
  if (rec.left <= 0) {
    dropToast(id);
    return;
  }
  rec.at = performance.now();
  rec.timer = window.setTimeout(() => dropToast(id), rec.left);
}
/* ---------------- 通知中心 ----------------
 * 通知条自己会消失，但「刚才到底成没成功」这种信息过了三秒就找不回来了。
 * 标题栏留一个铃铛，按时间倒序列出本次运行的所有提示，关掉条子也还在。
 */
interface NoticeItem {
  id: number;
  text: string;
  type: ToastItem['type'];
  /** 弹出的时刻（毫秒时间戳），面板里按它排序和显示时间 */
  at: number;
  read: boolean;
}
const notices = ref<NoticeItem[]>([]);
const noticesOpen = ref(false);
const unreadCount = computed(() => notices.value.filter((n) => !n.read).length);
function openNotices(show: boolean): void {
  noticesOpen.value = show;
  // 打开即视为已读，铃铛上的红点只提示「你又错过了几条」
  if (show && unreadCount.value > 0) notices.value = notices.value.map((n) => ({ ...n, read: true }));
}
function clearNotices(): void {
  notices.value = [];
}
function noticeTime(at: number): string {
  const d = new Date(at);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
/**
 * 通知里的关键字高亮：调用方用 **关键字** 标出来，这里切成小段渲染。
 * 长句里夹着模组名、依赖名时，光靠读一长串文字很难一眼挑出重点，
 * 而全部加粗等于没加粗 —— 只标真正要用户去找的那几个词。
 * 不用 v-html：模组名、目录名都是外部数据，拼 HTML 既不安全也没必要。
 */
function toastParts(text: string): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), hit: false });
    out.push({ text: m[1], hit: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), hit: false });
  return out.length > 0 ? out : [{ text, hit: false }];
}
function notify(text: string, type: 'ok' | 'warn' | 'err' | 'info' = 'ok', ms?: number): void {
  const id = ++toastSeq;
  // 提示语在调用点写的还是中文（一百多处，逐句改 key 得不偿失），
  // 英文环境在这里按词典整句翻一次；查不到就保持原样。
  const shown = tToast(text, locale.value);
  const life = ms ?? (type === 'err' ? 8000 : 3000);
  // 同时最多留 6 条，超过就从最旧的丢；被挤掉的连计时器一起收走
  for (const old of toasts.value.slice(0, Math.max(0, toasts.value.length - 5))) dropToast(old.id);
  toasts.value = [...toasts.value, { id, text: shown, type, life }];
  armToast(id, life);
  notices.value = [{ id, text: shown, type, at: Date.now(), read: noticesOpen.value }, ...notices.value].slice(0, 200);
}
/* ---------------- 已安装页：筛选与排序 ----------------
 * 筛选和排序都在 `filtered` 这一处生效，列表和卡片共用同一份结果，
 * 不会出现「列表看着少了几个、卡片还是全的」这种两套账。
 * 选择记在 localStorage，重开还是上次看的样子。
 */
/** issues 里的 name 存的就是 mods 下的目录名，按小写索引，命中即「有问题」 */
const problemFolders = computed(() => {
  const set = new Set<string>();
  for (const issue of issues.value) {
    if (issue.level === 'error') set.add(issue.name.toLowerCase());
  }
  return set;
});
function hasProblem(folder: string): boolean {
  return problemFolders.value.has(folder.toLowerCase());
}
/* 详情面板要能回答「它为什么算有问题」。
 * 「有问题」这个筛选只看 error 级：重复行、登记的目录不在磁盘、依赖没装/没启用、
 * 排序不符合依赖、没登记进顺序文件 —— 和「有没有填 N 网链接」无关（链接只影响能否查更新）。
 * 之前用户看到填了链接的模组还挂着红字，以为是链接没生效，所以这里把原因直接摊开。 */
const issueMap = computed(() => {
  const map = new Map<string, OrderIssue[]>();
  for (const issue of issues.value) {
    if (issue.level !== 'error') continue;
    const key = issue.name.toLowerCase();
    const list = map.get(key);
    if (list) list.push(issue);
    else map.set(key, [issue]);
  }
  return map;
});
function issuesOfMod(folder: string): OrderIssue[] {
  return issueMap.value.get(folder.toLowerCase()) ?? [];
}
/** 详情里「去修」跳到哪一页：依赖问题去依赖页，其余（重复/缺目录/未登记）去加载顺序页 */
/**
 * 「有问题」后面那个「去修」按钮该跳哪页。
 * 依赖页已经删掉：依赖/顺序相关的错误现在都在「加载顺序」页里处理（右栏问题列表 + 一键修复），
 * 所以这里恒返回 order，保留函数是为了让调用处不用改逻辑。
 */
function fixPageOf(_folder: string): 'order' {
  return 'order';
}
function gotoTab(page: 'order'): void {
  view.value = page;
}
type ModFilterKey = 'all' | 'enabled' | 'disabled' | 'update' | 'problem' | 'unlinked' | 'markedLink' | 'unlisted';
const MOD_FILTERS: { key: ModFilterKey; label: string }[] = [
  { key: 'all', label: 'installed.filterAll' },
  { key: 'enabled', label: 'installed.filterEnabled' },
  { key: 'disabled', label: 'installed.filterDisabled' },
  { key: 'update', label: 'installed.filterUpdatable' },
  { key: 'problem', label: 'installed.filterProblem' },
  // 「未关联」= 查更新时被跳过的那批：N 网上找不到它对应哪个模组，填个编号就能查
  { key: 'unlinked', label: 'installed.filterUnlinked' },
  // 「手动标记」= 用户手填或改过 N 网编号的；装完自动补全的不算
  { key: 'markedLink', label: 'installed.filterManualLink' },
  { key: 'unlisted', label: 'installed.filterUnregistered' },
];
type ModSortKey = 'name' | 'version' | 'author' | 'order' | 'size';
const MOD_SORTS: { key: ModSortKey; label: string }[] = [
  { key: 'name', label: 'installed.sortNameShort' },
  { key: 'version', label: 'installed.sortVersion' },
  { key: 'author', label: 'installed.sortAuthor' },
  { key: 'order', label: 'installed.sortOrder' },
  { key: 'size', label: 'installed.sortSizeShort' },
];
/** 存的可能是旧版本留下的脏值，认不出来的当没设过，不要因此白屏 */
function pickStored<T extends string>(key: string, allowed: Set<string>, fallback: T): T {
  const raw = localStorage.getItem(key);
  return raw !== null && allowed.has(raw) ? (raw as T) : fallback;
}
const modFilter = ref<ModFilterKey>(
  pickStored('forge:modFilter', new Set(MOD_FILTERS.map((f) => f.key)), 'all'),
);
const modAuthor = ref<string>(localStorage.getItem('forge:modAuthor') ?? '');
const storedSort = localStorage.getItem('forge:sortKey') ?? '';
const sortKey = ref<ModSortKey | null>(
  MOD_SORTS.some((s) => s.key === storedSort) ? (storedSort as ModSortKey) : null,
);
const sortDir = ref<'asc' | 'desc'>(localStorage.getItem('forge:sortDir') === 'desc' ? 'desc' : 'asc');
watch([modFilter, modAuthor, sortKey, sortDir], () => {
  localStorage.setItem('forge:modFilter', modFilter.value);
  localStorage.setItem('forge:modAuthor', modAuthor.value);
  localStorage.setItem('forge:sortKey', sortKey.value ?? '');
  localStorage.setItem('forge:sortDir', sortDir.value);
});
/** 作者列里显示「—」的那种，筛选时归到「未标注」，不然它是一堆空字符串没人能选 */
function authorOf(mod: InstalledMod): string {
  const raw = (mod.author ?? '').trim();
  return raw === '' || raw === '—' ? t('installed.authorUnmarked') : raw;
}
const authorOptions = computed(() => {
  const set = new Set<string>();
  for (const mod of ownedMods.value) set.add(authorOf(mod));
  return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
});
/** 作者下拉的选项；n-select 要 { label, value } 结构，空串表示「全部作者」 */
const authorSelectOptions = computed(() => [
  { label: t('installed.allAuthors'), value: '' },
  ...authorOptions.value.map((a) => ({ label: a, value: a })),
]);
/** 排序下拉的选项；空串表示保持目录原顺序 */
const sortSelectOptions = computed(() => [
  { label: t('installed.sortFolder'), value: '' },
  ...MOD_SORTS.map((s) => ({ label: t(s.label), value: s.key })),
]);
function matchModFilter(mod: InstalledMod): boolean {
  switch (modFilter.value) {
    case 'enabled':
      return mod.enabled;
    case 'disabled':
      return !mod.enabled;
    case 'update':
      return updateOf(mod.folder)?.kind === 'update';
    case 'problem':
      return hasProblem(mod.folder);
    case 'unlinked':
      return isUnlinked(mod.folder);
    case 'markedLink':
      return isMarkedLink(mod.folder);
    case 'unlisted':
      return mod.orderIndex === null;
    default:
      return true;
  }
}
/** 每个筛选项能命中的数量直接标在按钮上，免得点进去才发现是空的 */
const filterCounts = computed<Record<ModFilterKey, number>>(() => {
  const counts: Record<ModFilterKey, number> = {
    all: 0,
    enabled: 0,
    disabled: 0,
    update: 0,
    problem: 0,
    unlinked: 0,
    markedLink: 0,
    unlisted: 0,
  };
  for (const mod of ownedMods.value) {
    counts.all += 1;
    if (mod.enabled) counts.enabled += 1;
    else counts.disabled += 1;
    if (updateOf(mod.folder)?.kind === 'update') counts.update += 1;
    if (hasProblem(mod.folder)) counts.problem += 1;
    if (isUnlinked(mod.folder)) counts.unlinked += 1;
    if (isMarkedLink(mod.folder)) counts.markedLink += 1;
    if (mod.orderIndex === null) counts.unlisted += 1;
  }
  return counts;
});
const hasActiveFilter = computed(
  () => modFilter.value !== 'all' || modAuthor.value !== '' || tagFilter.value !== 'all' || sortKey.value !== null,
);
/** 版本号拆成数字段比：26.12.09.1 要排在 26.12.8 后面，按字符串比会反过来 */
function versionChunks(version: string | null): number[] {
  return (version ?? '')
    .split(/[^\d]+/)
    .filter((part) => part !== '')
    .map((part) => Number.parseInt(part, 10));
}
function compareMods(a: InstalledMod, b: InstalledMod): number {
  const key = sortKey.value;
  if (!key) return 0;
  const dir = sortDir.value === 'asc' ? 1 : -1;
  if (key === 'order') {
    // 没登记的不参与比大小，永远沉底：否则降序时它会窜到最前面
    if (a.orderIndex === null && b.orderIndex === null) return 0;
    if (a.orderIndex === null) return 1;
    if (b.orderIndex === null) return -1;
    return dir * (a.orderIndex - b.orderIndex);
  }
  if (key === 'size') return dir * (a.bytes - b.bytes);
  if (key === 'author') {
    const av = (a.author ?? '').trim();
    const bv = (b.author ?? '').trim();
    if (av === '' && bv !== '') return 1;
    if (av !== '' && bv === '') return -1;
    return dir * av.localeCompare(bv, 'zh-Hans-CN');
  }
  if (key === 'version') {
    // 没版本号的沉底：当 0 处理会让它们占满第一屏，看着像排序坏了
    const aHas = (a.version ?? '').trim() !== '';
    const bHas = (b.version ?? '').trim() !== '';
    if (!aHas && bHas) return 1;
    if (aHas && !bHas) return -1;
    if (!aHas && !bHas) return 0;
    const av = versionChunks(a.version);
    const bv = versionChunks(b.version);
    for (let i = 0; i < Math.max(av.length, bv.length); i += 1) {
      const x = av[i] ?? -1;
      const y = bv[i] ?? -1;
      if (x !== y) return dir * (x - y);
    }
    return 0;
  }
  // 名称按界面上看到的中文名排，不是按文件夹名
  const an = zhNameOf(a.name) || a.name;
  const bn = zhNameOf(b.name) || b.name;
  return dir * an.localeCompare(bn, 'zh-Hans-CN');
}
/** 三态：升序 → 降序 → 回到目录自然顺序，不用再去找「重置」 */
function toggleSort(key: ModSortKey): void {
  if (sortKey.value !== key) {
    sortKey.value = key;
    sortDir.value = 'asc';
    return;
  }
  if (sortDir.value === 'asc') {
    sortDir.value = 'desc';
    return;
  }
  sortKey.value = null;
  sortDir.value = 'asc';
}
/** 表头的排序指示：未选中是双箭头，选中后是单箭头。模板里换成图标渲染 */
function sortMark(key: ModSortKey): IconName {
  if (sortKey.value !== key) return 'order';
  return sortDir.value === 'asc' ? 'chevron-up' : 'chevron-down';
}
/** 下拉和表头读写同一份状态，两个入口永远一致 */
const sortSelect = computed<ModSortKey | ''>({
  get: () => sortKey.value ?? '',
  set: (value) => {
    sortKey.value = value === '' ? null : value;
    if (value !== '') sortDir.value = 'asc';
  },
});
function flipSortDir(): void {
  if (!sortKey.value) return;
  sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
}
function resetFilters(): void {
  modFilter.value = 'all';
  modAuthor.value = '';
  tagFilter.value = 'all';
  sortKey.value = null;
  sortDir.value = 'asc';
}
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  // 从 dmf / base 之外开始：这两个是必备框架与游戏自带数据，不作为模组展示
  let list = ownedMods.value;
  if (modFilter.value !== 'all') list = list.filter(matchModFilter);
  if (modAuthor.value !== '') list = list.filter((mod) => authorOf(mod) === modAuthor.value);
  // 分类筛选：'none' 是「还没打标的」，其余按标签名精确比
  if (tagFilter.value !== 'all') {
    list = list.filter((mod) => {
      const tags = modTags.value[mod.folder] ?? [];
      return tagFilter.value === 'none' ? tags.length === 0 : tags.includes(tagFilter.value);
    });
  }
  if (q) {
    list = list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.folder.toLowerCase().includes(q) ||
        (m.author ?? '').toLowerCase().includes(q) ||
        // 列表上显示的是中文名，搜索必须也能按中文名命中，否则用户看着「真实等级」却搜不到
        zhNameOf(m.name).toLowerCase().includes(q),
    );
  }
  // 排序必须在新数组上做：mods.value 是响应式源数据，原地 sort 会把它一起搅乱
  if (sortKey.value) list = [...list].sort(compareMods);
  return list;
});
const selectedMod = computed(() => mods.value.find((m) => m.folder === selected.value) ?? null);
/* ---------------- 列表的浮动滚动条 ----------------
 * 原生纵向滚动条要占 12px 宽的槽，行底色就铺不到最右边，选中 / 悬停时会缺一块。
 * 这里把原生条宽度归零，自己画一根不占位置的浮动条：位置和长度按 scrollTop 换算，
 * 鼠标进列表、滚动或拖动时露出来，停下 0.9 秒自己淡出。
 */
const tbodyEl = ref<HTMLElement | null>(null);
/**
 * 浮动滚动条走命令式 DOM 操作，不进响应式。
 * 以前每次 scroll 都改一个 ref，Scroll 一帧触发一次整页（110 行）重渲染，
 * 实测滚十次要 600ms+；现在只改这一根条的 style 和 class，Vue 一点活都不用干。
 */
const tbodySbEl = ref<HTMLElement | null>(null);
let sbIdleTimer = 0;
let sbDragging = false;
let sbDragStart = { y: 0, top: 0 };
function tableSbMetrics(): { view: number; total: number; height: number; track: number } | null {
  const el = tbodyEl.value;
  if (!el) return null;
  const view = el.clientHeight;
  const total = el.scrollHeight;
  if (view <= 0 || total <= view + 1) return null;
  const height = Math.max(30, Math.round((view / total) * view));
  return { view, total, height, track: view - height };
}
function syncTableSb(): void {
  const el = tbodyEl.value;
  const sb = tbodySbEl.value;
  if (!sb) return;
  const m = tableSbMetrics();
  if (!el || !m) {
    sb.classList.remove('on', 'dragging');
    return;
  }
  const progress = el.scrollTop / (m.total - m.view);
  sb.style.top = `${el.offsetTop + Math.round(progress * m.track)}px`;
  sb.style.height = `${m.height}px`;
}
function pokeTableSb(): void {
  syncTableSb();
  const sb = tbodySbEl.value;
  if (!sb || !tableSbMetrics()) return;
  sb.classList.add('on');
  window.clearTimeout(sbIdleTimer);
  sbIdleTimer = window.setTimeout(() => {
    if (!sbDragging) tbodySbEl.value?.classList.remove('on');
  }, 900);
}
function startSbDrag(event: PointerEvent): void {
  const el = tbodyEl.value;
  if (!el) return;
  sbDragging = true;
  tbodySbEl.value?.classList.add('on', 'dragging');
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  sbDragStart = { y: event.clientY, top: el.scrollTop };
  event.preventDefault();
}
function onSbDrag(event: PointerEvent): void {
  if (!sbDragging) return;
  const el = tbodyEl.value;
  const m = tableSbMetrics();
  if (!el || !m || m.track <= 0) return;
  el.scrollTop = sbDragStart.top + ((event.clientY - sbDragStart.y) / m.track) * (m.total - m.view);
  syncTableSb();
}
function endSbDrag(): void {
  if (!sbDragging) return;
  sbDragging = false;
  tbodySbEl.value?.classList.remove('dragging');
  pokeTableSb();
}
// 行数一变长度就得重算；窗口 / 面板 / 缩放引起的高度变化交给 ResizeObserver（见 onMounted）
let sbResizeObserver: ResizeObserver | null = null;
const orderMods = computed(() => entries.value.filter((e) => e.kind === 'mod'));
const errorCount = computed(() => issues.value.filter((i) => i.level === 'error').length);
/**
 * 必备框架与游戏自带数据目录。
 *
 * 所有模组都跑在 Darktide Mod Loader（DML）和 Darktide Mod Framework（DMF）上，
 * 把 dmf / base 当成普通模组列出来只会让列表多两行噪音 —— 它们的启停、卸载本来也不该由用户随手点。
 * 这里从「已安装」里隐掉，但顶部单独体检：缺哪个就挂一条提示，给 N 网下载入口。
 */
const CORE_FOLDERS = new Set(['dmf', 'base']);
function isCoreFolder(folder: string): boolean {
  return CORE_FOLDERS.has(folder.toLowerCase());
}
/** 已安装页真正列出来的模组（去掉 dmf / base） */
const ownedMods = computed(() => mods.value.filter((m) => !isCoreFolder(m.folder)));
/** 必备框架体检：DML 在游戏根目录，DMF 在 mods/dmf，两者都不是可随意启停的模组 */
const missingFrameworks = computed(() => {
  const p = probe.value;
  if (!p?.ok) return [];
  const gaps: { key: string; name: string; modId: number; where: string; why: string }[] = [];
  if (!p.hasDml) {
    gaps.push({
      key: 'dml',
      name: 'Darktide Mod Loader（DML）',
      modId: 19,
      where: 'installed.frameWhereRoot',
      why: 'installed.frameWhyDml',
    });
  }
  if (!p.hasDmf) {
    gaps.push({
      key: 'dmf',
      name: 'Darktide Mod Framework（DMF）',
      modId: 8,
      where: 'installed.frameWhereMods',
      why: 'installed.frameWhyDmf',
    });
  }
  return gaps;
});
const enabledCount = computed(() => ownedMods.value.filter((m) => m.enabled).length);
/* ---------------- 模组更新 ---------------- */
/**
 * 更新检查的结果按目录名索引。
 * 不自动重查：装在 mods 里的东西不会自己变，只有用户动手装了新版才需要重新问 N 网 ——
 * 也正因如此，安装 / 自动安装 / 升级成功后必须主动触发一次（见 checkUpdates 的 folders 参数）。
 */
const updateRows = ref<ModUpdateRow[]>([]);
const updateBusy = ref(false);
/** 更新检查的实时进度：主进程每问完一个模组推一次 */
const updateProgress = ref<{ done: number; total: number; label: string } | null>(null);
/** 这一轮是启动后的静默检查：跑着的时候不点亮顶栏指示器，免得刚打开就闪一下 */
const updateSilent = ref(false);
const updateCheckedAt = ref<number | null>(null);
/** 上一次检查的一句说明（比如「N 个模组没有来源记录，查不了」） */
const updateNote = ref<string | null>(null);
/**
 * 装完那一刻正好有一轮检查在跑，这几个目录的重查就排到这里，等那轮结束再补上。
 * 不排的话，这轮检查用的还是安装前的磁盘状态，结论会把刚装好的模组又标成「可更新」。
 */
const pendingRecheck = new Set<string>();
let updateTimer: number | undefined;
let rulesAutoTimer: number | undefined;
let rulesAutoInterval: number | undefined;
const updateMap = computed(() => new Map(updateRows.value.map((row) => [row.folder, row])));
const pendingUpdateCount = computed(() => updateRows.value.filter((row) => row.kind === 'update').length);
/**
 * 这一步查不了的模组（目录名，小写）：info.json 没写 N 网主页、也没有安装记录或手填编号。
 *
 * 之前主进程只回一个数量，界面只能说「另有 2 个查不了」，用户抬头看表格却全是「—」，
 * 分不清哪两行是这种情况 —— 那和没提示差别不大。这里把目录名留下，
 * 列表里给它们挂一个「未关联」小标，筛选里也能一键只看这几条。
 */
const unlinkedFolders = ref<Set<string>>(new Set());
function isUnlinked(folder: string): boolean {
  return unlinkedFolders.value.has(folder.toLowerCase());
}
function updateOf(folder: string): ModUpdateRow | null {
  return updateMap.value.get(folder) ?? null;
}
/**
 * 版本列那个小标的文案。
 *
 * 判断用的是「装的时候记下来的版本」，表格显示的是模组内部声明的版本 —— 两者可能不一样
 * （作者改了 info.json 的 version、或者用户手动改过）。这时若直接写 `1.0.0 ↑ 1.0.0`
 * 会像在说「1.0.0 有新版 1.0.0」，所以相同时只说「新版」，具体号留在 tooltip 里。
 */
function updateChip(mod: InstalledMod): string {
  const row = updateOf(mod.folder);
  if (!row?.latest || row.latest === mod.version) return t('installed.updateChipNew');
  return `↑ ${row.latest}`;
}
/** 安装记录里的版本与模组内部声明的版本不一致时，要在详情里解释清楚，否则用户对不上账 */
function recordVersionOf(folder: string): string | null {
  const row = updateOf(folder);
  if (!row?.version) return null;
  const mod = mods.value.find((item) => item.folder === folder);
  return mod && mod.version === row.version ? null : row.version;
}
/**
 * 「为什么查不出结论」那句话。
 *
 * 主进程只给原因码（core 不认语言），句子在这里按当前语言拼，
 * 这样英文界面不会冒出半句中文。
 */
function updateNoteOf(folder: string): string {
  const row = updateOf(folder);
  if (!row) return t('installed.detail.unknownState');
  if (row.noteCode === 'missingOnNexus') return t('installed.updateNote.missingOnNexus');
  if (row.noteCode === 'noLocalVersion') return t('installed.updateNote.noLocalVersion', { v: row.latest ?? '—' });
  return t('installed.detail.unknownState');
}
/**
 * 查一遍更新。silent 为真时不动提示条 —— 启动后那次静默检查只点亮角标，不要弹窗打扰。
 *
 * folders 只在「刚装完 / 刚升级完」时传：只问这几条，问完合并回原列表。
 * 为什么不做全量：装 5 个包就重问 38 个模组，既慢又浪费 N 网的请求配额。
 *
 * 注意：silent 只是「这一次要不要吵」，真正决定结束报不报的是 updateSilent 这个状态。
 * 用户在静默检查跑到一半时点了按钮，状态会被揭成可见，于是结束照样报结果；
 * 只看参数的话，那次点击就只能白点。
 */
async function checkUpdates(silent = false, folders?: string[]): Promise<void> {
  const only = folders?.filter(Boolean) ?? [];
  const partial = only.length > 0;
  if (updateBusy.value) {
    // 启动后那次静默检查还没跑完时用户点了按钮：不能静默吞掉，否则就是「点了没反应」。
    // 把这一轮揭成可见的，进度和结果都照常提示。
    if (!silent && updateSilent.value) {
      updateSilent.value = false;
      notify('正在检查了，稍等…', 'ok', 2200);
    }
    // 装完的局部重查撞上正在跑的全量检查：记下来，等这轮结束再补查，
    // 否则这个模组会一直挂着「可更新」（它现在的版本已经是新的了）。
    if (partial) for (const folder of only) pendingRecheck.add(folder);
    return;
  }
  updateBusy.value = true;
  updateProgress.value = null;
  // 装完顺手核对也是「不用打扰」的那种：结果已经在安装成功的 toast 里说过了。
  // 注意 partial 本身不再是静默的理由 —— 用户在批量条上主动点「检查这几个」时，
  // 传的正是 partial + silent=false，结果必须报出来，否则点了像没反应。
  updateSilent.value = silent;
  try {
    const result = await window.api.checkModUpdates(partial ? only : undefined);
    const rows = result.rows ?? [];
    if (partial) {
      /**
       * 局部结果只覆盖它自己那几行，其他模组的旧结论原样留着。
       * 直接替换会让「可更新 N」瞬间清零再跳回来，看起来像在抽风。
       */
      const merged = new Map(updateRows.value.map((row) => [row.folder, row]));
      for (const row of rows) merged.set(row.folder, row);
      // 重排一次，否则刚升级完的那条还挂在「有新版」的位置上，看着像没生效
      updateRows.value = sortUpdateRows([...merged.values()]);
    } else {
      updateRows.value = rows;
    }
    /**
     * 「哪些查不了」跟着结果走：
     * 全量检查是整份重算，直接替换；局部重查只对点名的这几个负责 ——
     * 查到了就从集合里摘掉（用户可能刚填了编号），被跳过则加进去，其余模组的结论不动。
     */
    const skippedSet = new Set((result.skippedFolders ?? []).map((folder) => folder.toLowerCase()));
    if (partial) {
      const next = new Set(unlinkedFolders.value);
      for (const row of rows) next.delete(row.folder.toLowerCase());
      for (const folder of skippedSet) next.add(folder);
      unlinkedFolders.value = next;
    } else {
      unlinkedFolders.value = skippedSet;
    }
    /**
     * 「上次查过多久」「上次那句说明」只在全量检查时更新：
     * 局部重查只问了刚装的那一两个，用它盖掉这两项会让顶栏显示成
     * 「刚刚查过」（其实整份列表好久没查）或者「这几个模组没有 N 网链接」这种局部结论。
     */
    if (!partial) {
      updateCheckedAt.value = result.checkedAt ?? Date.now();
      updateNote.value = result.message ?? null;
    }
    if (!result.ok) {
      if (!updateSilent.value) notify(result.message ?? '检查更新失败', 'err');
      return;
    }
    if (updateSilent.value) return;
    const count = pendingUpdateCount.value;
    const skipped = result.skipped ?? 0;
    const failed = result.failed ?? 0;
    const checked = result.rows?.length ?? 0;
    // 局部检查只问了几条，说「已查 38 个」会误导；数量按这次真正问到的算
    const fresh = partial ? rows.filter((row) => row.kind === 'update').length : count;
    // 前缀随语言变：英文是「3 selected, 」「38 checked: 」，中文保持原句读起来才顺
    const scope = partial
      ? t('installed.scopeSelected', { n: checked })
      : t('installed.scopeChecked', { n: checked });
    // 检查跑了一两秒，用户可能正看着顶栏的进度；结果多留 2 秒，别刚回神就没了
    if (fresh > 0) notify(t('installed.updNewFound', { scope, n: fresh }), 'ok', 5000);
    else if (skipped > 0) {
      /**
       * 点名到具体几个模组：只说「另有 2 个查不了」的话，表格里那两行和「还没查过」
       * 长得一模一样（都是「—」），用户只能自己一个个点开猜。
       * 名字太多时留个「等 N 个」，完整清单靠列表里的「未关联」筛选看。
       */
      const sep = locale.value === 'zh' ? '、' : ', ';
      const names = (result.skippedFolders ?? []).slice(0, 3).join(sep);
      const more = skipped > 3 ? t('installed.etcN', { n: skipped }) : names;
      notify(t('installed.updAllLatestSkip', { n: skipped, names: more }), 'ok', 6500);
    } else if (failed > 0) notify(t('installed.updNoVersion', { n: checked }), 'ok', 5000);
    else notify(t('installed.updAllLatest', { scope }), 'ok', 4000);
  } catch (err) {
    if (!updateSilent.value) notify((err as Error).message, 'err');
  } finally {
    updateBusy.value = false;
    updateProgress.value = null;
    updateSilent.value = false;
    // 排队等着的局部重查：这一轮已经结束，下一帧补上（setTimeout 是为了先让出当前调用栈）
    if (pendingRecheck.size > 0) {
      const queued = [...pendingRecheck];
      pendingRecheck.clear();
      window.setTimeout(() => void checkUpdates(true, queued), 0);
    }
  }
}
/**
 * 把上次全量检查的结果铺回来（issue #2 第 3 条）。
 *
 * 以前「未关联」「可更新」只活在内存里：关掉再开全是 0，必须手点一次检查才回来，
 * 而启动自动检查默认是关的（一次检查按模组数烧配额）。这两样都是已经算过的结论，
 * 主进程落了一份快照在 userData/update-cache.json，这里启动就读回来。
 *
 * 只铺一次：已经有实时结果时不要用旧快照盖掉新结论。
 */
async function hydrateUpdateCache(): Promise<void> {
  if (updateRows.value.length > 0 || updateBusy.value) return;
  try {
    const result = await window.api.readUpdateCache();
    if (!result.ok || !result.cache) return;
    // 读快照是异步的，等它回来时可能已经手点过检查了，再确认一次别把新结果顶掉
    if (updateRows.value.length > 0 || updateBusy.value) return;
    updateRows.value = sortUpdateRows(result.cache.rows);
    /**
     * 未关联名单如果本地已经算出来了（refreshLocalUnlinked），就留着本地那份：
     * 它跟当前磁盘一致，而快照可能记着已经卸载掉的目录。
     */
    if (unlinkedFolders.value.size === 0) {
      unlinkedFolders.value = new Set(result.cache.skippedFolders.map((folder) => folder.toLowerCase()));
    }
    updateCheckedAt.value = result.cache.checkedAt;
    updateNote.value = result.cache.message;
  } catch {
    // 读不出来当没缓存，不影响其它功能
  }
}
/**
 * 「哪些模组没关联 N 网」纯本地就能算：扫完盘问一次主进程，未关联标记和筛选计数立刻有数，
 * 不必等联网检查、也不必等用户手点（issue #2 第 3 条）。判定规则与检查更新完全一致。
 */
async function refreshLocalUnlinked(): Promise<void> {
  try {
    const result = await window.api.localUpdateScan();
    if (!result.ok) return;
    unlinkedFolders.value = new Set(result.unlinked.map((folder) => folder.toLowerCase()));
  } catch {
    // 算不出来保持现状
  }
}
/**
 * 只查勾选的这几个（批量条上的入口）。
 *
 * 和工具栏那个「检查更新」不是同一件事：那个永远查全部，这个永远查选中，
 * 作用域各自固定 —— 不做「有选中就自动只查选中」的隐式切换，
 * 否则带着残留勾选点按钮，以为查了 38 个其实只查了 3 个，配额和结论都错。
 */
async function checkPickedUpdates(): Promise<void> {
  const folders = [...pickedValid.value];
  if (folders.length === 0) return;
  await checkUpdates(false, folders);
}
/**
 * 全局「正在进行」指示器：把各个页面已有的 busy 状态汇总成一句话放在顶栏。
 * 为什么要汇总而不各页面各写一套：这些操作短的几百毫秒、长的十几秒，
 * 用户点了按钮之后如果只能盯着按钮文字变化，很容易以为没点上又点一次。
 */
const activeTask = computed(() => {
  // 启动后的静默检查不点亮指示器：刚打开就闪一条「检查更新」会让人以为出事了。
// 用条件而不是提前 return，是为了别把同时进行的扫描给挡住。
  if (updateBusy.value && !updateSilent.value) {
    const p = updateProgress.value;
    return p
      ? t('installed.status.checking', { done: p.done, total: p.total })
      : t('installed.status.checkingShort');
  }
  if (loading.value) return t('installed.status.scanning');
  if (installing.value) return t('installed.status.installing');
  if (rowBusy.value) return t('installed.status.writingOrder');
  if (browseLoading.value) return t('installed.status.readingBrowse');
  if (diagBusy.value) return t('installed.status.diagnosing');
  if (bulkBusy.value) return t('installed.status.bulk');
  if (sortBusy.value) return t('installed.status.sorting');
  if (trashBusy.value) return t('installed.status.trash');
  if (dragBusy.value) return t('installed.status.dragOrder');
  if (menuLoading.value) return t('installed.status.readingFiles');
  return null;
});
/** 指示器的第二行（悬停提示）：当前在查哪个模组 */
const activeTaskHint = computed(() => {
  if (updateProgress.value) return t('installed.status.asking', { label: updateProgress.value.label });
  return activeTask.value ?? '';
});
/**
 * 升级到 N 网主文件的最新版。
 * 主进程只把该模组的文件页交给系统浏览器，下完由用户把压缩包拖进来安装。
 */
async function applyUpdate(mod: InstalledMod): Promise<void> {
  const result = await window.api.applyModUpdate(mod.folder);
  if (!result.ok) {
    notify(result.message ?? '升级失败', 'err');
    return;
  }
  notify(result.message ?? '已经开始下载');
}
/* ---------------- 回收站 ---------------- */
const trashItems = ref<TrashItem[]>([]);
const trashBytes = ref(0);
const trashDirPath = ref('');
const trashBusy = ref(false);
/** 两段确认的状态：null 表示没在确认，'all' 表示全部清空，否则是某个目录名 */
const trashConfirm = ref<string | null>(null);
async function loadTrash(): Promise<void> {
  trashBusy.value = true;
  try {
    const result = await window.api.trashList();
    trashItems.value = result.items ?? [];
    trashBytes.value = result.bytes ?? 0;
    trashDirPath.value = result.dir ?? '';
  } catch {
    // 读不到就当空的：这一块是辅助信息，不该挡住设置页其他功能
    trashItems.value = [];
    trashBytes.value = 0;
  } finally {
    trashBusy.value = false;
  }
}
/** 真正执行删除；调用前界面已经让用户确认过一次 */
async function doClearTrash(name?: string): Promise<void> {
  trashConfirm.value = null;
  trashBusy.value = true;
  try {
    const result = await window.api.trashClear(name);
    if (!result.ok) {
      notify(result.message ?? '清空失败', 'err');
      return;
    }
    notify(`已删除 ${result.removed} 个旧版本目录（${fmtBytes(result.bytes)}）`);
    await loadTrash();
    // 诊断页的「回收站里有 N 个」也要跟着变，下次进诊断会重新采集，这里不用管
  } finally {
    trashBusy.value = false;
  }
}
async function openTrash(): Promise<void> {
  const result = await window.api.trashOpen();
  if (!result.ok) notify(result.message ?? '打不开目录', 'err');
}
/** 回收站目录名的 mtime 就是挪进来的时间；规则包时间也共用这套本地时区格式，显示到分钟 */
function fmtDateTime(at: number): string {
  if (!at) return '—';
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const trashTime = fmtDateTime;
// 进设置页才读回收站：卸载 / 覆盖安装会让内容变，但用户不在这一页时没必要盯着
watch(view, (value) => {
  if (value === 'settings') {
    void loadTrash();
    if (setTab.value === 'storage') void loadCacheCleanStats();
  }
  // 勾选只在已安装页有意义，离开就清掉，避免下次进来还留着上次的选择
  if (value !== 'installed') clearPick();
});
/* ---------------- 依赖页 ---------------- */
const pageTitle = computed(() => {
  if (view.value === 'installed') return t('installed.title');
  if (view.value === 'diag') return t('nav.diag');
  if (view.value === 'translate') return t('nav.translate');
  return t('nav.order');
});
/**
 * 「去 N 网搜」的统一提示。
 *
 * 主进程会先把目录名洗成关键词（下划线、标点换成空格，见 core/searchQuery.ts），
 * 洗过就必须在提示里说明原名 —— 否则用户看到浏览器里搜的是
 * `guarantee ability activation`，而按钮上写的是 `guarantee_ability_activation`，
 * 会以为点错了东西。
 */
function notifySearch(
  result: { ok: boolean; message?: string; keyword?: string; raw?: string; changed?: boolean },
  fallbackName: string,
  tail = '',
): void {
  if (!result.ok) {
    notify(result.message ?? '打开搜索失败', 'err');
    return;
  }
  const keyword = result.keyword || fallbackName;
  const note = result.changed && result.raw ? t('installed.searchNote', { raw: result.raw }) : '';
  notify(t('installed.searched', { kw: keyword, note, tail }));
}
/* ---------- 社区规则检查（过时 / 冲突 / 缺必装 / 必装没排前面） ----------
 * 规则表是 N 网社区维护的，但**不随程序分发**（上游是 GPL-3.0，本程序是 MIT）：
 * 用户在设置里自己导入一份，这里读的只是那份本机文件。
 */
const rules = ref<RuleFindings | null>(null);
const rulesBusy = ref(false);
/** 规则包状态：没导入时诊断页给导入入口，而不是把整块藏起来 */
const rulesPack = ref<RulesStatus>({
  ok: true,
  imported: false,
  version: '',
  importedAt: 0,
  source: '',
  counts: { obsolete: 0, mandatory: 0, orderRules: 0, conflicts: 0, dependencies: 0 },
  lastCheckedAt: 0,
  latestVersion: '',
  updateAvailable: false,
});
const rulesPackBusy = ref(false);
const rulesCheckBusy = ref(false);
/** 自动检查在飞：不占手动按钮的 loading，用户仍可点「检查更新」排一次真正的强制检查 */
const rulesCheckAutoRunning = ref(false);
let rulesCheckQueuedManual = false;
/** 规则包导入 / 移除 / 检查更新任意一个在跑：导入和移除要禁用，避免互相踩 */
const rulesPackAnyBusy = computed(() => rulesPackBusy.value || rulesCheckBusy.value || rulesCheckAutoRunning.value);
/** 规则包是否真的在用：决定诊断页那一组显示检查结果还是显示导入入口 */
const rulesReady = computed(() => Boolean(rules.value?.rulesLoaded));
/** 规则检查的问题条数：冲突 + 过时 + 缺必装 + 必装没排前面 */
const ruleIssueCount = computed(() => {
  const r = rules.value;
  if (!r) return 0;
  return (r.conflicts?.length ?? 0) + (r.obsolete?.length ?? 0) + (r.missingRequired?.length ?? 0) + (r.mandatoryNotFirst?.length ?? 0);
});
/** 加载顺序页右栏的社区规则摘要：和诊断页底部那一块同一套数据，只列非零项 */
const ruleBreakdownText = computed(() => {
  const r = rules.value;
  if (!r) return '';
  const parts: string[] = [];
  if (r.conflicts?.length) parts.push(t('order.sideRulesConflicts', { n: r.conflicts.length }));
  if (r.obsolete?.length) parts.push(t('order.sideRulesObsolete', { n: r.obsolete.length }));
  if (r.missingRequired?.length) parts.push(t('order.sideRulesMissing', { n: r.missingRequired.length }));
  if (r.mandatoryNotFirst?.length) parts.push(t('order.sideRulesMandatory', { n: r.mandatoryNotFirst.length }));
  return parts.join(' · ');
});
const ruleHasConflict = computed(() => (rules.value?.conflicts?.length ?? 0) > 0);
/** 去 N 网搜某个缺失的依赖名 */
async function openDepSearch(name: string): Promise<void> {
  const result = await window.api.nexusSearchPage(name);
  notifySearch(result, name);
}
/**
 * 「谁需要这个前置」的展示文本。
 *
 * 以前这一行只说「1 个已启用的模组依赖 X，但它没装」—— 用户知道缺什么，
 * 却不知道是自己哪个模组装不上、该去禁用谁（一个前置可能被五六个模组同时需要）。
 * 这里把依赖者的名字列出来，最多三个，剩下的用「等 N 个模组」兜住。
 */
function missingUsedText(dep: { usedBy: string[] }): string {
  const names = dep.usedBy.map((name) => zhNameOf(name) || name);
  if (names.length <= 3) return names.join('、');
  return `${names.slice(0, 3).join('、')}${t('diag.missingMore', { n: names.length })}`;
}
/** 这个模组是否被社区规则标为过时（列表里挂个小标签，用户不用翻依赖页才知道） */
function isObsolete(folder: string): boolean {
  const list = rules.value?.obsolete ?? [];
  if (list.length === 0) return false;
  const low = folder.toLowerCase();
  return list.some((f) => f.toLowerCase() === low);
}
/** 「哪个模组缺哪个前置」：把 missingRequired 反过来按依赖者索引，列表里查一次就能出图标 */
const missingByMod = computed(() => {
  const map = new Map<string, string[]>();
  for (const dep of rules.value?.missingRequired ?? []) {
    for (const user of dep.usedBy) {
      const key = user.toLowerCase();
      const list = map.get(key);
      if (list) list.push(dep.required);
      else map.set(key, [dep.required]);
    }
  }
  return map;
});
/** 「必装但没排最前」的目录名集合（小写），列表里逐行判断用 */
const notFirstSet = computed(() => new Set((rules.value?.mandatoryNotFirst ?? []).map((name) => name.toLowerCase())));
interface ModFlag {
  /** 标签上的短文字：表格里一眼能读懂的，不再用只有图标的形式 */
  label: string;
  /** 悬停时的完整原因 */
  title: string;
  /** 颜色档：danger 红 / warn 铜 / info 蓝 / muted 灰，用来区分严重程度 */
  tone: 'danger' | 'warn' | 'info' | 'muted';
}
/**
 * 一行模组要挂哪些状态标记。
 *
 * 只做「扫一眼就知道有事」这一层：具体怎么修仍然在诊断页和右键菜单里，
 * 这里给出短标签 + 一句原因，避免表格变成第二块告警面板。
 * 顺序按严重程度：缺前置 → 顺序不对 → 过时 → 有更新 → 未关联。
 */
function flagsOf(folder: string): ModFlag[] {
  const key = folder.toLowerCase();
  const flags: ModFlag[] = [];
  const missing = missingByMod.value.get(key);
  if (missing?.length) {
    flags.push({
      label: t('installed.flagShortMissing'),
      tone: 'danger',
      title: t('installed.flagMissingDep', {
        list: missing.map((name) => zhNameOf(name) || name).join('、'),
      }),
    });
  }
  if (notFirstSet.value.has(key)) {
    flags.push({ label: t('installed.flagShortOrder'), tone: 'warn', title: t('installed.flagNotFirst') });
  }
  if (isObsolete(folder)) {
    flags.push({ label: t('installed.flagShortObsolete'), tone: 'muted', title: t('installed.flagObsolete') });
  }
  const update = updateOf(folder);
  if (update?.kind === 'update') {
    flags.push({
      label: t('installed.flagShortUpdate'),
      tone: 'info',
      title: t('installed.flagUpdate', { v: update.latest ?? t('installed.newVer') }),
    });
  }
  if (isUnlinked(folder)) {
    const miss = linkNoResultOf(folder);
    if (miss) {
      flags.push({ label: t('installed.flagShortNoResult'), tone: 'warn', title: linkNoResultTip(folder) });
    } else {
      flags.push({ label: t('installed.flagShortUnlinked'), tone: 'muted', title: t('installed.unlinkedColTip') });
    }
  }
  return flags;
}
async function loadRules(): Promise<void> {
  try {
    const result = await window.api.rulesFindings();
    rules.value = result.ok ? result : null;
  } catch {
    // 规则表读不出来不该影响主流程，静默降级成「这一块不显示」
    rules.value = null;
  }
}
async function loadRulesPack(): Promise<void> {
  try {
    const status = await window.api.rulesStatus();
    if (status.ok) rulesPack.value = status;
  } catch {
    // 状态读不出来不影响任何功能，按「没导入」显示
  }
}
/**
 * 导入规则包。
 * 拖文件到窗口的路径也走这里：拖进来的是 JSON 且名字不像模组库时，当成规则包试一次
 * （选错了主进程会回一句「里面没有排序规则」）。
 */
async function importRulesPack(file?: string): Promise<void> {
  if (rulesPackAnyBusy.value) return;
  rulesPackBusy.value = true;
  try {
    const result = await window.api.rulesImport(file);
    if (result.canceled) return;
    if (!result.ok) {
      notify(result.message ?? '规则包导入失败', 'err');
      return;
    }
    rulesPack.value = result;
    const c = result.counts;
    notify(
      `规则包已导入（v${result.version}）：${c.obsolete} 个过时标记、${c.orderRules} 条排序约束、${c.conflicts} 对互斥、${c.dependencies} 条依赖`,
      'ok',
      5200,
    );
    await loadRules();
  } catch (err) {
    notify(`规则包导入失败：${(err as Error).message}`, 'err');
  } finally {
    rulesPackBusy.value = false;
  }
}
/** 从上游拉取最新规则包；auto=true 时受主进程的自动开关 + 24h / 游戏更新节流控制 */
async function checkRulesUpdate(auto = false): Promise<void> {
  if (rulesPackBusy.value) return;
  if (auto) {
    if (rulesCheckBusy.value || rulesCheckAutoRunning.value) return;
    rulesCheckAutoRunning.value = true;
  } else {
    // 自动检查跑着时用户手动点：记下来，等自动这趟结束立刻按手动（不受节流）再查一次
    if (rulesCheckAutoRunning.value) {
      rulesCheckQueuedManual = true;
      return;
    }
    if (rulesCheckBusy.value) return;
    rulesCheckBusy.value = true;
  }
  try {
    const result = await window.api.rulesCheckUpdate({ auto });
    if (result?.status?.ok) rulesPack.value = result.status;
    if (result.skipped) return;
    if (!result.ok) {
      if (!auto) notify(`检查规则包更新失败：${result.message ?? '未知原因'}`, 'err');
      return;
    }
    if (result.updated) {
      await loadRules();
      if (view.value === 'diag') void runDiagnose();
      notify(
        auto
          ? `规则包已自动更新到 v${result.status.version}`
          : `规则包已更新到 v${result.status.version}`,
        'ok',
        4800,
      );
    } else if (!auto) {
      notify(`规则包已是最新版本 v${result.status.version}`, 'ok', 3200);
    }
  } catch (err) {
    if (!auto) notify(`检查规则包更新失败：${(err as Error).message}`, 'err');
  } finally {
    if (auto) rulesCheckAutoRunning.value = false;
    else rulesCheckBusy.value = false;
    if (rulesCheckQueuedManual) {
      rulesCheckQueuedManual = false;
      void checkRulesUpdate(false);
    }
  }
}
async function clearRulesPack(): Promise<void> {
  if (rulesPackAnyBusy.value) return;
  rulesPackBusy.value = true;
  try {
    await window.api.rulesClear();
    rulesPack.value = {
      ...rulesPack.value,
      ok: true,
      imported: false,
      version: '',
      importedAt: 0,
      source: '',
      counts: { obsolete: 0, mandatory: 0, orderRules: 0, conflicts: 0, dependencies: 0 },
      latestVersion: '',
      updateAvailable: false,
    };
    notify('规则包已移除，社区规则检查与依赖提示不再显示');
    await loadRules();
  } finally {
    rulesPackBusy.value = false;
  }
}
/** 「查看上游来源」：把上游规则表页面交给浏览器，方便核对来源与许可证 */
async function openSourcePage(kind: 'rules' | 'modDb'): Promise<void> {
  const result = await window.api.openDataSource(kind);
  if (!result.ok) {
    notify(result.message ?? '打开上游页面失败', 'err');
    return;
  }
  if (kind === 'modDb') {
    notify('已在浏览器打开中文名库下载页：点右上角「Download raw file」保存 JSON，再回来导入', 'ok', 5600);
    return;
  }
  notify('已在浏览器打开上游规则表页面（GPL-3.0）', 'ok', 3600);
}
const openRulesPackFolder = (): Promise<void> => openSourcePage('rules');
const openModDbSource = (): Promise<void> => openSourcePage('modDb');
/** 冲突里禁掉其中一个；两个按钮文案分别对应 a / b */
async function disableRuleMod(folder: string): Promise<void> {
  if (rulesBusy.value) return;
  rulesBusy.value = true;
  try {
    const result = await window.api.setEnabled(folder, false);
    if (!result.ok) {
      notify(result.message ?? `禁用 ${folder} 失败`, 'err');
      return;
    }
    notify(`已禁用 ${zhNameOf(folder) || folder}，冲突解除`);
    await refresh();
  } finally {
    rulesBusy.value = false;
  }
}
/** 过时模组一键禁用：不删文件，用户随时可以在已安装页打开开关装回来 */
async function disableObsolete(): Promise<void> {
  const list = rules.value?.obsolete ?? [];
  if (list.length === 0 || rulesBusy.value) return;
  rulesBusy.value = true;
  try {
    // 必须传副本：rules.value 是响应式对象，Proxy 过不了 Electron 的结构化克隆
    const result = await window.api.setManyEnabled([...list], false);
    if (!result.ok) {
      notify(result.message ?? '禁用失败', 'err');
      return;
    }
    // refresh() 里重新加载规则是异步的，这里再等一次，保证提示消失后再弹成功通知
    await refresh();
    await loadRules();
    notify(`已禁用 ${list.length} 个过时模组（文件还在，随时能开回来）`);
  } finally {
    rulesBusy.value = false;
  }
}
/**
 * 把「必须排最前」里**真正被排到后面**的那几个前置。
 *
 * 以前无脑传 mandatoryHead（全部必装），提示语却说「有 4 个被排到了后面」——
 * 用户看不到是哪 4 个，也没法确认按钮会动谁。现在名单在界面上列出来，
 * 按钮也只搬这几个：已经在前面的必装模组不该被无谓地重排一遍。
 */
async function moveMandatoryTop(): Promise<void> {
  const list = rules.value?.mandatoryNotFirst ?? [];
  if (list.length === 0 || rulesBusy.value) return;
  rulesBusy.value = true;
  try {
    // 同上：副本，否则 IPC 会报 "An object could not be cloned"
    const result = await window.api.moveToTop([...list]);
    if (!result.ok) {
      notify(result.message ?? '前置失败', 'err');
      return;
    }
    notify(`已把 ${result.moved?.length ?? 0} 个必装模组移到最前面`);
    await refresh();
  } finally {
    rulesBusy.value = false;
  }
}
/* ---------- 加载顺序页的问题按钮 ----------
 * 这一页原来只有圆点 + 一行字，用户得自己判断「该删哪行、该把谁挪上去」。
 * 现在每条问题后面直接给出那一步：去重、删行、补登记、把依赖上移。
 */
/** 问题描述按当前语言重拼：主进程那条 message 只有中文，英文界面下要自己组 */
function issueText(issue: OrderIssue): string {
  const name = zhText(issue.name);
  switch (issue.code) {
    case 'duplicate':
      return t('order.issueDuplicate', { name, a: issue.firstLine ?? issue.line ?? 0, b: issue.line ?? 0 });
    case 'missing-folder':
      return t('order.issueMissing', { name });
    case 'reserved-folder':
      return t('order.issueReserved', { name });
    case 'unlisted-folder':
      return t('order.issueUnlisted', { name });
    case 'order-violation':
      if (!issue.dep) return zhText(issue.message);
      // core 里「没启用」那条不带 line，「排错了」那条带 —— 用这个区分两种说法
      return issue.line
        ? t('order.issueDepOrder', { a: name, b: zhText(issue.dep) })
        : t('order.issueDepMissing', { a: name, b: zhText(issue.dep) });
    default:
      return zhText(issue.message);
  }
}
/** 问题对应的按钮文案；没有可执行动作（比如顺序文件整个不存在）时返回 null */
function issueFixLabel(issue: OrderIssue): string | null {
  switch (issue.code) {
    case 'duplicate':
      return t('installed.issues.dedupe');
    case 'missing-folder':
      return t('installed.issues.removeLine');
    case 'unlisted-folder':
      return t('installed.issues.addToOrder');
    case 'reserved-folder':
      return t('installed.issues.removeLine');
    case 'order-violation':
      return issue.dep
        ? t('installed.issues.moveUp', { name: zhNameOf(issue.dep) || issue.dep })
        : null;
    default:
      return null;
  }
}
async function fixOrderIssue(issue: OrderIssue): Promise<void> {
  if (rowBusy.value) return;
  rowBusy.value = true;
  try {
    let result: { ok: boolean; message?: string };
    switch (issue.code) {
      case 'duplicate':
        result = await window.api.quickFixOrder('dedupe');
        if (result.ok) notify('已去掉重复的模组行');
        break;
      case 'missing-folder':
        result = await window.api.quickFixOrder('remove', { name: issue.name });
        if (result.ok) notify(`已删掉 ${issue.name} 那一行`);
        break;
      case 'unlisted-folder':
        result = await window.api.quickFixOrder('append', { name: issue.name });
        if (result.ok) notify(`已把 ${issue.name} 加入顺序文件`);
        break;
      case 'reserved-folder':
        // base / dmf 出现在顺序文件里，游戏会起不来 —— 这里只做「删掉这一行」这一件事
        result = await window.api.quickFixOrder('remove', { name: issue.name });
        if (result.ok) notify(`已把 ${issue.name} 从顺序文件移除，不用再登记它`, 'ok', 6000);
        break;
      case 'order-violation': {
        if (!issue.dep) return;
        const target = orderMods.value.findIndex(
          (m) => m.name.toLowerCase() === issue.name.toLowerCase(),
        );
        if (target < 0) {
          notify(`${issue.name} 不在加载顺序里`, 'err');
          return;
        }
        result = await window.api.moveMod(issue.dep, target);
        if (result.ok) notify(`已把 ${issue.dep} 移到 ${issue.name} 前面`);
        break;
      }
      default:
        return;
    }
    if (!result.ok) {
      notify(result.message ?? '这一步没有成功', 'err');
      return;
    }
    await refresh();
  } catch (err) {
    notify(`操作失败：${(err as Error).message}`, 'err');
  } finally {
    rowBusy.value = false;
  }
}
/* ---------- 诊断页 ----------
 * 两件事放在同一页：环境检查（为什么模组不生效）和最近日志（刚才到底发生了什么）。
 * 分开成两页的话，用户排查时要在两个入口之间来回跳。
 */
const diagItems = ref<DiagnoseItem[]>([]);
const diagCounts = ref<Record<DiagnoseStatus, number>>({ ok: 0, warn: 0, error: 0, info: 0 });
const diagHeadline = ref('');
/** headline 的词典键与参数：英文界面靠它翻译，中文界面直接回落 diagHeadline */
const diagHeadlineKey = ref<string | undefined>(undefined);
const diagHeadlineParams = ref<Record<string, string | number>>({});
const diagBusy = ref(false);
/** 是否已经检查过：没检查过不显示「全部通过」，免得空列表被误读 */
const diagRan = ref(false);
const diagErrorCount = computed(() => diagCounts.value.error);
const diagGroups = computed(() => {
  const order: DiagnoseGroup[] = ['game', 'mods', 'account', 'app'];
  return order
    .map((group) => ({ group, label: diagGroupLabel(group), items: diagItems.value.filter((i) => i.group === group) }))
    .filter((g) => g.items.length > 0);
});
/* ---------- 诊断文案的取词规则 ----------
 * 诊断项是主进程（core/diagnose.ts）算出来的，里面本来就带着中文原文，诊断报告也靠那份原文
 * 拼成可复制的文本。所以这里不去改主进程的语言，而是「词典里有就用词典」：
 * 中文界面词典里没有 diag.items，直接回落中文原文，零维护；
 * 英文界面词典里有对应条目，就按 key + params 渲染英文。
 */
function diagHas(key: string | undefined): boolean {
  return !!key && te(`diag.items.${key}.title`);
}
function diagText(field: 'title' | 'detail' | 'fix', item: DiagnoseItem): string {
  const raw = item[field];
  if (!raw) return '';
  if (!diagHas(item.key)) return raw;
  const path = `diag.items.${item.key as string}.${field}`;
  // detail/fix 在某些分支是可选的：词条没写就回落原文，避免渲染出空行
  if (!te(path)) return raw;
  // where 传的是 'game' | 'data'（哪块盘），词典里再翻成具体说法
  const params: Record<string, unknown> = { ...(item.params ?? {}) };
  if (params.where === 'game' || params.where === 'data') {
    params.where = t(`diag.where.${params.where}`);
  }
  return t(path, params);
}
function diagActionLabel(item: DiagnoseItem): string {
  const action = item.action;
  if (!action) return '';
  if (action.key && te(`diag.items.${item.key as string}.action.${action.key}`)) {
    return t(`diag.items.${item.key}.action.${action.key}`);
  }
  return action.label;
}
function diagGroupLabel(group: DiagnoseGroup): string {
  if (te(`diag.group.${group}`)) return t(`diag.group.${group}`);
  return { game: '游戏与加载器', mods: '模组与加载顺序', account: '账号与翻译', app: '应用与磁盘' }[group];
}
/** 顶部那句总结：词典里有就翻，没有就用主进程拼好的中文 */
const diagHeadlineText = computed(() => {
  if (diagHeadlineKey.value && te(`diag.headline.${diagHeadlineKey.value}`)) {
    return t(`diag.headline.${diagHeadlineKey.value}`, diagHeadlineParams.value);
  }
  return diagHeadline.value;
});
async function runDiagnose(): Promise<void> {
  if (diagBusy.value) return;
  diagBusy.value = true;
  try {
    const result = await window.api.diagnose();
    if (!result.ok) {
      notify(result.message ?? '检查失败', 'err');
      return;
    }
    diagItems.value = result.items ?? [];
    diagCounts.value = result.counts ?? { ok: 0, warn: 0, error: 0, info: 0 };
    diagHeadline.value = result.headline ?? '';
    diagHeadlineKey.value = result.headlineKey;
    diagHeadlineParams.value = result.headlineParams ?? {};
    diagRan.value = true;
  } finally {
    diagBusy.value = false;
  }
}
async function copyDiagnoseReport(): Promise<void> {
  // 报告由主进程拼好并直接写剪贴板：路径与事实都在那边，渲染层只报结果
  const result = await window.api.diagnoseReport();
  if (!result.ok) {
    notify(result.message ?? '生成报告失败', 'err');
    return;
  }
  notify(`报告已复制到剪贴板（${fmtBytes(result.bytes ?? 0)}）`);
}
/* ---------- 诊断项上的按钮 ----------
 * 以前每条问题只有一段「→ 你自己去某页改」的文字，用户得念着这句话去别的页找那一行。
 * 现在把那段文字变成一个按钮：能就地修的当场修掉，修不了的一键跳到该去的地方。
 * 按下之后统一 refresh + 重跑诊断，用户能立刻看到这条变成「通过」。
 */
/** 正在执行的动作文案；非空时所有按钮置灰，避免连点两次写两遍文件 */
const diagActionBusy = ref('');
/**
 * 「去设置」类诊断项落到哪一页。
 * 以前只切到设置页就算完，用户落到的永远是默认的「常规」分页，
 * 而密钥、社区规则包、数据库导入其实都在「账号」分页里——等于让人自己找。
 */
function setTabFromGoto(key?: string): SetTabKey | null {
  switch (key) {
    case 'gotoRulesPack': // 社区规则包 / 数据库导入
    case 'gotoKey': // Nexus API 密钥
      return 'account';
    default:
      return null;
  }
}
/**
 * 分页很长，落点再滚到对应的那一块，并闪一下描边：
 * 只切分页的话，用户落在一屏陌生的设置项中间，还是得自己找那一行。
 * 值就是块上的 data-goto 名。
 */
const SET_GOTO_ANCHOR: Record<string, string> = {
  gotoRulesPack: 'rulesPack',
  gotoKey: 'nexusAccount',
  gotoRules: 'rules',
};
/** 正在闪烁的设置块（data-goto 名）；空串表示没在闪 */
const flashSettingBlock = ref('');
let flashSettingTimer = 0;
/** 重播动画：先清空再置值，连点两次也会重新闪 */
function flashSetting(name: string): void {
  window.clearTimeout(flashSettingTimer);
  flashSettingBlock.value = '';
  void nextTick(() => {
    flashSettingBlock.value = name;
    flashSettingTimer = window.setTimeout(() => {
      flashSettingBlock.value = '';
    }, 2700);
  });
}
/** 定位到诊断页底部的「社区规则检查」区块：滚到顶部并闪一圈描边 */
async function focusRulesBlock(): Promise<void> {
  if (!rules.value) await loadRules();
  scrollIntoViewSoon('[data-goto="rules"]', 'start');
  flashSetting('rules');
}
/** 从加载顺序页右栏跳到诊断页的社区规则明细（先等诊断结果渲染完，免得落点漂移） */
async function gotoRulesSection(): Promise<void> {
  view.value = 'diag';
  void refreshLogs();
  startLogTimer();
  await runDiagnose();
  await focusRulesBlock();
}
async function runDiagnoseAction(item: DiagnoseItem): Promise<void> {
  const action = item.action;
  if (!action || diagActionBusy.value) return;
  // 纯跳转不进 busy 态：它不写盘，也没必要转圈
  if (action.kind === 'goto') {
    // 先定分页再切视图：设置页是 v-if 渲染分页内容的，顺序反了会先闪一下常规页
    const tab = setTabFromGoto(action.key);
    if (tab) {
      setTab.value = tab;
      // 设置页里还留着上次的搜索词时，目标块会被 v-show 藏起来：先清掉，否则跳过去是一片空
      setQuery.value = '';
    }
    view.value = action.view;
    const anchor = action.key ? SET_GOTO_ANCHOR[action.key] : undefined;
    if (anchor) {
      if (action.key === 'gotoRules') await focusRulesBlock();
      else {
        scrollIntoViewSoon(`[data-goto="${anchor}"]`);
        flashSetting(anchor);
      }
    }
    return;
  }
  diagActionBusy.value = action.label;
  try {
    switch (action.kind) {
      case 'pick-game': {
        const picked = await window.api.pickGameDir();
        if (!picked) return;
        await applyGameDir(picked);
        break;
      }
      case 'create-mods-dir': {
        const result = await window.api.createModsDir();
        if (!result.ok) {
          notify(result.message ?? '新建失败', 'err');
          return;
        }
        notify(result.existed ? 'mods 目录本来就有' : '已新建 mods 目录');
        break;
      }
      case 'enable-mod': {
        const result = await window.api.setEnabled(action.folder, true);
        if (!result.ok) {
          notify(result.message ?? `启用 ${action.folder} 失败`, 'err');
          return;
        }
        notify(`已启用 ${action.folder}`);
        break;
      }
      case 'open-mod-page': {
        const result = await window.api.openModPage(action.modId);
        if (!result.ok) notify(result.message ?? '打开页面失败', 'err');
        return;
      }
      case 'open-game-folder': {
        const result = await window.api.openGameFolder();
        if (!result.ok) notify(result.message ?? '打开目录失败', 'err');
        return;
      }
      case 'repair-order': {
        const result = await window.api.repairOrder(action.task);
        if (!result.ok) {
          notify(result.message ?? '修复没有执行', 'err');
          return;
        }
        if (action.task === 'create') notify(`已按磁盘生成顺序文件（${result.count ?? 0} 个模组）`);
        else if (action.task === 'missing') notify(`已清掉 ${result.removed?.length ?? 0} 行失效条目`);
        else notify(`已把 ${result.added?.length ?? 0} 个模组加入顺序文件`);
        break;
      }
    }
    // 改完必须重新读盘再重跑诊断：否则界面还停在旧结论上，用户会以为没生效
    await refresh();
    await runDiagnose();
  } catch (err) {
    notify(`操作失败：${(err as Error).message}`, 'err');
  } finally {
    diagActionBusy.value = '';
  }
}
function openDiagnose(): void {
  view.value = 'diag';
  void runDiagnose();
  void refreshLogs();
  startLogTimer();
}
/* ---------- 日志 ---------- */
const logLines = ref<LogLine[]>([]);
const logLevel = ref<'all' | 'warn' | 'error'>('all');
const logDir = ref('');
const logBytes = ref(0);
const logFileCount = ref(0);
/** 完整文件模式下显示原始行文本；null 表示看内存缓冲 */
const logFull = ref<string[] | null>(null);
const confirmClearLog = ref(false);
let logTimer: number | null = null;
const logFiltered = computed(() => {
  if (logLevel.value === 'all') return logLines.value;
  if (logLevel.value === 'warn') return logLines.value.filter((l) => l.level === 'warn' || l.level === 'error');
  return logLines.value.filter((l) => l.level === 'error');
});
function startLogTimer(): void {
  stopLogTimer();
  // 日志在界面上是「看着它涨」的东西，2.5 秒刷新一次足够，也不会跟下载进度抢 CPU
  logTimer = window.setInterval(() => {
    if (view.value === 'diag' && !logFull.value) void refreshLogs();
  }, 2500);
}
function stopLogTimer(): void {
  if (logTimer !== null) {
    window.clearInterval(logTimer);
    logTimer = null;
  }
}
async function refreshLogs(): Promise<void> {
  const tail = await window.api.logTail(200);
  if (tail.ok) {
    logLines.value = tail.lines ?? [];
    logDir.value = tail.dir ?? logDir.value;
  }
  const stats = await window.api.logStats();
  if (stats.ok) {
    logBytes.value = stats.bytes;
    logFileCount.value = stats.files.length;
    logDir.value = stats.dir;
  }
}
async function showFullLog(): Promise<void> {
  const result = await window.api.logRead(1000);
  if (!result.ok) {
    notify(result.message ?? '读取日志失败', 'err');
    return;
  }
  logFull.value = result.lines ?? [];
}
function backToTail(): void {
  logFull.value = null;
  void refreshLogs();
}
async function openLogDir(): Promise<void> {
  const result = await window.api.logOpenDir();
  if (!result.ok) notify('打不开日志目录', 'err');
}
async function clearTodayLog(): Promise<void> {
  const result = await window.api.logClear();
  confirmClearLog.value = false;
  if (!result.ok) {
    notify(result.message ?? '清空失败', 'err');
    return;
  }
  logFull.value = null;
  await refreshLogs();
  notify('今天的日志已清空');
}
/** 日志行里的时间只取时:分:秒，日期在标题上已经有了 */
function logTime(at: string): string {
  const d = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  // 磁盘容量动辄几百 GB，只到 MB 会变成「771644.3 MB」这种读不出量级的数字
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes < 1024 ** 4) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${(bytes / 1024 ** 4).toFixed(2)} TB`;
}
async function refresh() {
  loading.value = true;
  try {
    settings.value = await window.api.getSettings();
    document.documentElement.dataset.theme = settings.value.theme;
    // 界面语言：设置里选过就用选的，否则跟着系统走
    applyLang(settings.value.language);
    void ensureBackdrop();
    // 首次拿到设置时按「恢复上次页面」回到上次停留的地方；只做一次，
    // 后面每次 refresh（装完模组、点重新扫描）都不该把用户从当前页踢走
    if (!viewRestored) {
      viewRestored = true;
      if (settings.value.restoreLastView) {
        try {
          const saved = localStorage.getItem('dtf.lastView');
          // 下载页关着时，上次停在那里就按默认页进，别进一个没出口的空页
          const usable = saved !== 'downloads';
          if (saved && usable && (VIEW_KEYS as readonly string[]).includes(saved)) {
            view.value = saved as typeof view.value;
          }
        } catch {
          // 拿不到就按默认页进，不影响任何功能
        }
      }
      // 没看过引导：等这一轮扫描把列表填出来再弹，否则「每一行」那步会找不到行。
      // 只在这里起一次，后续 refresh（装完模组、重新扫描）不再打扰。
      if (!settings.value.onboarded) window.setTimeout(() => void startTour(), 900);
    }
    if (!settings.value.gamePath) {
      mods.value = [];
      return;
    }
    probe.value = await window.api.probeGame();
    const result = await window.api.scanMods();
    if (!result.ok) {
      notify(result.message ?? '扫描失败', 'err');
      return;
    }
    mods.value = result.mods ?? [];
    /**
     * 「未关联」标记只对还在磁盘上的模组有意义：卸载掉或者换了游戏目录之后，
     * 旧目录名留在集合里既不会显示也不会自己消失，久了就成了看不见的垃圾。
     * 这里按这次扫描到的目录裁一遍，仍在列表里的标记保留（不因为重扫就丢掉上次的结论）。
     */
    if (unlinkedFolders.value.size > 0) {
      const alive = new Set(mods.value.map((m) => m.folder.toLowerCase()));
      const kept = [...unlinkedFolders.value].filter((folder) => alive.has(folder));
      if (kept.length !== unlinkedFolders.value.size) unlinkedFolders.value = new Set(kept);
    }
    /**
     * 更新结论同样按磁盘事实裁一遍：卸载掉、换了目录的模组不能继续算进「可更新」数量。
     * 缓存快照是上次检查那一刻的，中间用户可能已经删过东西。
     */
    if (updateRows.value.length > 0) {
      const alive = new Set(mods.value.map((m) => m.folder.toLowerCase()));
      const keptRows = updateRows.value.filter((row) => alive.has(row.folder.toLowerCase()));
      if (keptRows.length !== updateRows.value.length) updateRows.value = keptRows;
    }
    /**
     * 「未关联」是纯本地判断（有没有编号，与方法无关）：扫完盘就问一次主进程，
     * 首启、重装、换目录之后都不用等用户手点检查，标记和筛选计数立刻有数。
     * 不等待：它只影响两个标记，不该拖慢列表显示。
     */
    void refreshLocalUnlinked();
    // 依赖检查按用户要求整块去掉：作者在 .mod 里写的 require / load_after 用的是
    // AML 的内部模块名（改装工具、多键绑定…），和 mods/ 下的目录名对不上，
    // 40 个模组能刷出十几条「依赖 X，但它没有安装」的假警报，看一屏全红反而没人修。
    // 这里只保留顺序文件本身的问题：重复行、登记的目录不在磁盘、没登记。
    issues.value = (result.issues ?? []).filter((i) => i.code !== 'order-violation');
    // 默认选中要落在「列表里看得见的模组」上：dmf / base 从已安装页隐藏了，
    // 直接取 mods[0] 会让右侧详情指着一个列表里根本不存在行（实测选中的是 dmf）。
    if (!selected.value || !ownedMods.value.some((m) => m.folder === selected.value)) {
      selected.value = ownedMods.value[0]?.folder ?? null;
    }
    const order = await window.api.readOrder();
    entries.value = order?.entries ?? [];
    // 第一次读到顺序时留一份原始序列：「恢复初始」和「已修改」标记都以它为基准。
    // 之后每次 refresh 都不覆盖 —— 否则刚拖完一行就被当成「原始顺序」了。
    if (orderBaseline.value.length === 0) {
      orderBaseline.value = orderMods.value.map((e) => e.name);
    }
    // 社区规则跟着一起刷：依赖页和诊断页都要用，单独请求一次比两个页面各请求一次省事
    void loadRules();
    // 顺手清掉指向已不存在模组的缓存条目（用户在文件管理器里直接删目录时留下的）。
    // 静默执行：删几张缓存不值得占一条通知，结果只写日志。
    void window.api.pruneOrphanCaches?.();
    // 详情补全不挡列表：先让用户看到 40 行，N 网信息随后铺上去
    void loadNetDetails();
  } catch (err) {
    notify(`读取失败：${(err as Error).message}`, 'err');
  } finally {
    loading.value = false;
  }
}
/* ---------- 游戏目录：选之前先确认「这真的是暗潮」 ----------
 * 目录选错的时候界面几乎一切正常（已安装页空、发现页照常），
 * 真正炸的是后面：打 bundle 补丁找不到 bundle、双击 toggle_darktide_mods.bat 报错、
 * 启动游戏找不到 binaries/Darktide.exe。所以保存前先问一句。
 */
/** 主进程判定「不像游戏目录」时把路径放这里，界面弹确认 */
const suspectGameDir = ref<string | null>(null);
const gameDirBusy = ref(false);
async function applyGameDir(path: string, force = false): Promise<void> {
  if (gameDirBusy.value) return;
  gameDirBusy.value = true;
  try {
    const result = await window.api.setGamePath(path, force);
    if (!result.ok) {
      if (result.needsConfirm) {
        suspectGameDir.value = path;
        return;
      }
      notify(result.message ?? '目录无效', 'err');
      return;
    }
    suspectGameDir.value = null;
    // 换了游戏目录就是另一份顺序文件，旧的历史和基准都失效
    orderBaseline.value = [];
    orderHistory.value = [];
    notify('游戏目录已保存');
    await refresh();
  } finally {
    gameDirBusy.value = false;
  }
}
/** 用户坚持使用这个可疑目录 */
async function confirmSuspectGameDir(): Promise<void> {
  const path = suspectGameDir.value;
  suspectGameDir.value = null;
  if (path) await applyGameDir(path, true);
}
/** 用户发现选错了：直接重新弹目录选择框 */
async function retryPickGameDir(): Promise<void> {
  suspectGameDir.value = null;
  const picked = await window.api.pickGameDir();
  if (picked) await applyGameDir(picked);
}
async function chooseGameDir() {
  const picked = await window.api.pickGameDir();
  if (!picked) return;
  await applyGameDir(picked);
}
/* ---------------- 模组总开关 + 启动游戏 ----------------
 * 暗潮的 mod 要生效，必须先给游戏的 bundle 打补丁（DML 的 dtkit-patch），
 * 游戏更新或 Steam 校验文件后会把这个补丁冲掉。所以：
 * 1. 开关读的是磁盘上的真实状态（bundle 里有没有 .patch_ 文件），不是应用自己记的布尔值；
 * 2. 开关只改补丁状态，不动 mods 目录里任何东西；
 * 3. 启动游戏时如果没打补丁，明确告诉用户这次是原版启动 —— 不能让人以为 mod 坏了。
 */
const modSwitchBusy = ref(false);
const launchBusy = ref(false);
const skipLauncherBusy = ref(false);
/** 启动按钮的说明跟着「跳过启动器」和补丁状态一起变，别让两句话互相打架 */
const launchTip = computed(() => {
  const skip = Boolean(settings.value?.skipLauncher);
  if (modsOn.value) return t(skip ? 'installed.launchOnTipSkip' : 'installed.launchOnTip');
  return t(skip ? 'installed.launchOffTipSkip' : 'installed.launchOffTip');
});
/** 勾选/取消「跳过启动器」：只是把偏好写进本机配置，不动游戏目录 */
async function setSkipLauncher(next: boolean): Promise<void> {
  if (skipLauncherBusy.value) return;
  // label 点击和 checkbox 键盘触发可能同时打到，值没变就直接忽略，别来回写盘
  if (next === Boolean(settings.value?.skipLauncher)) return;
  skipLauncherBusy.value = true;
  try {
    const result = await window.api.setPrefs({ skipLauncher: next });
    if (!result.ok) {
      notify(t('settings.saveFailed'), 'err', 6000);
      return;
    }
    if (result.settings) settings.value = result.settings;
    notify(t(next ? 'installed.skipLauncherOn' : 'installed.skipLauncherOff'), 'ok', 3600);
  } catch (err) {
    notify(`${t('settings.saveFailed')}：${(err as Error).message}`, 'err', 6000);
  } finally {
    skipLauncherBusy.value = false;
  }
}
/** 没探测到就当关着：宁可在界面上显得没启用，也不假装模组已生效 */
const modsOn = computed(() => Boolean(probe.value?.hasBundlePatch));
async function setModsEnabled(next: boolean): Promise<void> {
  if (modSwitchBusy.value) return;
  if (next === modsOn.value) return;
  modSwitchBusy.value = true;
  try {
    const result = await window.api.setModsEnabled(next);
    if (result.probe) probe.value = result.probe;
    if (!result.ok) {
      // 游戏在跑、工具缺失、bundle 只读都会落到这里，原因已经写清楚了
      notify(result.message ?? '切换失败', 'err', 7000);
      return;
    }
    if (result.unchanged) {
      notify(result.message ?? '状态没变', 'ok', 3000);
      return;
    }
    notify(
      next
        ? '模组已启用：现在启动游戏就会加载 mods'
        : '模组已关闭：下次启动是原版（模组文件都在，随时可以再打开）',
      'ok',
      5500,
    );
  } catch (err) {
    notify(`切换失败：${(err as Error).message}`, 'err');
  } finally {
    modSwitchBusy.value = false;
  }
}
async function launchGame(): Promise<void> {
  if (launchBusy.value || skipLauncherBusy.value) return;
  launchBusy.value = true;
  try {
    const result = await window.api.launchGame();
    if (result.probe) probe.value = result.probe;
    if (!result.ok) {
      notify(result.message ?? t('installed.launchFailed'), 'err', 7000);
      return;
    }
    // 没打补丁还点了启动，要说清楚：这次进去是原版，不是 mod 出问题了
    if (probe.value && !probe.value.hasBundlePatch) {
      notify(t('installed.launchNoPatch'), 'warn', 7000);
    } else {
      notify(t(result.via === 'steam' ? 'installed.launchOkSteam' : 'installed.launchOk'), 'ok', 4500);
    }
  } catch (err) {
    notify(`启动失败：${(err as Error).message}`, 'err');
  } finally {
    launchBusy.value = false;
  }
}
async function toggleMod(mod: InstalledMod) {
  await toggleByName(mod.folder, mod.name, mod.enabled);
}
/* ---------------- 行右键菜单 ----------------
 * Servo-Modquisitor 的行右键菜单是它最顺手的一处设计：列表上只留开关，
 * 剩下的动作全部收进右键，不用为一堆低频操作在行尾排一排按钮。
 */
const ctxMenu = ref<{ x: number; y: number; mod: InstalledMod } | null>(null);
/* 二级菜单：像 Windows 那样悬停向右弹出，主菜单本身留在原地不再被替换。
 * 位置单独存，是因为它必须和主菜单并排浮在外面（贴着触发项右边缘）；
 * 若做成主菜单的子节点，主菜单一旦有 max-height / 滚动就会被裁掉。 */
const ctxSub = ref<{ kind: 'tag' | 'untag'; top: number; left: number } | null>(null);
/** 子菜单固定宽度，用来判断右边放不放得下 */
const CTX_SUB_W = 232;
/** 悬停/收起的定时器：跨过主菜单与子菜单之间的 2px 缝时不至于闪一下就没 */
let ctxHoverTimer: ReturnType<typeof setTimeout> | undefined;
/** 主菜单节点：渲染后量一次真实高度，把贴底的那次往上顶回来 */
const ctxMenuEl = ref<HTMLElement | null>(null);
/** 子菜单里的「就地新建」：点了原地变输入框，回车建好并直接归给当前目标 */
const ctxNewTagEditing = ref(false);
const ctxNewTagDraft = ref('');
const ctxNewTagInput = ref<HTMLInputElement | null>(null);
const ctxTagBusy = ref(false);
/** 菜单条目是变长的（有的行带 title 提示、有的分隔线），先按估算值定位避免第一帧闪，
 *  渲染完再量真实高度把底边拉回窗口内 */
async function fitCtxMenuToViewport(): Promise<void> {
  await nextTick();
  const el = ctxMenuEl.value;
  const menu = ctxMenu.value;
  if (!el || !menu) return;
  const h = el.getBoundingClientRect().height;
  const y = Math.max(8, Math.min(menu.y, window.innerHeight - h - 8));
  if (y !== menu.y) ctxMenu.value = { ...menu, y };
}
function openCtxMenu(event: MouseEvent, mod: InstalledMod): void {
  // 贴着窗口右下边缘弹会跑出屏幕，先按窗口尺寸夹一下（菜单实际高度约 430px）
  const w = 196;
  const h = 430;
  const x = Math.min(event.clientX, window.innerWidth - w - 8);
  const y = Math.min(event.clientY, window.innerHeight - h - 8);
  // 右键点在多选范围内时，动作作用于整批；点在别处就只作用于这一行
  if (!picked.value.includes(mod.folder)) {
    picked.value = [];
    selected.value = mod.folder;
  }
  closeCtxSubNow();
  ctxMenu.value = { x: Math.max(8, x), y: Math.max(8, y), mod };
  void fitCtxMenuToViewport();
}
/** 行尾「⋯」按钮：以按钮左下角为锚点弹同一套菜单，位置比鼠标坐标更好点 */
function openCtxMenuAt(event: MouseEvent, mod: InstalledMod): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const w = 196;
  const h = 430;
  if (!picked.value.includes(mod.folder)) {
    picked.value = [];
    selected.value = mod.folder;
  }
  closeCtxSubNow();
  ctxMenu.value = {
    x: Math.max(8, Math.min(rect.right - w, window.innerWidth - w - 8)),
    y: Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - h - 8)),
    mod,
  };
  void fitCtxMenuToViewport();
}
/** 右键动作的作用对象：该行在选中集合里就是整批，否则只这一行 */
function ctxTargets(): string[] {
  const mod = ctxMenu.value?.mod;
  if (!mod) return [];
  const batch = pickedValid.value;
  if (batch.includes(mod.folder)) return batch;
  return [mod.folder];
}
/** 右键菜单当前切到的「移出分类」候选：按右键那一下的目标算，不是按批量勾选算 */
const ctxTagOptions = ref<{ label: string; value: string }[]>([]);
/** 子菜单定位：默认贴触发项右侧并与它顶部对齐；右边放不下就翻到左边（Windows 同款） */
function placeCtxSub(anchor: HTMLElement, kind: 'tag' | 'untag'): void {
  const r = anchor.getBoundingClientRect();
  const gap = 2;
  // 翻到左侧时要避开主菜单本体，而不是只避开触发项（触发项比菜单窄 12px 的内边距）
  const parent = typeof anchor.closest === 'function' ? (anchor.closest('.ctx-menu') as HTMLElement | null) : null;
  const baseLeft = parent ? parent.getBoundingClientRect().left : r.left;
  let left = r.right + gap;
  if (left + CTX_SUB_W > window.innerWidth - 8) left = baseLeft - CTX_SUB_W - gap;
  // 主菜单有 6px 内边距，减掉它让子菜单第一项和触发项视觉齐平；下边交给内联 max-height 兜
  const top = Math.max(8, Math.min(r.top - 6, window.innerHeight - 120));
  ctxSub.value = { kind, top, left: Math.max(8, left) };
}
function applyCtxSub(kind: 'tag' | 'untag', anchor: HTMLElement): void {
  // 「移出分类」的候选按当前目标现算，避免单行右键却列出别的行的分类
  if (kind === 'untag') ctxTagOptions.value = tagOptionsOf(ctxTargets());
  placeCtxSub(anchor, kind);
}
/** 展开子菜单；delay 用来过滤鼠标快速扫过（hover 走 90ms，点击走 0） */
function showCtxSub(kind: 'tag' | 'untag', anchor: HTMLElement, delay = 90): void {
  window.clearTimeout(ctxHoverTimer);
  if (ctxSub.value?.kind === kind) return;
  if (delay <= 0) {
    applyCtxSub(kind, anchor);
    return;
  }
  ctxHoverTimer = setTimeout(() => {
    if (ctxMenu.value) applyCtxSub(kind, anchor);
  }, delay);
}
/** 主菜单的鼠标代理：挂 data-sub 的项展开子菜单，移到任何普通项立刻收掉 */
function onCtxMainHover(event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const trigger = typeof target?.closest === 'function' ? (target.closest('.has-sub') as HTMLElement | null) : null;
  const kind = trigger?.dataset.sub as 'tag' | 'untag' | undefined;
  if (trigger && kind) showCtxSub(kind, trigger);
  else closeCtxSubNow();
}
/** 点击带 ▸ 的项：不等 hover 延迟，立刻展开（触屏 / 手快点击都得有反应） */
function onCtxSubClick(kind: 'tag' | 'untag', event: MouseEvent): void {
  const anchor = event.currentTarget as HTMLElement | null;
  if (anchor) showCtxSub(kind, anchor, 0);
}
/** 鼠标离开主菜单 / 子菜单后延迟收起，给「横穿那道缝」留出时间 */
function scheduleCtxSubClose(): void {
  window.clearTimeout(ctxHoverTimer);
  ctxHoverTimer = setTimeout(() => {
    ctxSub.value = null;
  }, 200);
}
function keepCtxSubOpen(): void {
  window.clearTimeout(ctxHoverTimer);
}
function closeCtxSubNow(): void {
  window.clearTimeout(ctxHoverTimer);
  ctxSub.value = null;
  // 收起子菜单时顺手把「就地新建」的输入态清掉，下次展开是干净的
  ctxNewTagEditing.value = false;
  ctxNewTagDraft.value = '';
}
/** 子菜单底部点「＋ 新建分类…」：原地换成输入框，比再弹一层面板少一次跳转 */
function beginCtxNewTag(): void {
  ctxNewTagEditing.value = true;
  ctxNewTagDraft.value = '';
  void nextTick(() => ctxNewTagInput.value?.focus());
}
function cancelCtxNewTag(): void {
  ctxNewTagEditing.value = false;
  ctxNewTagDraft.value = '';
}
/** 回车提交：先建分类，成功就立刻把它贴给当前目标，失败保留输入让用户改 */
async function commitCtxNewTag(): Promise<void> {
  const name = ctxNewTagDraft.value.trim();
  const names = ctxTargets();
  if (!name || ctxTagBusy.value) return;
  ctxTagBusy.value = true;
  try {
    const result = await window.api.createTagGroup(name);
    if (!result.ok) {
      notify(result.message ?? '新建分类失败', 'err');
      return;
    }
    await loadTagGroups();
    closeCtxMenu();
    if (names.length > 0) await applyTagTo(names, result.name ?? name);
  } finally {
    ctxTagBusy.value = false;
  }
}
function closeCtxMenu(): void {
  closeCtxSubNow();
  ctxMenu.value = null;
}
async function ctxApplyTag(tag: string): Promise<void> {
  const names = ctxTargets();
  closeCtxMenu();
  if (names.length === 0) return;
  await applyTagTo(names, tag);
}
async function ctxRemoveTag(tag: string): Promise<void> {
  const names = ctxTargets();
  closeCtxMenu();
  if (names.length === 0) return;
  await removeTagFrom(names, tag);
}
async function ctxClearTags(): Promise<void> {
  const names = ctxTargets();
  closeCtxMenu();
  if (names.length === 0) return;
  await clearTagsOf(names);
}
/** 子菜单里「新建 / 管理分类…」：直接开管理弹窗，建完回来再点一次归为分类 */
function ctxNewTag(): void {
  closeCtxMenu();
  openTagPanel();
}
/** 这个模组关联的 N 网编号；没有关联时菜单里的「打开 N 网页面」置灰 */
function modPageId(mod: InstalledMod): number | null {
  // 手动关联优先，其次 info.json 里作者写的 homepage —— 和详情页用的是同一套判定
  const id = effectiveModId(mod);
  return id && id > 0 ? id : null;
}
async function ctxToggle(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (mod) await toggleMod(mod);
}
/** 右键菜单里的「编辑信息」：关掉菜单再开弹窗，否则遮罩会盖住弹窗 */
function ctxEditMod(): void {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (mod) openEdit(mod);
}
async function ctxOpenFolder(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (!mod) return;
  const result = await window.api.openModFolder(mod.folder);
  if (!result.ok) notify(result.message ?? '打不开文件夹', 'err');
}
async function ctxOpenPage(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (!mod) return;
  const id = modPageId(mod);
  if (!id) {
    notify('这个模组还没关联 N 网，先点详情里的「关联 N 网」', 'err');
    return;
  }
  await openModPage(id);
}
async function ctxCopyFolder(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (!mod) return;
  try {
    await navigator.clipboard.writeText(mod.folder);
    notify(`已复制目录名 ${mod.folder}`);
  } catch {
    notify('复制失败，剪贴板不可用', 'err');
  }
}
async function ctxMoveTop(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (!mod) return;
  if (mod.orderIndex === null) {
    notify('这个模组还没登记进顺序文件，先到顺序页加上', 'err');
    return;
  }
  if (isReservedFolder(mod.folder)) {
    notify(`${mod.folder} 是 DML 的框架目录，不该出现在加载顺序里`, 'err');
    return;
  }
  const result = await window.api.moveToTop([mod.folder]);
  if (!result.ok) {
    notify(result.message ?? '挪动失败', 'err');
    return;
  }
  notify(`已把 ${zhNameOf(mod.folder) || mod.folder} 移到最前面`);
  await refresh();
}
async function ctxMoveBottom(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (!mod) return;
  if (mod.orderIndex === null) {
    notify('这个模组还没登记进顺序文件，先到顺序页加上', 'err');
    return;
  }
  if (isReservedFolder(mod.folder)) {
    notify(`${mod.folder} 是 DML 的框架目录，不需要也不能排进加载顺序`, 'err');
    return;
  }
  // 目标位置用「当前顺序里的最后一个下标」；模组自己已经是最后一个就不动
  const last = orderMods.value.length - 1;
  if (last < 0 || mod.orderIndex === last) return;
  const result = await window.api.moveMod(mod.folder, last);
  if (!result.ok) {
    notify(result.message ?? '挪动失败', 'err');
    return;
  }
  notify(`已把 ${zhNameOf(mod.folder) || mod.folder} 移到最后面`);
  await refresh();
}
async function ctxUninstall(): Promise<void> {
  const mod = ctxMenu.value?.mod;
  ctxMenu.value = null;
  if (mod) await uninstall(mod);
}
/* ---------------- 已安装页批量启停 ---------------- */
/** 勾选的目录名。只存名字，真正的可勾选项由 pickable 现算，筛选一变自动跟着变 */
const picked = ref<string[]>([]);
const bulkBusy = ref(false);
/**
 * 行级操作的互斥锁：单个启停、↑↓ 挪位、依赖修复、卸载都读同一份磁盘顺序，
 * 并发会按旧数据算位置，结果挪一格或挪错。一次只让一个进来。
 */
const rowBusy = ref(false);
/** 只有登记在 mod_load_order.txt 里的模组才能启停，其余的连行都没有，没有可改的东西 */
const pickable = computed(() => filtered.value.filter((m) => m.orderIndex !== null).map((m) => m.folder));
/** 勾了但被筛选条件藏起来的项不算数，免得点了「禁用」动到看不见的模组 */
const pickedValid = computed(() => picked.value.filter((folder) => pickable.value.includes(folder)));
const allPicked = computed(() => pickable.value.length > 0 && pickable.value.every((f) => picked.value.includes(f)));
const somePicked = computed(() => pickedValid.value.length > 0 && !allPicked.value);
/** 范围选择的锚点：最后一次单击 / Ctrl 单击的那一行，Shift 连选从它算起 */
const pickAnchor = ref<string | null>(null);
function togglePick(folder: string): void {
  pickAnchor.value = folder;
  picked.value = picked.value.includes(folder)
    ? picked.value.filter((f) => f !== folder)
    : [...picked.value, folder];
}
/**
 * 行的鼠标多选，口径和 Windows 资源管理器一致：
 *  - 单击：详情切过去，批量选择清空，这一行成为锚点
 *  - Ctrl+单击：加选 / 减选；第一次 Ctrl 时会把锚点那行一起带上，所以「点 A 再 Ctrl 点 B」是选两行
 *  - Shift+单击：从锚点连到这一行（含两端），替换掉原来的批量选择；锚点不动，可以反复伸缩
 * 未登记进顺序文件的模组不能参与批量操作（批量条只认 pickable），Ctrl / Shift 时直接跳过它。
 */
function onRowClick(mod: InstalledMod, ev: MouseEvent): void {
  selected.value = mod.folder;
  const idx = filtered.value.findIndex((m) => m.folder === mod.folder);
  const anchorIdx = pickAnchor.value ? filtered.value.findIndex((m) => m.folder === pickAnchor.value) : -1;
  // Shift 连选：锚点被筛选藏掉了就退化成普通单击
  if (ev.shiftKey && anchorIdx >= 0 && idx >= 0) {
    const from = Math.min(anchorIdx, idx);
    const to = Math.max(anchorIdx, idx);
    picked.value = filtered.value
      .slice(from, to + 1)
      .map((m) => m.folder)
      .filter((f) => pickable.value.includes(f));
    return;
  }
  if (ev.ctrlKey || ev.metaKey) {
    if (!pickable.value.includes(mod.folder)) return;
    const next = picked.value.includes(mod.folder)
      ? picked.value.filter((f) => f !== mod.folder)
      : [...picked.value, mod.folder];
    const anchor = pickAnchor.value;
    // 第一次 Ctrl：把上一次单击的那行也加进来，否则用户会少选一行
    if (anchor && anchor !== mod.folder && pickable.value.includes(anchor) && !next.includes(anchor)) {
      next.push(anchor);
    }
    picked.value = next;
    pickAnchor.value = mod.folder;
    return;
  }
  picked.value = [];
  pickAnchor.value = mod.folder;
}
function togglePickAll(): void {
  picked.value = allPicked.value ? [] : [...pickable.value];
}
function clearPick(): void {
  picked.value = [];
}
async function bulkToggle(enabled: boolean): Promise<void> {
  const names = pickedValid.value;
  if (names.length === 0) return;
  bulkBusy.value = true;
  try {
    const result = await window.api.setManyEnabled(names, enabled);
    if (!result.ok) {
      notify(result.message ?? '批量操作失败', 'err');
      return;
    }
    const changed = result.changedNames?.length ?? 0;
    const missing = result.missing?.length ?? 0;
    let message = enabled ? `已启用 ${changed} 个模组（顺序文件已备份）` : `已禁用 ${changed} 个模组（顺序文件已备份）`;
    // 没登记进顺序文件的模组改不了，这种情况得说清楚是哪几个，否则用户会以为漏了
    if (missing > 0) message += `，${missing} 个不在加载顺序里没动`;
    notify(message);
    clearPick();
    await refresh();
  } finally {
    bulkBusy.value = false;
  }
}
async function bulkUninstall(): Promise<void> {
  const names = pickedValid.value;
  if (names.length === 0 || bulkBusy.value) return;
  bulkBusy.value = true;
  try {
    // 确认框由主进程弹：一次列出全部清单，取消在左卸载在右
    const result = await window.api.uninstallMany(names);
    if (!result.ok) {
      if (result.message !== '已取消') notify(result.message ?? '批量卸载失败', 'err');
      return;
    }
    const failed = result.failed ?? [];
    let message = `已卸载 ${result.removed ?? 0} 个，文件夹都在回收站`;
    if (failed.length > 0) {
      const head = failed.slice(0, 3).map((f) => f.folder).join(locale.value === 'zh' ? '、' : ', ');
      message += `；${failed.length} 个没卸掉：${head}${failed.length > 3 ? '…' : ''}`;
    }
    notify(message, failed.length > 0 ? 'err' : 'ok', 6000);
    // 详情面板正看着的模组被删了，留着会显示一个已经不存在的条目
    if (selected.value && names.includes(selected.value)) selected.value = null;
    clearPick();
    await refresh();
  } finally {
    bulkBusy.value = false;
  }
}
/* ---------------- 分类标签 ----------------
 * 键是 mods/ 下的目录名（不是模组显示名）：改名、换版本都不影响标签归属。
 * 存储在主进程的 mod-tags.json，卸载时会顺手清掉，避免下次装同名模组带着旧分类。
 *
 * 分类本身是一份独立清单（tag-groups.json）：先建好、再往上贴。
 * 批量条、右键菜单、编辑弹窗都从清单里选，不再要求每次重敲名字。
 */
const modTags = ref<Record<string, string[]>>({});
/** 分类清单：顺序就是创建顺序，筛选下拉与批量条都按这个顺序排 */
const tagGroups = ref<string[]>([]);
const tagCounts = ref<Record<string, number>>({});
const tagFilter = ref<'all' | 'none' | string>('all');
const tagBusy = ref(false);
/* 批量条上的两个下拉：贴分类 / 移出分类 */
const bulkTagPick = ref<string | null>(null);
const bulkTagRemove = ref<string | null>(null);
/* 分类管理弹窗 */
const tagPanelOpen = ref(false);
const tagNewDraft = ref('');
const tagRenaming = ref<string | null>(null);
const tagRenameDraft = ref('');
const tagDeleteFor = ref<string | null>(null);
const tagPanelBusy = ref(false);
async function loadModTags(): Promise<void> {
  const result = await window.api.getModTags();
  if (result.ok) modTags.value = result.tags;
  await loadTagGroups();
}
async function loadTagGroups(): Promise<void> {
  const result = await window.api.tagGroups();
  if (!result.ok) return;
  tagGroups.value = result.groups;
  tagCounts.value = result.counts;
}
/** 分类名对计数时忽略大小写，避免「UI / ui」被算成两类 */
function tagCountOf(name: string): number {
  const key = name.toLowerCase();
  const hit = Object.keys(tagCounts.value).find((k) => k.toLowerCase() === key);
  return hit ? tagCounts.value[hit] : 0;
}
/** 清单 + 已在用但没登记的（老数据没迁完时兜底），按清单顺序排 */
const allTags = computed(() => {
  const names: string[] = [];
  const push = (raw: string): void => {
    const name = raw.trim();
    if (!name) return;
    if (names.some((n) => n.toLowerCase() === name.toLowerCase())) return;
    names.push(name);
  };
  for (const name of tagGroups.value) push(name);
  for (const tags of Object.values(modTags.value)) for (const tag of tags) push(tag);
  return names.map((name) => ({ name, count: tagCountOf(name) }));
});
const untaggedCount = computed(() => mods.value.filter((m) => (modTags.value[m.folder] ?? []).length === 0).length);
const tagOptions = computed(() => [
  { label: t('installed.allCategories'), value: 'all' },
  { label: t('installed.untaggedN', { n: untaggedCount.value }), value: 'none' },
  ...allTags.value.map((tg) => ({ label: `${tg.name} (${tg.count})`, value: tg.name })),
]);
/** 下拉里的分类项：统一「名字 （N 个）」的写法 */
const tagGroupOptions = computed(() =>
  allTags.value.map((tg) => ({ label: tg.count > 0 ? `${tg.name}（${tg.count}）` : tg.name, value: tg.name })),
);
/** 编辑弹窗里那一排快捷 chip：直接列出已建分类，点一下就加上 */
const quickTagNames = computed(() => allTags.value.slice(0, 12).map((tg) => tg.name));
/** 这批模组身上出现过的分类（带「N 个」），批量条与右键移出菜单共用 */
function tagOptionsOf(folders: string[]): { label: string; value: string }[] {
  const counts = new Map<string, number>();
  const seenKeys = new Map<string, string>();
  for (const folder of folders) {
    const localSeen = new Set<string>();
    for (const tag of tagsOf(folder)) {
      const key = tag.toLowerCase();
      if (localSeen.has(key)) continue;
      localSeen.add(key);
      const label = seenKeys.get(key) ?? tag;
      seenKeys.set(key, label);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return [...counts.entries()].map(([name, count]) => ({ label: `${name}（${count}）`, value: name }));
}
/** 选中的这批模组身上出现过的分类，用于「移出分类」下拉 */
const pickedTagOptions = computed(() => tagOptionsOf(pickedValid.value));
function tagsOf(folder: string): string[] {
  return modTags.value[folder] ?? [];
}
/* ---------------- 编辑模组弹窗 ----------------
 * 以前改点东西得：选中行 → 滚右侧详情 → 找到对应区块 → 点「修改」，
 * 改版本号、补 N 网编号、贴分类堆在三个不同的地方。这里合成一屏：
 * 能改的都摆在同一张表单里，改不动的（目录、大小、顺序位次、依赖）以只读键值列出。
 */
interface EditForm {
  name: string;
  version: string;
  author: string;
  description: string;
  link: string;
  tags: string[];
}
const editFor = ref<string | null>(null);
const editForm = ref<EditForm>({ name: '', version: '', author: '', description: '', link: '', tags: [] });
const editOrigin = ref<EditForm>({ name: '', version: '', author: '', description: '', link: '', tags: [] });
const editTagDraft = ref('');
const editBusy = ref(false);
const editError = ref('');
const editTarget = computed(() => mods.value.find((m) => m.folder === editFor.value) ?? null);
/** N 网关联的「当前生效值」：手动关联优先，其次 info.json 里的 homepage */
function linkValueOf(mod: InstalledMod): string {
  return modLinks.value[mod.folder]?.url ?? mod.homepage ?? '';
}
function openEdit(mod: InstalledMod): void {
  const snapshot: EditForm = {
    name: mod.name ?? '',
    version: mod.version ?? '',
    author: mod.author ?? '',
    description: mod.description ?? '',
    link: linkValueOf(mod),
    tags: [...tagsOf(mod.folder)],
  };
  editFor.value = mod.folder;
  editForm.value = { ...snapshot, tags: [...snapshot.tags] };
  editOrigin.value = { ...snapshot, tags: [...snapshot.tags] };
  editTagDraft.value = '';
  editError.value = '';
}
function closeEdit(): void {
  if (editBusy.value) return;
  editFor.value = null;
  editError.value = '';
}
/**
 * 这一项现在是不是「本机自定义」—— 决定表格里标不标、能不能点还原 */
function overrideActive(field: OverrideField): boolean {
  return Boolean(editTarget.value?.overridden?.includes(field));
}
/**
 * 真正「改过」的项：值和作者原值一样的覆盖不算 ——
 * 早期从 N 网补全时会把原值也写进 mod-overrides.json，标「自定」只会让人误以为改过。
 */
/**
 * 本机记录里的字段（含「原文没写、本机补全」的那种），只读栏照着列 */
function localRecordFields(mod: InstalledMod | null): OverrideField[] {
  return (mod?.overridden ?? []) as OverrideField[];
}
/** 列表里那颗「自定」只标一件事：这个名字是我改的，其余字段进弹窗里看 */
function localNameCustom(mod: InstalledMod | null): boolean {
  if (!mod || !mod.overridden?.includes('name')) return false;
  const raw = String(mod.origin?.name ?? '').trim();
  if (raw === '') return true;
  return String(mod.name ?? '').trim() !== raw;
}
/** 作者写的原值。没被改过就没有对照行，省得每行都多一句废话 */
function overrideRawOf(field: OverrideField): string {
  const raw = editTarget.value?.origin?.[field];
  return typeof raw === 'string' ? raw : '';
}
/**
 * 单项还原：只清这一个字段的覆盖，其它自定义留着。
 * 不关弹窗 —— 用户可能只是想「先把名字改回去，简介再看看」。
 */
async function resetOverride(field: OverrideField): Promise<void> {
  const folder = editFor.value;
  if (!folder || editBusy.value) return;
  editBusy.value = true;
  editError.value = '';
  try {
    const res = await window.api.setModOverride(folder, { [field]: null });
    if (!res.ok) {
      editError.value = res.message ?? t('installed.errRestore');
      return;
    }
    editForm.value = { ...editForm.value, [field]: '' };
    editOrigin.value = { ...editOrigin.value, [field]: '' };
    await refresh();
    notify(`已还原${t(OVERRIDE_LABELS[field])}：回到作者写的原值`);
  } finally {
    editBusy.value = false;
  }
}
function editTagAdd(): void {
  const tag = editTagDraft.value.trim();
  if (!tag) return;
  if (editForm.value.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
    editTagDraft.value = '';
    return;
  }
  if (editForm.value.tags.length >= 12) {
    editError.value = t('installed.errTagLimit');
    return;
  }
  editForm.value.tags = [...editForm.value.tags, tag];
  editTagDraft.value = '';
}
function editTagRemove(tag: string): void {
  editForm.value.tags = editForm.value.tags.filter((t) => t !== tag);
}
/** 快捷分类按钮：和输入框走同一套上限/去重 */
function editTagQuick(tag: string): void {
  editTagDraft.value = tag;
  editTagAdd();
}
/** 表单里有哪几项和打开时不一样 */
const editDirty = computed(() => {
  const a = editForm.value;
  const b = editOrigin.value;
  return {
    name: a.name.trim() !== (b.name ?? '').trim(),
    version: a.version.trim() !== (b.version ?? '').trim(),
    author: a.author.trim() !== (b.author ?? '').trim(),
    description: a.description.trim() !== (b.description ?? '').trim(),
    link: a.link.trim() !== (b.link ?? '').trim(),
    tags: a.tags.join('|') !== b.tags.join('|'),
  };
});
const editDirtyCount = computed(() => Object.values(editDirty.value).filter(Boolean).length);
async function saveEdit(): Promise<void> {
  const folder = editFor.value;
  const mod = editTarget.value;
  if (!folder || !mod || editBusy.value) return;
  const dirty = editDirty.value;
  if (editDirtyCount.value === 0) {
    notify('没有改动');
    return;
  }
  editBusy.value = true;
  editError.value = '';
  const failed: string[] = [];
  try {
    // 1) 手填信息：清空 = 撤销这一项，回到作者写的原值
    const patch: Partial<Record<'name' | 'version' | 'author' | 'description', string | null>> = {};
    for (const field of ['name', 'version', 'author', 'description'] as const) {
      if (!dirty[field]) continue;
      const value = editForm.value[field].trim();
      patch[field] = value === '' ? null : value;
    }
    if (Object.keys(patch).length > 0) {
      const res = await window.api.setModOverride(folder, patch);
      if (!res.ok) failed.push(res.message ?? t('installed.errSaveInfo'));
    }
    // 2) N 网关联：留空就是解除
    if (dirty.link) {
      const link = editForm.value.link.trim();
      const res = await window.api.setModLink(folder, link);
      if (!res.ok) failed.push(res.message ?? t('installed.errSaveLink'));
      /**
       * 填上编号就立刻摘掉「未关联」标记：用户是按那句提示去填的，
       * 保存完标记还挂在那儿会让人以为没生效。
       * 清空的情况不动集合 —— 也许 info.json 自带主页，下次检查更新会给出准话。
       */
      else if (link) {
        const next = new Set(unlinkedFolders.value);
        next.delete(folder.toLowerCase());
        unlinkedFolders.value = next;
      }
    }
    // 3) 分类
    if (dirty.tags) {
      const res = await window.api.setModTags(folder, editForm.value.tags);
      if (!res.ok) failed.push(res.message ?? t('installed.errSaveTag'));
      else if (res.tags && res.tags.length > 0) modTags.value = { ...modTags.value, [folder]: res.tags };
      else {
        const next = { ...modTags.value };
        delete next[folder];
        modTags.value = next;
      }
    }
    if (failed.length > 0) {
      editError.value = failed.join('；');
      return;
    }
    notify(`已保存 ${editDirtyCount.value} 项本机设置`);
    editFor.value = null;
    await refresh();
  } finally {
    editBusy.value = false;
  }
}
/* 给一批模组贴分类：批量条与右键共用 */
async function applyTagTo(names: string[], raw: string): Promise<void> {
  const tag = (raw ?? '').trim();
  if (!tag || names.length === 0 || tagBusy.value) return;
  tagBusy.value = true;
  try {
    const result = await window.api.addTagMany(names, tag);
    if (!result.ok) {
      notify(result.message ?? '贴分类失败', 'err');
      return;
    }
    const changed = result.changed ?? 0;
    const skipped = names.length - changed;
    let message = `已给 ${changed} 个模组贴上「${result.tag}」`;
    if (skipped > 0) message += `，${skipped} 个本来就有`;
    notify(message);
    await loadModTags();
  } finally {
    tagBusy.value = false;
  }
}
/** 从一批模组上摘掉某个分类 —— 「全选贴错了怎么撤」就是这个 */
async function removeTagFrom(names: string[], raw: string): Promise<void> {
  const tag = (raw ?? '').trim();
  if (!tag || names.length === 0 || tagBusy.value) return;
  tagBusy.value = true;
  try {
    const result = await window.api.removeTagMany(names, tag);
    if (!result.ok) {
      notify(result.message ?? '移出分类失败', 'err');
      return;
    }
    notify(`已从 ${result.changed ?? 0} 个模组上取下「${tag}」`);
    await loadModTags();
  } finally {
    tagBusy.value = false;
  }
}
/** 清空一批模组的全部分类；分类定义本身还留在清单里 */
async function clearTagsOf(names: string[]): Promise<void> {
  if (names.length === 0 || tagBusy.value) return;
  tagBusy.value = true;
  try {
    const result = await window.api.clearTagMany(names);
    if (!result.ok) {
      notify(result.message ?? '清空分类失败', 'err');
      return;
    }
    notify(`已清空 ${result.changed ?? 0} 个模组的分类`);
    await loadModTags();
  } finally {
    tagBusy.value = false;
  }
}
/** 批量条：下拉里选中即应用，不再要求手输 */
async function applyTagToPicked(raw: string | null): Promise<void> {
  try {
    await applyTagTo(pickedValid.value, raw ?? '');
  } finally {
    bulkTagPick.value = null;
  }
}
async function removeTagFromPicked(raw: string | null): Promise<void> {
  try {
    await removeTagFrom(pickedValid.value, raw ?? '');
  } finally {
    bulkTagRemove.value = null;
  }
}
async function clearTagsFromPicked(): Promise<void> {
  await clearTagsOf(pickedValid.value);
}
/* ---------------- 分类管理弹窗 ---------------- */
function openTagPanel(): void {
  tagPanelOpen.value = true;
  tagNewDraft.value = '';
  tagRenaming.value = null;
  tagDeleteFor.value = null;
}
function closeTagPanel(): void {
  if (tagPanelBusy.value) return;
  tagPanelOpen.value = false;
  tagRenaming.value = null;
  tagDeleteFor.value = null;
}
async function createTagGroup(): Promise<void> {
  const name = tagNewDraft.value.trim();
  if (!name || tagPanelBusy.value) return;
  tagPanelBusy.value = true;
  try {
    const result = await window.api.createTagGroup(name);
    if (!result.ok) {
      notify(result.message ?? '新建分类失败', 'err');
      return;
    }
    if (result.groups) tagGroups.value = result.groups;
    tagNewDraft.value = '';
    await loadTagGroups();
    notify(`已新建分类「${result.name ?? name}」`);
  } finally {
    tagPanelBusy.value = false;
  }
}
function beginRenameTag(name: string): void {
  tagDeleteFor.value = null;
  tagRenaming.value = name;
  tagRenameDraft.value = name;
}
function cancelRenameTag(): void {
  tagRenaming.value = null;
  tagRenameDraft.value = '';
}
async function commitRenameTag(): Promise<void> {
  const from = tagRenaming.value;
  const to = tagRenameDraft.value.trim();
  if (!from || !to || tagPanelBusy.value) return;
  if (to === from) {
    cancelRenameTag();
    return;
  }
  tagPanelBusy.value = true;
  try {
    const result = await window.api.renameTagGroup(from, to);
    if (!result.ok) {
      notify(result.message ?? '改名失败', 'err');
      return;
    }
    if (result.groups) tagGroups.value = result.groups;
    if (result.tags) modTags.value = result.tags;
    // 正在筛这个分类的话，跟着改到新名字，不然筛完就空了
    if (tagFilter.value.toLowerCase() === from.toLowerCase()) tagFilter.value = result.name ?? to;
    await loadTagGroups();
    cancelRenameTag();
    notify(`「${from}」已改名为「${result.name ?? to}」`);
  } finally {
    tagPanelBusy.value = false;
  }
}
/** 删分类：两段式，第一次点变红字「确认删除」，再点才真删 */
async function deleteTagGroup(name: string): Promise<void> {
  if (tagPanelBusy.value) return;
  if (tagDeleteFor.value !== name) {
    tagDeleteFor.value = name;
    return;
  }
  tagPanelBusy.value = true;
  try {
    const result = await window.api.deleteTagGroup(name);
    if (!result.ok) {
      notify(result.message ?? '删除失败', 'err');
      return;
    }
    if (result.groups) tagGroups.value = result.groups;
    if (result.tags) modTags.value = result.tags;
    if (tagFilter.value.toLowerCase() === name.toLowerCase()) tagFilter.value = 'all';
    await loadTagGroups();
    tagDeleteFor.value = null;
    notify(`已删除分类「${name}」`);
  } finally {
    tagPanelBusy.value = false;
  }
}
/** 点分类名直接筛出这一类，省得再去上面的下拉里找 */
function filterByTag(name: string): void {
  view.value = 'installed';
  tagFilter.value = name;
  closeTagPanel();
}
async function toggleByName(folder: string, name: string, enabled: boolean) {
  if (rowBusy.value) return;
  rowBusy.value = true;
  try {
    const result = await window.api.setEnabled(folder, !enabled);
    if (!result.ok) {
      notify(result.message ?? '操作失败', 'err');
      return;
    }
    notify(enabled ? `${name} 已禁用（顺序文件已备份）` : `${name} 已启用（顺序文件已备份）`);
    await refresh();
  } finally {
    rowBusy.value = false;
  }
}
async function moveBy(folder: string, delta: number) {
  // 连点两次 ↑ 会把两次都按同一份旧顺序算，结果只挪一格甚至错位；一次只放一个进来。
  // 单步上下移也走 applyMove：目标用相邻行的名字，不碰索引
  if (rowBusy.value || dragBusy.value) return;
  const list = orderNames();
  const index = list.findIndex((n) => n === folder);
  if (index < 0) return;
  const neighbor = list[index + delta];
  if (!neighbor) return;
  await applyMove([folder], neighbor, delta < 0 ? 'before' : 'after');
}
async function openFolder(mod: InstalledMod) {
  const result = await window.api.openModFolder(mod.folder);
  if (!result.ok) notify(result.message ?? '打开失败', 'err');
}
/* ---------------- 加载顺序页：勾选、拖拽、自动排序 ---------------- */
/** 勾选的模组名；勾了多个再拖其中一个，就是整组搬 */
const orderPicked = ref<string[]>([]);
/** 正在拖的这组名字，用于给被拖的行打标记 */
const dragNames = ref<string[]>([]);
/** 落点所在的行与上/下半边，只负责画那条插入线 */
const dropRow = ref<string | null>(null);
const dropSide = ref<'top' | 'bottom' | null>(null);
/** 落在列表空白处：上沿 = 置顶、下沿 = 置底 */
const dropEdge = ref<'top' | 'bottom' | null>(null);
/** 落点非法（拖到自己或选中组里）：整行列表给一层红色提示，不画插入线 */
const dropBad = ref(false);
const dragBusy = ref(false);
/** 列表滚动容器：拖到上下边缘时自动滚，否则几十行根本拖不到头 */
const orderListEl = ref<HTMLElement | null>(null);
let dragScrollAt = 0;
/** 每次改顺序前的旧序列，Ctrl+Z 逐级回退（只在本次运行内有效） */
const orderHistory = ref<string[][]>([]);
/** 进入顺序页时的原始序列，「恢复初始」用它对照 */
const orderBaseline = ref<string[]>([]);
/** 刚落到新位置的行，短暂高亮 */
const orderFlash = ref<string[]>([]);
let orderFlashTimer = 0;
const orderEnabledCount = computed(() => orderMods.value.filter((e) => e.enabled).length);
/**
 * 顺序页的「这行有问题吗」。
 *
 * issues 里一条一个名字；这里按名字索引一次，行上就能直接标出来 ——
 * 以前只有右栏一堆文字，40 行里哪几行出问题得自己一行行对。
 */
const issueByName = computed(() => {
  const map = new Map<string, typeof issues.value>();
  for (const issue of issues.value) {
    const list = map.get(issue.name) ?? [];
    list.push(issue);
    map.set(issue.name, list);
  }
  return map;
});
function issuesOfName(name: string) {
  return issueByName.value.get(name) ?? [];
}
/** 顺序行的「⋯」菜单：置顶 / 置底 / 移动到某行上下方 / 打开文件夹 */
const ORDER_ROW_MENU = computed(() => [
  { label: t('order.menuTop'), key: 'top' },
  { label: t('order.menuBottom'), key: 'bottom' },
  { type: 'divider' as const, key: 'd1' },
  { label: t('order.menuBefore'), key: 'before' },
  { label: t('order.menuAfter'), key: 'after' },
  { type: 'divider' as const, key: 'd2' },
  { label: t('ctx.openFolder'), key: 'folder' },
]);

/** 当前列表的顺序（名字数组，和顺序文件里的写法一致） */
function orderNames(): string[] {
  return orderMods.value.map((e) => e.name);
}
/** 某个入口要搬的组：点在已勾选的行上就是整组，否则只搬它自己 */
function groupFor(name: string): string[] {
  if (orderPicked.value.includes(name) && orderPicked.value.length > 1) {
    // 按列表顺序取，保证组内相对顺序和用户看到的一致
    return orderNames().filter((n) => orderPicked.value.includes(n));
  }
  return [name];
}
function rememberOrder(): void {
  orderHistory.value = [...orderHistory.value.slice(-29), orderNames()];
}
function flashOrderRows(names: string[]): void {
  orderFlash.value = [...names];
  window.clearTimeout(orderFlashTimer);
  orderFlashTimer = window.setTimeout(() => {
    orderFlash.value = [];
  }, 1400);
}
/**
 * 唯一的一次「移动」：先本地算一遍，没变化就静默返回（不发 IPC、不写盘、不弹提示），
 * 有变化才落盘，成功后刷新并高亮新位置。
 */
async function applyMove(ids: string[], targetId: string | null, position: MovePosition): Promise<boolean> {
  if (rowBusy.value || dragBusy.value) return false;
  const probe = moveMods(orderNames(), ids, targetId, position);
  if (!probe.changed) {
    // 「已经在这个位置了」不算失败，完全不用打扰用户；目标在组里这种才值得说一句
    if (probe.reason && probe.reason !== '已经在这个位置了') notify(probe.reason, 'ok', 2600);
    return false;
  }
  rememberOrder();
  dragBusy.value = true;
  try {
    const result = await window.api.moveGroup(ids, targetId, position);
    if (!result.ok) {
      orderHistory.value.pop();
      notify(result.message ?? t('order.moveFail'), 'err');
      return false;
    }
    if (result.changed === false) {
      // 主进程看到的文件内容和界面不一致（比如别人刚改过）：没写盘，历史也撤回去
      orderHistory.value.pop();
      return false;
    }
    await refresh();
    flashOrderRows(result.moved ?? ids);
    notify(ids.length > 1 ? t('order.movedN', { n: ids.length }) : t('order.movedOne'));
    return true;
  } finally {
    dragBusy.value = false;
  }
}
async function undoOrder(): Promise<void> {
  if (rowBusy.value || dragBusy.value) return;
  const last = orderHistory.value[orderHistory.value.length - 1];
  if (!last) {
    notify(t('order.undoEmpty'), 'ok', 2400);
    return;
  }
  // 必须是普通数组：ref 里的数组是响应式代理，直接过 IPC 会报「could not be cloned」
  const target = [...last];
  dragBusy.value = true;
  try {
    const result = await window.api.applyOrder(target);
    if (!result.ok) {
      notify(result.message ?? t('order.undoFail'), 'err');
      return;
    }
    orderHistory.value = orderHistory.value.slice(0, -1);
    await refresh();
    flashOrderRows(target);
    notify(t('order.undoDone'));
  } finally {
    dragBusy.value = false;
  }
}
async function restoreBaselineOrder(): Promise<void> {
  const base = [...orderBaseline.value];
  if (base.length === 0 || rowBusy.value || dragBusy.value) return;
  if (base.join('\n') === orderNames().join('\n')) {
    notify(t('order.restoreSame'), 'ok', 2400);
    return;
  }
  rememberOrder();
  dragBusy.value = true;
  try {
    const result = await window.api.applyOrder(base);
    if (!result.ok) {
      orderHistory.value.pop();
      notify(result.message ?? t('order.restoreFail'), 'err');
      return;
    }
    await refresh();
    flashOrderRows(base);
    notify(t('order.restoreDone'));
  } finally {
    dragBusy.value = false;
  }
}
/** 顺序和进入页面时不一样就挂个「已修改」标记，旁边给撤销和恢复 */
const orderDirty = computed(() => {
  const base = orderBaseline.value;
  if (base.length === 0) return false;
  const now = orderNames();
  return base.length !== now.length || base.some((n, i) => n !== now[i]);
});
/** 指定位置移动：弹窗里选一个目标行，插到它上方或下方 */
const moveTo = ref<{ open: boolean; mode: 'before' | 'after'; ids: string[] }>({
  open: false,
  mode: 'before',
  ids: [],
});
const moveToQuery = ref('');
function openMoveTo(mode: 'before' | 'after', name: string): void {
  const ids = groupFor(name);
  if (orderMods.value.length - ids.length <= 0) {
    notify(t('order.moveToNoTarget'), 'err');
    return;
  }
  moveTo.value = { open: true, mode, ids };
  moveToQuery.value = '';
}
function closeMoveTo(): void {
  moveTo.value = { ...moveTo.value, open: false };
}
/** 候选目标：排除移动组自己；名字、目录名、中文名都能搜 */
const moveToCandidates = computed(() => {
  const q = moveToQuery.value.trim().toLowerCase();
  const skip = new Set(moveTo.value.ids);
  return orderMods.value
    .map((entry, index) => ({ entry, pos: index + 1 }))
    .filter(({ entry }) => !skip.has(entry.name))
    .filter(({ entry, pos }) => {
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (zhNameOf(entry.name) || '').toLowerCase().includes(q) ||
        `${pos}` === q
      );
    });
});
async function pickMoveTarget(name: string): Promise<void> {
  // 同上：弹窗里的 ids 是响应式代理，先拷成普通数组再走 IPC
  const ids = [...moveTo.value.ids];
  const mode = moveTo.value.mode;
  closeMoveTo();
  await applyMove(ids, name, mode);
}
async function onOrderRowMenu(key: string, entry: OrderEntry): Promise<void> {
  if (key === 'folder') {
    const mod = mods.value.find((m) => m.folder === entry.name);
    if (mod) await openFolder(mod);
    else notify(t('order.folderGone'), 'err');
    return;
  }
  const ids = groupFor(entry.name);
  if (key === 'top') {
    await applyMove(ids, null, 'start');
    return;
  }
  if (key === 'bottom') {
    await applyMove(ids, null, 'end');
    return;
  }
  if (key === 'before' || key === 'after') openMoveTo(key, entry.name);
}
/** 跳到下一行有问题的模组：把那一行滚进视野并闪一下 */
function jumpToNextIssue(): void {
  const rows = [...document.querySelectorAll<HTMLElement>('.order-list .orow')];
  const bad = rows.filter((row) => row.classList.contains('has-issue'));
  if (bad.length === 0) {
    notify('顺序页里没有标出来的问题行');
    return;
  }
  const from = jumpCursor.value % bad.length;
  jumpCursor.value = from + 1;
  const el = bad[from];
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('flash');
  window.setTimeout(() => el.classList.remove('flash'), 1200);
}
const jumpCursor = ref(0);
/** 顺序页范围选择的锚点，口径和已安装页一样 */
const orderPickAnchor = ref<string | null>(null);
function toggleOrderPick(name: string): void {
  orderPickAnchor.value = name;
  orderPicked.value = orderPicked.value.includes(name)
    ? orderPicked.value.filter((n) => n !== name)
    : [...orderPicked.value, name];
}
/**
 * 顺序页的行点击多选，和已安装页同一套：
 *  - 单击：只选这一行（整组拖动的起点）
 *  - Ctrl+单击：加选 / 减选；第一次 Ctrl 会把上一次单击的那行一起带上
 *  - Shift+单击：从锚点连到这一行（含两端），替换原来的选择，锚点不动
 * 行内开关 / ↑↓ / ⋯ 这些控件的 click 都 stop 过，点它们不会把多选清掉。
 */
function onOrderRowClick(entry: OrderEntry, ev: MouseEvent): void {
  const idx = orderMods.value.findIndex((e) => e.name === entry.name);
  const anchorIdx = orderPickAnchor.value
    ? orderMods.value.findIndex((e) => e.name === orderPickAnchor.value)
    : -1;
  if (ev.shiftKey && anchorIdx >= 0 && idx >= 0) {
    const from = Math.min(anchorIdx, idx);
    const to = Math.max(anchorIdx, idx);
    orderPicked.value = orderMods.value.slice(from, to + 1).map((e) => e.name);
    return;
  }
  if (ev.ctrlKey || ev.metaKey) {
    const next = orderPicked.value.includes(entry.name)
      ? orderPicked.value.filter((n) => n !== entry.name)
      : [...orderPicked.value, entry.name];
    const anchor = orderPickAnchor.value;
    if (anchor && anchor !== entry.name && !next.includes(anchor)) next.push(anchor);
    orderPicked.value = next;
    orderPickAnchor.value = entry.name;
    return;
  }
  orderPicked.value = [entry.name];
  orderPickAnchor.value = entry.name;
}
/** 顺序页批量启停：走的是已安装页那条 setManyEnabled，提示口径也一致 */
async function bulkOrderToggle(enabled: boolean): Promise<void> {
  const names = orderPicked.value.filter((n) => orderMods.value.some((e) => e.name === n));
  if (names.length === 0 || rowBusy.value) return;
  rowBusy.value = true;
  try {
    const result = await window.api.setManyEnabled(names, enabled);
    if (!result.ok) {
      notify(result.message ?? '批量操作失败', 'err');
      return;
    }
    const changed = result.changedNames?.length ?? 0;
    const missing = result.missing?.length ?? 0;
    let message = enabled ? `已启用 ${changed} 个模组（顺序文件已备份）` : `已禁用 ${changed} 个模组（顺序文件已备份）`;
    if (missing > 0) message += `，${missing} 个没动`;
    notify(message);
    orderPicked.value = [];
    await refresh();
  } finally {
    rowBusy.value = false;
  }
}
function clearOrderPick(): void {
  orderPicked.value = [];
}
function clearDrag(): void {
  dragNames.value = [];
  dropRow.value = null;
  dropSide.value = null;
  dropEdge.value = null;
  dropBad.value = false;
}
/** 拖起来的那一小块预览：整组时写明数量，单条就写名字 */
function makeDragGhost(names: string[]): HTMLElement {
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.textContent =
    names.length > 1 ? t('order.dragGhostN', { n: names.length }) : zhNameOf(names[0]) || names[0];
  document.body.appendChild(ghost);
  return ghost;
}
/**
 * 靠近列表上下边缘时自动滚动。
 * dragover 每秒能来几十次，这里按时间节流：滚太快会越过目标行，滚太慢又拖不到头。
 */
function autoScrollDrag(event: DragEvent): void {
  const el = orderListEl.value;
  if (!el) return;
  const now = performance.now();
  if (now - dragScrollAt < 28) return;
  const rect = el.getBoundingClientRect();
  const EDGE = 48;
  let delta = 0;
  if (event.clientY - rect.top < EDGE) delta = -16;
  else if (rect.bottom - event.clientY < EDGE) delta = 16;
  if (delta === 0) return;
  dragScrollAt = now;
  el.scrollTop += delta;
}
function onOrderDragStart(name: string, event: DragEvent): void {
  if (rowBusy.value) {
    event.preventDefault();
    return;
  }
  // 拖已勾选的行 = 拖整组；拖没勾选的行 = 只拖这一行，顺手清掉旧的选择 ——
  // 否则「我只拖了一行，怎么搬走了三个」这种歧义一定会发生
  const pickedGroup = orderPicked.value.includes(name) && orderPicked.value.length > 1;
  if (!pickedGroup && orderPicked.value.length > 0) orderPicked.value = [];
  dragNames.value = pickedGroup ? orderNames().filter((n) => orderPicked.value.includes(n)) : [name];
  dropRow.value = null;
  dropSide.value = null;
  dropEdge.value = null;
  dropBad.value = false;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    // Firefox 不写 data 就根本不开始拖动
    event.dataTransfer.setData('text/plain', name);
    const ghost = makeDragGhost(dragNames.value);
    event.dataTransfer.setDragImage(ghost, 14, 14);
    // 浏览器要等下一帧才截图，立刻移除会让预览退回原始行
    window.setTimeout(() => ghost.remove(), 0);
  }
}
function onOrderDragOver(name: string, event: DragEvent): void {
  if (dragNames.value.length === 0) return;
  // 拖到自己身上或选中组里：明确禁止，不给插入线，光标显示不可放
  if (dragNames.value.includes(name)) {
    dropBad.value = true;
    dropRow.value = null;
    dropSide.value = null;
    dropEdge.value = null;
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
    return;
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  // 上半边插到本行之前，下半边插到本行之后
  const topHalf = event.clientY - rect.top < rect.height / 2;
  dropBad.value = false;
  dropEdge.value = null;
  dropRow.value = name;
  dropSide.value = topHalf ? 'top' : 'bottom';
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  autoScrollDrag(event);
}
function onOrderDragLeave(name: string): void {
  if (dropRow.value === name) {
    dropRow.value = null;
    dropSide.value = null;
  }
}
/** 落在行的空隙里：第一行以上算置顶，最后一行以下算置底 */
function onOrderListOver(event: DragEvent): void {
  if (dragNames.value.length === 0) return;
  autoScrollDrag(event);
  const el = event.currentTarget as HTMLElement;
  if ((event.target as HTMLElement | null)?.closest?.('.orow')) return;
  const rows = [...el.querySelectorAll<HTMLElement>('.orow:not(.tour-demo)')];
  if (rows.length === 0) return;
  const last = rows[rows.length - 1].getBoundingClientRect();
  const first = rows[0].getBoundingClientRect();
  dropBad.value = false;
  dropRow.value = null;
  dropSide.value = null;
  dropEdge.value = event.clientY > last.bottom ? 'bottom' : event.clientY < first.top ? 'top' : null;
}
async function onOrderDrop(event: DragEvent): Promise<void> {
  const names = [...dragNames.value];
  const bad = dropBad.value;
  let target: string | null = null;
  let position: MovePosition | null = null;
  if (!bad) {
    if (dropEdge.value === 'top') position = 'start';
    else if (dropEdge.value === 'bottom') position = 'end';
    else if (dropRow.value) {
      target = dropRow.value;
      position = dropSide.value === 'top' ? 'before' : 'after';
    }
  }
  clearDrag();
  if (names.length === 0 || !position) return;
  event.preventDefault();
  await applyMove(names, target, position);
}
/* ---------- 自动排序：先只算不写，用户看到移动清单再落盘 ---------- */
type SortMove = { name: string; from: number; to: number };
const sortBusy = ref(false);
const sortPlan = ref<{
  moves: SortMove[];
  missing: string[];
  ruleConstraints?: number;
  pinned?: string[];
} | null>(null);
/**
 * 「不用动」的原因要说清是谁、缺什么。
 * 只说「1 个模组声明了 3 条依赖但都没装」，用户既不知道是哪个模组，也不知道该去装什么。
 */
function sortIdleMessage(r: {
  constraints?: number;
  ruleConstraints?: number;
  declared?: number;
  declarers?: number;
  missingBy?: { name: string; deps: string[] }[];
}): string {
  const constraints = r.constraints ?? 0;
  if (constraints > 0) {
    const rule = r.ruleConstraints ?? 0;
    return rule > 0
      ? t('order.idleSatisfiedRule', { n: constraints, r: rule })
      : t('order.idleSatisfied', { n: constraints });
  }
  const declared = r.declared ?? 0;
  if (declared > 0) {
    const by = r.missingBy ?? [];
    // 缺的依赖没装上，名字库里那点翻译对不上号（搜出来的可能是别的模组），原样给目录名更靠谱；
    // 最多点 3 个模组，多的用「等 N 个」收尾，免得通知糊成一团
    const shown = by
      .slice(0, 3)
      .map(
        (x) =>
          `**${zhNameOf(x.name) || x.name}**（${x.deps.map((d) => `**${d}**`).join('、')}）`,
      );
    const more = by.length > 3 ? ` ${t('order.namesMore', { n: by.length - 3 })}` : '';
    return t('order.idleAllMissing', {
      a: r.declarers ?? 0,
      b: declared,
      list: shown.join('；') + more,
    });
  }
  return t('order.idleNoDecl');
}
async function openAutoSort(): Promise<void> {
  sortBusy.value = true;
  try {
    const result = await window.api.autoSortOrder(true);
    if (!result.ok) {
      notify(result.message ?? '自动排序没算出来', 'err');
      return;
    }
    if (!result.changed) {
      // 「不用动」有三种完全不同的原因，文案按结构化的统计量在这里拼，说明性文案留久一点
      notify(sortIdleMessage(result), 'ok', 6500);
      return;
    }
    sortPlan.value = {
      moves: result.moves ?? [],
      missing: result.missing ?? [],
      ruleConstraints: result.ruleConstraints ?? 0,
      pinned: result.pinned ?? [],
    };
    // 没导入规则包时排序照样能跑，只是少了社区那层约束：说清楚，别让用户以为算漏了
    if (result.rulesLoaded === false) {
      notify(t('order.noRulesPack'), 'ok', 5200);
    }
  } catch (err) {
    notify(`自动排序失败：${(err as Error).message}`, 'err');
  } finally {
    sortBusy.value = false;
  }
}
async function confirmAutoSort(): Promise<void> {
  sortBusy.value = true;
  try {
    const result = await window.api.autoSortOrder(false);
    if (!result.ok) {
      notify(result.message ?? '自动排序失败', 'err');
      return;
    }
    const moved = result.moves?.length ?? 0;
    sortPlan.value = null;
    notify(moved > 0 ? `已重排 ${moved} 个模组（顺序文件已备份）` : '顺序没有变化');
    await refresh();
  } catch (err) {
    notify(`写入失败：${(err as Error).message}`, 'err');
  } finally {
    sortBusy.value = false;
  }
}
/* ---------------- 翻译（有道智云） ---------------- */
const translation = ref<{
  engine: 'offline' | 'youdao';
  configured: boolean;
  enabled: boolean;
  names: boolean;
  /** 离线模型的下载/加载状态；用「不是有道」判断时它一定在 */
  offline: OfflineStatus;
}>({
  engine: 'offline',
  configured: false,
  enabled: false,
  names: true,
  offline: { state: 'missing', progress: -1, bytes: 0, message: '', dir: '' },
});
/** 离线模型下载中：按钮转圈、不允许重复点 */
const offlineBusy = ref(false);
/**
 * 引擎切换的中转值。naive 的 radio-group 是受控组件，直接绑到 translation.engine 会出现
 * 「点了立刻被旧值弹回去」的一帧：设置落盘要一次 IPC 往返。
 */
const engineDraft = ref<'offline' | 'youdao'>('offline');
const tKeyInput = ref('');
const tSecretInput = ref('');
const tBusy = ref(false);
const tResult = ref<{ ok: boolean; message: string; sample?: string } | null>(null);
/**
 * 简介译文的现状。
 * 选中模组就自动翻译，用户什么都不用点；只有「看原文」是手动动作。
 */
const descZhFor = ref<string | null>(null);
const descZh = ref<string | null>(null);
const descStatus = ref<'idle' | 'loading' | 'ok' | 'error'>('idle');
const descError = ref('');
/** 用户点了「看原文」，就先看英文；换模组会复位 */
const descShowOriginal = ref(false);
/**
 * 内存里的译文缓存。键带上原文，info.json 里的简介改过之后不会拿旧译文充数。
 * 磁盘上还有一层缓存（translate-cache.json），所以重启也不重复花额度。
 */
const descCache = new Map<string, string>();
/** 请求序号：切模组很快时，晚到的旧响应不能盖掉当前的 */
let descSeq = 0;
function descKeyOf(mod: InstalledMod): string {
  return `${mod.folder}\u0000${mod.description ?? ''}`;
}
async function translateDesc(mod: InstalledMod | null) {
  const seq = ++descSeq;
  descZhFor.value = null;
  descZh.value = null;
  descError.value = '';
  descShowOriginal.value = false;
  descStatus.value = 'idle';
  if (!mod?.description || !canTranslate(mod)) return;
  const hit = descCache.get(descKeyOf(mod));
  if (hit) {
    descZh.value = hit;
    descZhFor.value = mod.folder;
    descStatus.value = 'ok';
    return;
  }
  descStatus.value = 'loading';
  const result = await window.api.translateText(mod.description);
  if (seq !== descSeq) return; // 已经切到别的模组，这条结果作废
  if (!result.ok) {
    // 失败不吵人：留在原文，标题右边挂一个「重试」
    descStatus.value = 'error';
    descError.value = result.message ?? t('installed.errTranslate');
    return;
  }
  const zh = result.translation ?? '';
  descCache.set(descKeyOf(mod), zh);
  descZh.value = zh;
  descZhFor.value = mod.folder;
  descStatus.value = 'ok';
}
/** 标题右边的那个小按钮：看原文 / 看中文 / 重试 */
function toggleDescLang(mod: InstalledMod) {
  if (descStatus.value === 'error' || (descStatus.value === 'idle' && canTranslate(mod))) {
    void translateDesc(mod);
    return;
  }
  if (descZhFor.value !== mod.folder) return; // 还没有译文可切
  descShowOriginal.value = !descShowOriginal.value;
}
/** 现在该显示中文还是原文 */
const descShowingZh = computed(
  () =>
    zhUi.value &&
    translation.value.enabled &&
    !descShowOriginal.value &&
    descZhFor.value === selected.value &&
    Boolean(descZh.value),
);
async function loadTranslation() {
  const state = await window.api.translateStatus();
  translation.value = {
    engine: state.engine === 'youdao' ? 'youdao' : 'offline',
    configured: state.configured,
    enabled: state.enabled,
    names: state.names !== false,
    offline: state.offline ?? { state: 'missing', progress: -1, bytes: 0, message: '', dir: '' },
  };
  engineDraft.value = translation.value.engine;
}
/** 切引擎：只落一个设置字段，密钥与缓存都留着，随时能切回来 */
async function setTranslateEngine(engine: 'offline' | 'youdao') {
  if (engine === translation.value.engine) return;
  engineDraft.value = engine; // 先动 UI，等 IPC 回来再以主进程的结果为准
  const result = await window.api.translateSetEngine(engine);
  if (!result.ok) {
    engineDraft.value = translation.value.engine;
    notify('切换翻译引擎失败', 'err');
    return;
  }
  await loadTranslation();
  settings.value = await window.api.getSettings();
  notify(engine === 'offline' ? '已切到离线翻译，不联网、不花钱' : '已切到有道智云，注意按次计费');
}
/**
 * 下载并加载离线模型。
 * 114 MB，镜像顺的时候十几秒，不顺的时候几分钟；进度条靠主进程推的事件画，
 * 这里只负责把按钮锁住直到结束。
 */
async function prepareOfflineModel() {
  if (offlineBusy.value) return;
  offlineBusy.value = true;
  try {
    const result = await window.api.translateOfflinePrepare();
    translation.value = { ...translation.value, offline: result };
    if (!result.ok) {
      notify(result.message ?? '离线模型下载失败', 'err');
      return;
    }
    // 模型就绪后 configured 会变成 true，名称翻译立即开始排队
    await loadTranslation();
    notify('离线翻译已就绪，之后不再需要联网');
  } finally {
    offlineBusy.value = false;
  }
}
/** 进度事件：主进程每下一块推一次，直接覆盖状态 */
let offlineProgressOff: (() => void) | null = null;
function subscribeOfflineProgress() {
  offlineProgressOff?.();
  offlineProgressOff = window.api.onTranslateOfflineProgress((status) => {
    const next = status as OfflineStatus;
    translation.value = { ...translation.value, offline: next };
    if (next.state === 'ready') {
      // 状态从 downloading 变 ready：configured 跟着变，重新取一次最省心
      offlineBusy.value = false;
      void loadTranslation();
    }
  });
}
async function openYoudaoConsole() {
  await window.api.translateOpenConsole();
}
/** 保存并当场测一次：填错了立刻知道，不用等翻简介时才失败 */
async function saveTranslateKeys() {
  if (tBusy.value) return;
  tBusy.value = true;
  tResult.value = null;
  const result = await window.api.translateSave({
    appKey: tKeyInput.value,
    appSecret: tSecretInput.value,
    enabled: translation.value.enabled,
  });
  tBusy.value = false;
  tResult.value = { ok: result.ok, message: result.message ?? '', sample: result.sample };
  if (result.ok) {
    tKeyInput.value = '';
    tSecretInput.value = '';
    settings.value = await window.api.getSettings();
    await loadTranslation();
  }
}
async function setTranslateEnabled(next: boolean) {
  await window.api.translateSetEnabled(next);
  settings.value = await window.api.getSettings();
  await loadTranslation();
}
function canTranslate(mod: InstalledMod | null): boolean {
  // 英文界面不翻简介：给英文用户把简介翻成中文没有任何意义，还白花额度
  return (
    zhUi.value && Boolean(mod?.description) && translation.value.configured && translation.value.enabled
  );
}
/** 已保存的密钥只露头 4 位，避免截图或演示时把密钥发出去 */
const maskedKey = computed(() => {
  const key = settings.value?.translate?.appKey ?? '';
  return key.length > 4 ? `${key.slice(0, 4)}********` : key ? '********' : '';
});
/* ---------------- 翻译中心：试译与译文缓存 ---------------- */
/** 试译框的默认值写成暗潮相关的一句，用户点开就知道该粘什么 */
const TRIAL_SAMPLE = 'This mod restores the original reload speed of the Bolter.';
const trialText = ref(TRIAL_SAMPLE);
const trialOut = ref('');
const trialErr = ref('');
const trialBusy = ref(false);
const trialMs = ref(0);
const cacheStats = ref<{ count: number; bytes: number } | null>(null);
const cacheBusy = ref(false);
/** 清缓存是不可逆的，先问一次；取消在左、确认在右 */
const cacheConfirmClear = ref(false);
const cacheSizeText = computed(() => {
  if (!cacheStats.value) return '—';
  const kb = cacheStats.value.bytes / 1024;
  return kb < 1 ? `${cacheStats.value.bytes} B` : `${kb.toFixed(1)} KB`;
});
async function refreshCacheStats(): Promise<void> {
  const result = await window.api.translateCacheStats();
  if (result.ok) cacheStats.value = { count: result.count, bytes: result.bytes };
}
function openTranslate(): void {
  view.value = 'translate';
  void refreshCacheStats();
  // 进页就拉一次状态：模型可能是在外面（另一窗口/上次运行）准备好的，不能只信启动时那一份
  void loadTranslation();
}
// 设置页也要显示缓存条数，切到这两页时顺手取一次
watch(view, (next) => {
  if (next === 'translate' || next === 'settings') void refreshCacheStats();
  // 配额进设置页才查：每次盘点接口都算一次调用，没必要常驻轮询
  if (next === 'settings' && nexus.value.hasKey && !quota.value && !quotaBusy.value) void loadQuota();
});
async function runTrial(): Promise<void> {
  const text = trialText.value.trim();
  if (!text || trialBusy.value) return;
  trialBusy.value = true;
  trialErr.value = '';
  trialOut.value = '';
  const started = performance.now();
  try {
    const result = await window.api.translateText(text);
    trialMs.value = Math.round(performance.now() - started);
    if (!result.ok) {
      trialErr.value = result.message ?? t('installed.errTranslate');
      return;
    }
    trialOut.value = result.translation ?? '';
    // 试译同样会写进缓存，条数跟着变
    void refreshCacheStats();
  } finally {
    trialBusy.value = false;
  }
}
async function clearTranslateCache(): Promise<void> {
  if (cacheBusy.value) return;
  cacheBusy.value = true;
  try {
    const result = await window.api.translateClearCache();
    cacheConfirmClear.value = false;
    if (!result.ok) {
      notify('清空缓存失败', 'err');
      return;
    }
    notify(`已清空 ${result.cleared} 条译文缓存`);
    await refreshCacheStats();
  } finally {
    cacheBusy.value = false;
  }
}
/* ---------------- 模组名称的中文译名 ----------------
 * 全自动：扫盘结果一落地（watch(mods)）就把没翻过的名字排进队，不需要用户点任何东西。
 * 前提是三个开关都成立 —— 翻译总开关开着、名称开关开着、填了有道密钥（见 namesOn）。
 * 请求一条一条发：有道免费档 QPS 有限，40 个模组并发打过去必然 411。
 * 磁盘缓存（translate-cache.json）在主进程那层，重启后同样的名字不会再花一次额度，
 * 所以第二次启动几乎是立刻全中文。
 */
/* 译文在渲染层也留一份：主进程那边存的是「发出去什么换回什么」的请求缓存，
 * 这里存的是「这个名字长什么样」，启动时先读出来，列表第一帧就是中文，
 * 不用等排队重翻一遍。翻错的改词表后，栈里这份旧值会在下次覆盖时更新。
 */
function readJsonCache(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}
function writeJsonCache(key: string, value: Record<string, string>, keep = 400): void {
  try {
    let entries = Object.entries(value);
    if (entries.length > keep) entries = entries.slice(entries.length - keep);
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // 配额满或隐私模式：写不进去只是下次要重翻，功能不受影响
  }
}
const nameZh = ref<Record<string, string>>(readJsonCache('forge:nameZh'));
let nameCacheTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  nameZh,
  () => {
    if (nameCacheTimer) clearTimeout(nameCacheTimer);
    nameCacheTimer = setTimeout(() => writeJsonCache('forge:nameZh', nameZh.value), 800);
  },
  { flush: 'post' },
);
const nameQueue: string[] = [];
const nameQueued = new Set<string>();
/**
 * 译名写入的缓冲：离线引擎一条条回来时先攒着，每 120ms 合并写一次。
 * 每来一条就换一次 nameZh 对象引用，会让名字查表整个重算、110 行的列表整页重渲染一遍，
 * 翻译队列一长就会一顿一顿的。
 */
let namePending: Record<string, string> = {};
let nameFlushTimer: ReturnType<typeof setTimeout> | undefined;
function flushNameZh(): void {
  if (nameFlushTimer) {
    clearTimeout(nameFlushTimer);
    nameFlushTimer = undefined;
  }
  if (Object.keys(namePending).length === 0) return;
  nameZh.value = { ...nameZh.value, ...namePending };
  namePending = {};
}
function stageNameZh(text: string, zh: string): void {
  namePending[text] = zh;
  if (!nameFlushTimer) nameFlushTimer = setTimeout(flushNameZh, 120);
}
/** 本次运行里翻译失败过的名字：不再重试，免得每次重新扫描都白花额度 */
const nameFailed = new Set<string>();
let namePumping = false;
/** 名称翻译整体是否生效：翻译开着 + 用户没关「名称也翻」+ 配了密钥 */
const namesOn = computed(
  () => translation.value.enabled && translation.value.configured && translation.value.names,
);
/* ---------- 外部模组数据库（中文名 / 作者 / 分类） ----------
 * 有道翻译是按次计费的，而且「Reconnect」翻成「重新连接」未必是圈内叫法。
 * 导入一份现成的中文名库之后，这些名字一个请求都不用发。
 */
const modDb = ref<ModDbStatus>({ ok: true, count: 0, withZh: 0, version: '', importedAt: 0, source: '' });
const modDbBusy = ref(false);
/** 目录名 / 展示名 → 中文名。两张表都要：顺序文件里是目录名，扫盘拿到的是展示名 */
const dbNameIndex = computed(() => {
  const byFolder = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const entry of modDb.value.entries ?? []) {
    if (!entry.zh) continue;
    byFolder.set(entry.folder.toLowerCase(), entry.zh);
    if (entry.name) byName.set(entry.name.toLowerCase(), entry.zh);
  }
  return { byFolder, byName };
});
async function loadModDb(): Promise<void> {
  try {
    const status = await window.api.modDbStatus();
    if (status.ok) modDb.value = status;
  } catch {
    // 读不到就当没导入：名字退回英文，功能不受影响
  }
}
async function importModDb(file?: string): Promise<void> {
  if (modDbBusy.value) return;
  modDbBusy.value = true;
  try {
    const result = await window.api.modDbImport(file);
    if (result.canceled) return;
    if (!result.ok) {
      notify(result.message ?? '导入失败', 'err');
      return;
    }
    await loadModDb();
    notify(result.message ?? `已导入 ${result.count} 条模组资料`);
  } finally {
    modDbBusy.value = false;
  }
}
async function clearModDb(): Promise<void> {
  if (modDbBusy.value) return;
  modDbBusy.value = true;
  try {
    await window.api.modDbClear();
    modDb.value = { ok: true, count: 0, withZh: 0, version: '', importedAt: 0, source: '' };
    notify('已移除模组数据库');
  } finally {
    modDbBusy.value = false;
  }
}
/**
 * 名字 → 中文名的查表（建一次，模板里 O(1) 直接取）。
 *
 * 以前 zhNameOf 每次调用都要：db 两张表各查一次 → 没命中再 mods.find 线性扫一遍 →
 * 再 mods.find 一遍。110 行的表格渲染一次要跑几百次这种查找，是列表卡顿的大头之一。
 * 优先级和原来一致：官方数据库 > 翻译缓存；顺序文件里的目录名与扫盘拿到的展示名在建表时互通。
 */
const zhNameMap = computed<Map<string, string>>(() => {
  const map = new Map<string, string>();
  // 英文界面一律用作者原名：库里存的中文名也是「翻译」，不该冒出来
  if (!zhUi.value) return map;
  if (namesOn.value) {
    for (const [key, value] of Object.entries(nameZh.value)) {
      if (value) map.set(key, value);
    }
    // 顺序文件、依赖声明里写的是目录名（SoloPlay），扫盘拿到的是展示名（Solo Play），互相兜一下
    for (const mod of mods.value) {
      if (!mod.folder || !mod.name || mod.folder === mod.name) continue;
      const zh = map.get(mod.name) ?? map.get(mod.folder);
      if (!zh) continue;
      if (!map.has(mod.name)) map.set(mod.name, zh);
      if (!map.has(mod.folder)) map.set(mod.folder, zh);
    }
  }
  // 数据库里的官方中文名优先级最高（两张表的键本来就在 dbNameIndex 里转了小写）
  const db = dbNameIndex.value;
  for (const [key, value] of db.byFolder) if (value) map.set(key, value);
  for (const [key, value] of db.byName) if (value) map.set(key, value);
  return map;
});
/** 取某个名字的译名，没有就返回空串（模板里 v-if 直接用） */
function zhNameOf(name: string | null | undefined): string {
  if (!zhUi.value) return '';
  const key = (name ?? '').trim();
  if (!key) return '';
  const map = zhNameMap.value;
  // 数据库键是小写，再兜一次小写查询
  return map.get(key) ?? map.get(key.toLowerCase()) ?? '';
}
/**
 * 列表、详情、右键菜单上给用户看的那行名字：
 * 本机真改过名就显示改的（这是这个功能的意义），否则照旧走中文译名
 */
function displayNameOf(mod: InstalledMod | null | undefined): string {
  if (!mod) return '';
  if (localNameCustom(mod)) return mod.name;
  return zhNameOf(mod.name) || mod.name;
}
/** 名字旁边那句 hover 提示：改过就报作者原名，没改就是译名对照 */
function displayNameTip(mod: InstalledMod | null | undefined): string | undefined {
  if (!mod) return undefined;
  if (localNameCustom(mod)) {
    const raw = (mod.origin?.name ?? '').trim();
    return raw && raw !== mod.name ? t('modals.localNameTip', { name: raw }) : undefined;
  }
  return zhNameOf(mod.name) ? t('modals.origNameTip', { name: mod.name }) : undefined;
}
/** 日志行左侧的级别标签，原来直接显示 INFO / WARN / ERROR */
function logLevelText(level: string): string {
  const key = (level ?? '').toLowerCase();
  if (key && te(`diag.logLevel.${key}`)) return t(`diag.logLevel.${key}`);
  return level;
}
/**
 * 日志正文：消息部分翻成当前语言，JSON 附加信息原样留着。
 * 日志本身是中文写盘的（同一个文件里中英混着更难排查），只在显示时翻。
 */
function logLineText(text: string): string {
  return tLog(text, locale.value);
}
/**
 * 问题描述的替换表：译名按长度降序、把正则一次编译好，换语言或收到新译名才重建。
 * 以前每调一次 zhText 都要把 1300 多条译名重新 entries + filter + sort 一遍，
 * 顺序页一屏几十条问题一渲染就是几十次这种排序。
 */
const zhTextPairs = computed<{ en: string; zh: string; re: RegExp }[]>(() => {
  if (!zhUi.value) return [];
  const pairs: [string, string][] = [];
  for (const [en, zh] of Object.entries(nameZh.value)) if (en.length >= 3) pairs.push([en, zh]);
  // 目录名和展示名不一致时（SoloPlay / Solo Play），消息里出现的往往是目录名，也给它一条
  for (const mod of mods.value) {
    const zh = nameZh.value[mod.name ?? ''];
    if (zh && mod.folder && mod.folder.length >= 3 && nameZh.value[mod.folder] === undefined) {
      pairs.push([mod.folder, zh]);
    }
  }
  pairs.sort((a, b) => b[0].length - a[0].length);
  return pairs.map(([en, zh]) => ({
    en,
    zh,
    re: new RegExp(`\\b${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'),
  }));
});
function zhText(text: string): string {
  if (!text) return text;
  // 英文界面不替换：这里的译文只对中文界面有意义，硬替换会让英文界面冒出「动画事件 is on disk…」
  if (!zhUi.value) return text;
  let out = text;
  for (const pair of zhTextPairs.value) {
    if (!out.includes(pair.en)) continue;
    out = out.replace(pair.re, pair.zh);
  }
  return out;
}
/**
 * 把任意一个名字排进翻译队列。
 * 已翻过、已排队、本次运行翻失败过、或者不该翻（纯缩写、太短）的直接跳过。
 */
function enqueueName(name: string | null | undefined): void {
  if (!namesOn.value) return;
  const text = (name ?? '').trim();
  if (!text || !shouldTranslateName(text)) return;
  // 内置词表 / 官方中文名库 / 已有译文：当场落译名或直接跳过，不排队、不拉起模型
  const given = glossaryName(text);
  if (given) {
    stageNameZh(text, given);
    return;
  }
  if (zhNameOf(text)) return;
  if (nameZh.value[text] !== undefined || nameQueued.has(text) || nameFailed.has(text)) return;
  nameQueued.add(text);
  nameQueue.push(text);
}
function enqueueModNames(): void {
  // 英文界面用不到中文名，一条请求都不该发
  if (!zhUi.value || !namesOn.value) return;
  for (const mod of mods.value) enqueueName(mod.name);
  // 加载顺序页用的是 mod_load_order.txt 里的行名，发现页是 N 网上的条目名 ——
  // 两套名字和扫盘拿到的 name 不一定相同，所以都要单独排队，否则那两个页面会一直显示英文。
  for (const entry of orderMods.value) enqueueName(entry.name);
  for (const mod of browseList.value) enqueueName(mod.name);
  void pumpModNames();
}
async function pumpModNames(): Promise<void> {
  if (namePumping) return;
  namePumping = true;
  let okCount = 0;
  let failCount = 0;
  let failMessage = '';
  try {
    while (nameQueue.length > 0) {
      // 排队期间切成英文了：剩下的名字不用翻了，清空退出
      if (!zhUi.value) {
        nameQueue.length = 0;
        break;
      }
      const text = nameQueue.shift() as string;
      let needThrottle = true;
      try {
        // 内置词表优先：接口对 Healthbars、dmf 这类会原样返回，对 Curio、Auto Mark 会翻错，
        // 这里直接给定译文，也不花额度。
        const given = glossaryName(text);
        if (given) {
          stageNameZh(text, given);
          okCount++;
          needThrottle = false; // 本地查表不占接口配额，也不用为了限速空等 30ms
        } else {
          // 发出去的是拆词后的文本：kill_tracker → kill tracker，否则接口原样返回、白花一次额度
          const query = toQueryName(text);
          const result = await window.api.translateText(query);
          if (result.ok) {
            const zh = tidyNameTranslation(query, result.translation);
            if (zh) {
              stageNameZh(text, zh);
              okCount++;
            } else {
              // 译文质量不合格（原样返回 / 没有汉字 / 变成一句话），当失败处理，别挂一句离谱的中文
              nameFailed.add(text);
            }
          } else {
            nameFailed.add(text);
            failCount++;
            failMessage = result.message ?? t('installed.errTranslate');
          }
        }
      } catch (err) {
        nameFailed.add(text);
        failCount++;
        failMessage = (err as Error).message;
      }
      // 限速在主进程那条队里（400ms 一条 + 411 退避），这里只让出事件循环，别把界面卡住
      if (needThrottle) await new Promise((resolve) => setTimeout(resolve, 30));
    }
  } finally {
    // 这一趟攒下的译名一次写进去，再收尾
    flushNameZh();
    namePumping = false;
    nameQueued.clear();
  }
  // 一个都没翻成，说明是密钥 / 欠费 / 网络这种整体性问题：说一次，别让用户对着英文名猜为什么没译名
  if (okCount === 0 && failCount >= 3) {
    notify(`模组名称翻译失败：${failMessage}`, 'err');
  }
}
async function setNamesTranslated(next: boolean): Promise<void> {
  await window.api.translateSetNames(next);
  settings.value = await window.api.getSettings();
  await loadTranslation();
  if (next) {
    void enqueueModNames();
    enqueueSummaries();
  }
}
/* ---------------- 发现页卡片的英文简介 ----------------
 * N 网返回的 summary 是英文原文。翻译额度按字符算，所以只翻卡片上能显示出来的前 160 个字符，
 * 全文留给详情页那套已有的简介翻译。译文按原文缓存（主进程 translate-cache.json），翻过一次就不再花额度。
 */
const SUM_MAX_CHARS = 160;
const sumZh = ref<Record<string, string>>(readJsonCache('forge:sumZh'));
let sumCacheTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  sumZh,
  () => {
    if (sumCacheTimer) clearTimeout(sumCacheTimer);
    sumCacheTimer = setTimeout(() => writeJsonCache('forge:sumZh', sumZh.value, 300), 1200);
  },
  { flush: 'post' },
);
const sumQueue: string[] = [];
const sumQueued = new Set<string>();
/** 失败集合要响应式：否则翻失败后卡片一直停在「翻译中…」，不会回退到原文 */
const sumFailed = reactive(new Set<string>());
let sumPumping = false;
/** 翻译是否可用：总开关开着且模型 / 密钥已就绪 */
const translateReady = computed(() => translation.value.enabled && translation.value.configured);
/** 是不是一整段英文（含中文的说明已经不用翻了） */
function looksEnglish(text: string): boolean {
  return /[A-Za-z]{3,}/.test(text) && !/[\u3400-\u9fff]/.test(text);
}
/**
 * 有些 N 网简介缓存里把中文译文拼在英文原文后面（「English... 中文...」），
 * 卡片只显示两行，前面一长段英文会把中文挤掉，看起来像没翻译。这种只留中文段。
 */
function preferChineseTail(text: string): string {
  const firstCjk = text.search(/[\u3400-\u9fff]/);
  if (firstCjk < 80) return text;
  const tail = text.slice(firstCjk);
  return tail.length >= 20 ? tail : text;
}
function sumZhOf(summary: string | null | undefined): string {
  const text = (summary ?? '').trim();
  if (!text) return '';
  // 英文界面看 N 网原文就够了：这里是英文站，翻译只对中文界面有意义
  if (!zhUi.value) return text;
  if (!translateReady.value) return text; // 总开关关掉，一律回英文
  const zh = sumZh.value[text];
  if (zh) return zh;
  if (!looksEnglish(text)) return preferChineseTail(text);
  if (sumFailed.has(text)) return text;
  return t('installed.translating');
}
function enqueueSummaries(): void {
  if (!zhUi.value) return; // 英文界面不排队，省额度
  if (!translateReady.value) return;
  const enqueue = (raw: string | null | undefined): void => {
    const text = (raw ?? '').trim();
    if (!text || !looksEnglish(text)) return;
    if (sumZh.value[text] !== undefined || sumQueued.has(text) || sumFailed.has(text)) return;
    sumQueued.add(text);
    sumQueue.push(text);
  };
  for (const mod of browseList.value) enqueue(mod.summary);
  // 诊断页互斥卡片的简介也走同一套缓存与队列：以前这里直接显示 N 网英文原文，
  // 中文界面下只有名字翻了、简介还是英文。只翻冲突涉及的模组，不扩大额度消耗。
  const byFolder = new Map(mods.value.map((mod) => [mod.folder.toLowerCase(), mod]));
  for (const pair of rules.value?.conflicts ?? []) {
    for (const folder of [pair.a, pair.b]) {
      const mod = byFolder.get(folder.toLowerCase());
      if (mod?.description) enqueue(mod.description.replace(/\s+/g, ' '));
    }
  }
  void pumpSummaries();
}
async function pumpSummaries(): Promise<void> {
  if (sumPumping) return;
  sumPumping = true;
  const batch: Record<string, string> = {};
  try {
    while (sumQueue.length > 0) {
      // 排队期间切成英文：发现页用原文即可，剩下的不翻了
      if (!zhUi.value) {
        sumQueue.length = 0;
        break;
      }
      // 名字比简介重要，先把名字那条队跑完，别让两套请求互相插队拖慢首屏
      if (namePumping) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        continue;
      }
      const text = sumQueue.shift() as string;
      try {
        const result = await window.api.translateText(text.slice(0, SUM_MAX_CHARS));
        const zh = result.ok ? (result.translation ?? '').trim() : '';
        // 译文必须真有汉字，否则（接口原样返回、退化成一句话）宁可留英文
        if (zh && /[\u3400-\u9fff]/.test(zh)) batch[text] = zh;
        else sumFailed.add(text);
      } catch {
        sumFailed.add(text);
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  } finally {
    sumPumping = false;
    sumQueued.clear();
    if (Object.keys(batch).length > 0) sumZh.value = { ...sumZh.value, ...batch };
  }
}
/* ---------------- 已安装页的显示方式 ----------------
 * list：表格，一屏能看 12 个，适合核对版本、顺序、大小；
 * card：卡片，封面占大头，适合挑模组、看图上有没有认出来。
 * 这属于纯界面偏好，不写进 settings.json（那是工具行为配置），放 localStorage 就够。
 */
type ViewMode = 'list' | 'card';
const viewMode = ref<ViewMode>(localStorage.getItem('forge:viewMode') === 'card' ? 'card' : 'list');
function setViewMode(mode: ViewMode): void {
  viewMode.value = mode;
  localStorage.setItem('forge:viewMode', mode);
}
/* ---------------- 模组封面图 ----------------
 * 列表左侧的图标原本是统一的 🧩。info.json 里写了 N 网链接的，主进程能从中解析出 modId
 * 去要封面（落盘缓存 30 天，第二次启动不再请求）；没写链接的继续显示方块。
 * 拉失败只是少个图标，不弹提示、不挡列表。
 */
const covers = ref<Record<string, string>>({});
let coversLoading = false;

/** 社区规则里的互斥冲突：把两侧模组补成「图标 + 中英文名 + 目录/作者 + 简介」的卡片数据 */
interface ConflictModCard {
  folder: string;
  title: string;
  meta: string;
  desc: string;
  cover: string;
}
const conflictCards = computed(() => {
  const pairs = rules.value?.conflicts ?? [];
  if (pairs.length === 0) return [];
  const byFolder = new Map(mods.value.map((mod) => [mod.folder.toLowerCase(), mod]));
  const cardOf = (folder: string): ConflictModCard => {
    const mod = byFolder.get(folder.toLowerCase());
    const title = mod ? displayNameOf(mod) : zhNameOf(folder) || folder;
    const parts = [`mods/${mod?.folder ?? folder}`];
    const author = (mod?.author ?? '').trim();
    if (author && author !== '—') parts.push(author);
    const rawDesc = (mod?.description ?? '').replace(/\s+/g, ' ').trim();
    return {
      folder,
      title,
      meta: parts.join(' · '),
      desc: rawDesc ? sumZhOf(rawDesc) : '',
      cover: mod ? covers.value[mod.folder] ?? '' : covers.value[folder] ?? '',
    };
  };
  return pairs.map((pair, index) => ({
    key: `${pair.a}\u0000${pair.b}\u0000${index}`,
    text: pair.text,
    a: cardOf(pair.a),
    b: cardOf(pair.b),
  }));
});
async function loadCovers(): Promise<void> {
  if (coversLoading) return;
  // 换了游戏目录之后，旧目录的封面键要清掉，否则同名文件夹会挂着上一份封面
  const folders = new Set(mods.value.map((mod) => mod.folder));
  const kept = Object.entries(covers.value).filter(([folder]) => folders.has(folder));
  if (kept.length !== Object.keys(covers.value).length) covers.value = Object.fromEntries(kept);
  const items = mods.value
    .filter((mod) => Boolean(mod.homepage))
    .map((mod) => ({ folder: mod.folder, homepage: mod.homepage }));
  if (items.length === 0) return;
  coversLoading = true;
  try {
    const result = await window.api.coversLoad(items);
    if (result.ok && result.covers) covers.value = { ...covers.value, ...result.covers };
  } catch {
    // 封面属于锦上添花，失败了不打扰用户
  } finally {
    coversLoading = false;
  }
}
/* ---------------- 用「最后填的 N 网链接」补全详情 ----------------
 * mods 目录里一半模组没有 info.json，或者作者只写了名字、简介空着。链接既然已经有了
 * （手填 / 装完自动认领 / info.json 的 homepage），就顺着它把名字、作者、简介取回来。
 * 合并规则只有一份（core/netDetail.ts 的 mergeNetDetail）：手填最高、缺哪项补哪项、
 * 版本号不补（N 网给的是最新版本，不能冒充已装版本）。
 * 主进程带 30 天缓存，第一次要发几十个请求，之后就是秒回。
 */
const netDetails = ref<Record<string, ModNetDetail>>({});
let netLoading = false;
/** 加载中又被叫了一次（比如刚改完链接就刷新）：等这趟跑完再来一趟，别把新链接的结果丢掉 */
let netPending = false;
async function loadNetDetails(): Promise<void> {
  if (netLoading) {
    netPending = true;
    return;
  }
  netLoading = true;
  try {
    const result = await window.api.netDetailsLoad();
    if (!result.ok || !result.details) return;
    const details = result.details;
    // 缓存里已有的先落进来，详情面板的「出处」与「用 N 网信息」按钮都要读它
    netDetails.value = { ...netDetails.value, ...details };
    mods.value = mods.value.map((mod) => {
      const net = details[mod.folder];
      return net ? mergeNetDetail(mod, net) : mod;
    });
  } catch {
    // 补全靠网络，失败就保持 info.json 里的信息，不打扰用户
  } finally {
    netLoading = false;
    if (netPending) {
      netPending = false;
      void loadNetDetails();
    }
  }
}
/** 这个模组有哪些字段是 N 网补的 */
function netFilledOf(mod: InstalledMod | null): string[] {
  return mod?.fromNet ?? [];
}
/** 详情面板显示「这条详情是照哪个编号取的」；没缓存到就返回 null */
function netDetailOf(mod: InstalledMod | null): ModNetDetail | null {
  if (!mod) return null;
  const direct = netDetails.value[mod.folder];
  if (direct) return direct;
  const id = effectiveModId(mod);
  // 同一编号可能对应多个目录（换版本重装留下的），随便取一条同编号的缓存也能用
  if (!id) return null;
  return Object.values(netDetails.value).find((d) => d.modId === id) ?? null;
}
/**
 * 「以 N 网为准」：把 N 网的名字 / 作者 / 简介写进手填覆盖，以后一直生效。
 * 只写已经有值的字段，不拿 null 去盖用户原来手填的内容。
 */
async function applyNetToMod(mod: InstalledMod): Promise<void> {
  const net = netDetailOf(mod);
  if (!net) return;
  const patch: Partial<Record<'name' | 'author' | 'description', string>> = {};
  if (net.name) patch.name = net.name;
  if (net.author) patch.author = net.author;
  if (net.summary) patch.description = net.summary;
  if (Object.keys(patch).length === 0) {
    notify('这个编号在 N 网上没有名字 / 作者 / 简介可写', 'ok');
    return;
  }
  const result = await window.api.setModOverride(mod.folder, patch);
  if (!result.ok) {
    notify(result.message ?? '保存失败', 'err');
    return;
  }
  notify(`已按 N 网 #${net.modId} 写入 ${Object.keys(patch).length} 项信息`);
  await refresh();
}
/* ---------------- 手动关联 N 网 ----------------
 * 装进来的模组有一半没有 info.json，或者写了信息却不给 homepage，图标与版本检查都没依据。
 * 用户在详情里贴一次链接就补上，主进程存进 AppData 的 mod-links.json（不进 mods 目录，
 * 覆盖安装、清空模组都不会丢）。优先级：手动关联 > 安装来源记录 > info.json。
 */
const modLinks = ref<Record<string, { modId: number; url: string; at: number; auto?: boolean }>>({});
/** 手动填写或改过 N 网编号的目录：只认非自动补全的记录，info.json 自带的也不算 */
function isMarkedLink(folder: string): boolean {
  const linked = modLinks.value[folder];
  return Boolean(linked && !linked.auto);
}
/**
 * 自动补全搜过、但 N 网没有匹配结果的目录（小写目录名 → 记录）。
 * 和「还没搜过」的未关联区分开：列表和详情都明确标「N网无结果」，重启后也还在。
 */
const linkNoResults = ref<Map<string, LinkMiss>>(new Map());
function linkNoResultOf(folder: string): LinkMiss | null {
  return linkNoResults.value.get(folder.toLowerCase()) ?? null;
}
function linkNoResultTip(folder: string): string {
  const kw = linkNoResultOf(folder)?.keyword?.trim();
  return kw ? t('installed.noResultColTip', { kw }) : t('installed.noResultColTipGeneric');
}
async function loadModLinks(): Promise<void> {
  try {
    const result = await window.api.readModLinks();
    if (result.ok) {
      modLinks.value = result.links ?? {};
      const next = new Map<string, LinkMiss>();
      for (const item of result.noResults ?? []) next.set(item.folder.toLowerCase(), item);
      linkNoResults.value = next;
    }
  } catch {
    // 读不出来当作都没关联，不影响扫盘
  }
}
/* ---------------- 装完自动认领编号 ----------------
 * 主进程在安装成功后按名字去 N 网搜一次：只有一条结果才写进 mod-links.json，
 * 多条留空。这里负责两件事：把结果刷到界面上、用一句人话说清「补了几个 / 几个等你挑」。
 */
const autoLinkBusy = ref(false);
/**
 * 「搜到多条结果」的完整清单（issue #2 第 1 条）。
 *
 * 以前只提示一个数量，用户得翻遍列表找是哪几个目录。现在提示里点名前三个，
 * 手动补全后还弹一份完整清单，每行带「去挑」直接打开那一行的关联弹窗。
 * 多条结果不自动关联的规则不变 —— 这里只是把「哪些」告诉用户。
 */
const ambiguousList = ref<PendingPick[]>([]);
const ambiguousOpen = ref(false);
/**
 * 「去挑」当前在挑哪一行；null = 正在看清单本身。
 *
 * 以前点「去挑」会把清单关掉、另开一个只能填地址的空弹窗，挑完回不来，
 * 用户没法接着挑下一行。现在两件事在同一个弹窗里切换：清单 ⇄ 候选，
 * 挑完自动回到清单并划掉这一行，取消/关闭也只是回到清单。
 */
const pickFor = ref<PendingPick | null>(null);
const pickItems = ref<LinkCandidate[]>([]);
const pickBusy = ref(false);
const pickSaving = ref(false);
const pickError = ref('');
const pickKeyword = ref('');
const pickTotal = ref(0);
/** 正在写入哪一条候选：点下后那一行显示「关联中…」，避免连点两条 */
const pickingId = ref<number | null>(null);
/**
 * 两个弹窗步骤的展示行：一次算好，模板不直接调 zhNameOf / 现拼字符串。
 * 清单行只带序号、译名、目录路径、命中数 —— 还没确定是哪个 N 网模组，不摆任何封面；
 * 候选行带 #编号、作者·版本·下载量（千分位）、占用提示，图标来自候选自身搜索数据。
 */
const pendingPickRows = computed(() =>
  ambiguousList.value.map((item, i) => {
    const zh = zhNameOf(item.folder);
    return {
      folder: item.folder,
      total: item.total,
      idx: String(i + 1).padStart(2, '0'),
      label: zh || item.folder,
      isTranslated: Boolean(zh),
      path: `mods/${item.folder}`,
    };
  }),
);
const pickRows = computed(() =>
  pickItems.value.map((cand) => {
    const zh = zhNameOf(cand.name);
    // 译名和原名不一样才需要两行都摆出来；没翻译或本来就一样就只显示一行
    const translated = Boolean(zh) && zh !== cand.name;
    return {
      cand,
      id: cand.modId,
      label: zh || cand.name,
      original: translated ? cand.name : '',
      nameTip: translated ? t('browse.originalName', { name: cand.name }) : undefined,
      // N 网搜索结果自带封面地址（不需要再发请求）；加载失败记进 brokenCovers 退回占位图标
      icon: cand.pictureUrl && !brokenCovers.value.has(cand.modId) ? cand.pictureUrl : '',
      author: cand.author || '—',
      version: cand.version || '—',
      downloads: Number(cand.downloads || 0).toLocaleString(),
      usedBy: cand.usedBy,
    };
  }),
);

/**
 * 搜候选失败时给用户看的那句话。
 *
 * 主进程只回原因码，句子在这里按当前语言拼 —— 否则英文界面会冒出中文报错。
 * 认不出的码就把主进程的原文兜上，至少不会什么都不显示。
 */
function pickErrorText(code: string | undefined, message: string | undefined, folder: string): string {
  switch (code) {
    case 'badFolder':
      return t('installed.pickErr.badFolder');
    case 'noGamePath':
      return t('installed.pickErr.noGamePath');
    case 'noApiKey':
      return t('installed.pickErr.noApiKey');
    case 'modNotFound':
      return t('installed.pickErr.modNotFound', { folder });
    case 'noKeyword':
      return t('installed.pickErr.noKeyword');
    case 'nexusError':
      return t('installed.pickErr.nexusError');
    default:
      return message || t('installed.pickEmpty', { keyword: folder });
  }
}

/** 打开某一行的候选：真去 N 网搜一遍，把结果列出来让人点 */
async function openPick(item: PendingPick): Promise<void> {
  pickFor.value = item;
  pickItems.value = [];
  pickError.value = '';
  pickKeyword.value = '';
  pickTotal.value = 0;
  pickingId.value = null;
  pickBusy.value = true;
  try {
    const result = await window.api.linkCandidates(item.folder);
    if (!result.ok) {
      pickError.value = pickErrorText(result.code, result.message, item.folder);
      return;
    }
    pickItems.value = result.items;
    pickKeyword.value = result.keyword;
    pickTotal.value = result.total || result.items.length;
    if (result.items.length === 0) pickError.value = t('installed.pickEmpty', { keyword: result.keyword });
    // 中文界面下候选名也走译名：N 网条目名多半是英文，光看英文很难和列表对上
    if (zhUi.value) {
      for (const cand of result.items) enqueueName(cand.name);
      void pumpModNames();
    }
  } catch (err) {
    pickError.value = (err as Error).message;
  } finally {
    pickBusy.value = false;
  }
}

/** 从候选退回清单（不动清单内容，只是切界面） */
function backToPickList(): void {
  pickFor.value = null;
  pickItems.value = [];
  pickError.value = '';
  pickKeyword.value = '';
  pickTotal.value = 0;
  pickingId.value = null;
}

/** 这一行定了，从清单里划掉；最后一行划掉就关弹窗 */
function dropAmbiguous(folder: string): void {
  ambiguousList.value = ambiguousList.value.filter((item) => item.folder !== folder);
  if (ambiguousList.value.length === 0) {
    ambiguousOpen.value = false;
    notify(t('installed.pickAllDone'));
  }
}

/** 点了某一条候选：写进 mod-links.json，然后回清单继续挑下一行 */
async function chooseCandidate(cand: LinkCandidate): Promise<void> {
  const target = pickFor.value;
  if (!target || pickSaving.value) return;
  pickSaving.value = true;
  pickingId.value = cand.modId;
  pickError.value = '';
  try {
    // 候选就来自刚才这次 N 网搜索，名字/作者/简介/版本/封面都齐了；
    // 把这条数据一并交给主进程当详情与封面缓存，点「关联」后刷新不必再按编号重查接口
    const seed: LinkCandidateSeed = {
      modId: cand.modId,
      name: cand.name,
      author: cand.author,
      summary: cand.summary,
      version: cand.version,
      pictureUrl: cand.pictureUrl,
    };
    const result = await window.api.setModLink(target.folder, String(cand.modId), seed);
    if (!result.ok) {
      pickError.value = result.message ?? t('installed.errSave');
      return;
    }
    if (result.duplicateOf) {
      notify(`编号 ${cand.modId} 之前绑在 ${result.duplicateOf} 上，两个目录指向同一个模组`, 'err');
    } else {
      notify(`已把 ${target.folder} 关联到 #${cand.modId} ${cand.name}`);
    }
    await loadModLinks();
    // 编号变了，封面、更新状态、「N 网页面」按钮都要跟着走
    await refresh();
    backToPickList();
    dropAmbiguous(target.folder);
  } catch (err) {
    pickError.value = (err as Error).message;
  } finally {
    pickSaving.value = false;
    pickingId.value = null;
  }
}

/** 候选都对不上时，直接跳到手填编号那一套（手填保存成功后同样会从清单划掉） */
function pickManually(): void {
  const target = pickFor.value;
  if (!target) return;
  const mod = mods.value.find((item) => item.folder === target.folder);
  if (mod) openLinkEdit(mod);
}

/** 启动时读回待挑清单：上次没挑完的，重启后还能接着挑 */
async function loadPendingPicks(): Promise<void> {
  try {
    const result = await window.api.pendingPicks();
    if (!result.ok || result.items.length === 0) return;
    // 以界面上已有的为准，只把文件里缺的那几条补进来，避免冲掉刚跑出来的实时结果
    const known = new Set(ambiguousList.value.map((item) => item.folder));
    const extra = result.items.filter((item) => !known.has(item.folder));
    if (extra.length === 0) return;
    ambiguousList.value = [...ambiguousList.value, ...extra].sort((a, b) => b.total - a.total);
    // 从磁盘读回来的清单同样要翻译名，否则重启后这一页忽然全变英文
    if (zhUi.value) {
      for (const item of extra) enqueueName(item.folder);
      void pumpModNames();
    }
  } catch {
    // 读不出来就算了，不影响其它功能
  }
}
function autoLinkToast(summary: AutoLinkSummary, scope: string): void {
  const misses = summary.noResult ?? [];
  // 主进程已把结果落盘；这里先同步一份到界面，列表/详情不必等下一轮刷新就能看到新标记
  if (summary.ok) {
    const next = new Map(linkNoResults.value);
    for (const item of summary.linked) next.delete(item.folder.toLowerCase());
    for (const item of summary.ambiguous) next.delete(item.folder.toLowerCase());
    for (const item of misses) next.set(item.folder.toLowerCase(), item);
    linkNoResults.value = next;
  }
  if (!summary.ok) {
    // 没填 API Key 这类原因只在用户主动点按钮时说，装完自动跑的那种不打扰
    if (scope === 'manual') notify(summary.message || '自动关联没能开始', 'err');
    return;
  }
  const sep = locale.value === 'zh' ? '、' : ', ';
  if (summary.linked.length > 0) {
    const names = summary.linked.slice(0, 3).map((l) => l.folder).join(sep);
    const more = summary.linked.length > 3 ? t('installed.etcShort') : '';
    notify(`已自动关联 ${summary.linked.length} 个模组的 N 网页面：${names}${more}`);
  } else if (scope === 'manual' && summary.ambiguous.length === 0 && misses.length === 0) {
    // 有「多条结果」或无结果时下面那条提示已经把数量和人名说全了，这里再弹一遍就重复了
    notify(summary.message || '没有可自动关联的模组');
  }
  if (misses.length > 0 && scope === 'manual') {
    const names = misses.slice(0, 3).map((m) => m.folder).join(sep);
    const more = misses.length > 3 ? t('installed.etcN', { n: misses.length }) : '';
    notify(t('installed.noResultToast', { n: misses.length, names, more }), 'warn', 7000);
  }
  if (summary.ambiguous.length > 0) {
    // 点名具体目录：只说「N 个模组」等于没说，用户还得逐行翻（issue #2 第 1 条）
    const names = summary.ambiguous.slice(0, 3).map((a) => a.folder).join(sep);
    const more = summary.ambiguous.length > 3 ? t('installed.etcN', { n: summary.ambiguous.length }) : '';
    notify(t('installed.ambigToast', { n: summary.ambiguous.length, names, more }), 'warn', 7000);
    ambiguousList.value = [...summary.ambiguous].sort((a, b) => b.total - a.total);
    // 清单里显示的是译名：这些目录名可能还没翻过，顺手排进队列
    if (zhUi.value) {
      for (const item of summary.ambiguous) enqueueName(item.folder);
      void pumpModNames();
    }
    // 只有用户主动点「补全 N 网链接」时才弹清单：装完后台跑的那次不该打断人
    if (scope === 'manual') ambiguousOpen.value = true;
  }
}
async function autoFillLinks(): Promise<void> {
  if (autoLinkBusy.value) return;
  autoLinkBusy.value = true;
  try {
    const summary = await window.api.autoFillLinks();
    autoLinkToast(summary, 'manual');
    await loadModLinks();
    await refresh();
  } catch (err) {
    notify(`自动关联失败：${(err as Error).message}`, 'err');
  } finally {
    autoLinkBusy.value = false;
  }
}
/** 装完后台认领完的通知：刷新编号，更新检查才有依据 */
async function onAutoLinkedRefresh(payload: AutoLinkSummary & { scope: string }): Promise<void> {
  await loadModLinks();
  if (payload.linked.length > 0) await refresh();
  autoLinkToast(payload, payload.scope ?? 'install');
}
/** 当前生效的编号：手动关联优先，其次是 info.json 里那条链接 */
function effectiveModId(mod: InstalledMod | null): number | null {
  if (!mod) return null;
  const linked = modLinks.value[mod.folder];
  if (linked) return linked.modId;
  return modIdFromHomepage(mod.homepage);
}
function nameOfFolder(folder: string | null): string {
  if (!folder) return '';
  return mods.value.find((mod) => mod.folder === folder)?.name ?? folder;
}

/* ---------------- 导出：整合包 / 表格 ----------------
 * 两个入口共用一套「导出什么」的规则：范围、N 网编号、分类只在 exportRowsOf 里算一次，
 * 打包和写表拿同一份数据，不会出现「表格里有、包里没有」。
 * 真正落盘在主进程：这里只负责收集与展示，路径和压缩都在那边收口。
 */
/**
 * 导出入口的开关。
 *
 * 0.3.0 先把工具栏那颗按钮藏起来：打包、写表、CSV 转义这些都已经有单测覆盖，
 * 但「点导出 → 原生保存框 → 落盘」这一段没法自动验证，等把说明文案和首次使用的
 * 引导补齐再放开。逻辑和弹窗都留在原地，这里改成 true 就会重新出现。
 */
const EXPORT_ENABLED = false;
type ExportScope = 'all' | 'enabled' | 'picked';
const exportPackOpen = ref(false);
const exportTableOpen = ref(false);
const exportPackScope = ref<ExportScope>('all');
const exportTableScope = ref<ExportScope>('all');
/** 整合包是否把模组文件本体打进去。关掉就只带清单与加载顺序，适合只交换配置 */
const exportPackFiles = ref(true);
const exportBusy = ref(false);

/** 三种范围各自的模组集合：勾选范围里已经失效的目录会被 pickedValid 过滤掉。
 * 基准用 ownedMods（已去掉 dmf / base）：页面上一共几个，导出对话框就该显示几个，
 * 框架目录由 DML/DMF 自己分发，不该混进用户的模组包。 */
function exportModsOf(scope: ExportScope): InstalledMod[] {
  if (scope === 'enabled') return ownedMods.value.filter((mod) => mod.enabled);
  if (scope === 'picked') return ownedMods.value.filter((mod) => pickedValid.value.includes(mod.folder));
  return ownedMods.value;
}

function exportRowsOf(scope: ExportScope): ExportModRow[] {
  return exportModsOf(scope).map((mod) => {
    const linked = modLinks.value[mod.folder];
    const modId = effectiveModId(mod);
    // 每一项都重新拷贝成普通对象/普通数组：Vue 的响应式代理过不了 contextBridge 的结构化克隆，
    // 直接丢过去只会得到「An object could not be cloned」
    return {
      folder: mod.folder,
      name: mod.name,
      version: mod.version,
      author: mod.author,
      enabled: mod.enabled,
      orderIndex: mod.orderIndex,
      bytes: mod.bytes,
      requires: [...mod.requires],
      loadAfter: [...mod.loadAfter],
      nexus: modId === null ? null : { modId, url: linked?.url ?? mod.homepage ?? '' },
      tags: [...tagsOf(mod.folder)],
    };
  });
}

/** 选中范围的大小：对话框上给个「共 N 个 · 约 X MB」，导出前心里有数 */
function exportBytesOf(scope: ExportScope): number {
  return exportModsOf(scope).reduce((sum, mod) => sum + (Number.isFinite(mod.bytes) ? mod.bytes : 0), 0);
}

/** 不到 1 MB 时按 KB 说：真实的小模组才几十 KB，写成「0.0 MB」等于没说话 */
function exportSizeText(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return formatMb(bytes);
}

function exportScopeLabel(scope: ExportScope): string {
  const n = exportModsOf(scope).length;
  if (scope === 'enabled') return t('installed.exportScope.enabled', { n });
  if (scope === 'picked') return t('installed.exportScope.picked', { n });
  return t('installed.exportScope.all', { n });
}

/** 工具栏下拉的第一项：有勾选就默认导出勾选的，没勾选就是全部 */
const EXPORT_MENU = computed(() => [
  { label: t('installed.exportPack'), key: 'pack' },
  { label: t('installed.exportTable'), key: 'table' },
]);

function openExportDialog(kind: 'pack' | 'table'): void {
  const scope: ExportScope = pickedValid.value.length > 0 ? 'picked' : 'all';
  // 一个模组都没有时不开弹窗：弹出来也是空的，还得再点一次才知道没东西可导
  if (exportModsOf(scope).length === 0) {
    notify(t('installed.exportEmpty'), 'err');
    return;
  }
  if (kind === 'pack') {
    exportPackScope.value = scope;
    exportPackOpen.value = true;
  } else {
    exportTableScope.value = scope;
    exportTableOpen.value = true;
  }
}

async function runExportPack(): Promise<void> {
  if (exportBusy.value) return;
  const rows = exportRowsOf(exportPackScope.value);
  if (rows.length === 0) {
    notify(t('installed.exportEmpty'), 'err');
    return;
  }
  exportBusy.value = true;
  try {
    const result = await window.api.exportModPack({
      folders: rows.map((row) => row.folder),
      includeFiles: exportPackFiles.value,
      rows,
    });
    if (result.canceled) return; // 用户在保存框里点了取消，不算失败也不提示
    if (!result.ok) {
      notify(result.message ?? '导出失败', 'err');
      return;
    }
    exportPackOpen.value = false;
    notify(
      t('installed.exportPackDone', {
        name: result.name,
        n: result.modCount ?? rows.length,
        size: formatMb(result.bytes ?? 0),
      }),
      'ok',
      6000,
    );
  } catch (err) {
    notify((err as Error).message, 'err');
  } finally {
    exportBusy.value = false;
  }
}

/** 表格的列：表头跟着界面语言走，列顺序和下面 exportTableRows 一一对应 */
const EXPORT_TABLE_COLUMNS = [
  'colName',
  'colFolder',
  'colVersion',
  'colAuthor',
  'colState',
  'colOrder',
  'colSize',
  'colTags',
  'colModId',
  'colUrl',
  'colRequires',
  'colAfter',
] as const;

function exportTableHeaders(): string[] {
  return EXPORT_TABLE_COLUMNS.map((key) => t(`installed.exportTableCols.${key}`));
}

function exportTableRows(scope: ExportScope): Array<Array<string | number | null>> {
  return exportRowsOf(scope).map((row) => [
    row.name,
    row.folder,
    row.version ?? '',
    row.author ?? '',
    row.enabled ? t('installed.exportTableCols.stateOn') : t('installed.exportTableCols.stateOff'),
    row.orderIndex ?? '',
    // 大小按 MB 保留一位，方便在表格里排序和对比
    Number((row.bytes / 1024 / 1024).toFixed(1)),
    row.tags.join(' / '),
    row.nexus?.modId ?? '',
    row.nexus?.url ?? '',
    row.requires.join(' / '),
    row.loadAfter.join(' / '),
  ]);
}

async function runExportTable(): Promise<void> {
  if (exportBusy.value) return;
  const rows = exportTableRows(exportTableScope.value);
  if (rows.length === 0) {
    notify(t('installed.exportEmpty'), 'err');
    return;
  }
  exportBusy.value = true;
  try {
    const result = await window.api.exportModTable({ headers: exportTableHeaders(), rows });
    if (result.canceled) return;
    if (!result.ok) {
      notify(result.message ?? '导出失败', 'err');
      return;
    }
    exportTableOpen.value = false;
    notify(t('installed.exportTableDone', { name: result.name, n: result.rows ?? rows.length }), 'ok', 5000);
  } catch (err) {
    notify((err as Error).message, 'err');
  } finally {
    exportBusy.value = false;
  }
}
const linkEditFor = ref<string | null>(null);
/** 链接弹窗标题下那行 mods/目录名；关窗时 linkEditFor 已清空，给出空串避免闪出 mods/null */
const linkEditSub = computed(() => (linkEditFor.value ? `mods/${linkEditFor.value}` : ''));
/** 这个目录当前有没有关联过编号：有才显示「解除关联」 */
const linkEditLinked = computed(() => Boolean(linkEditFor.value && modLinks.value[linkEditFor.value]));
const linkInput = ref('');
const linkBusy = ref(false);
const linkError = ref('');
const linkConfirmClear = ref(false);
function openLinkEdit(mod: InstalledMod): void {
  linkEditFor.value = mod.folder;
  const linked = modLinks.value[mod.folder];
  linkInput.value = linked ? linked.url : (mod.homepage ?? '');
  linkError.value = '';
  linkConfirmClear.value = false;
}
function closeLinkEdit(): void {
  linkEditFor.value = null;
  linkError.value = '';
  linkConfirmClear.value = false;
}
async function saveModLink(): Promise<void> {
  const folder = linkEditFor.value;
  if (!folder) return;
  linkBusy.value = true;
  linkError.value = '';
  try {
    const result = await window.api.setModLink(folder, linkInput.value);
    if (!result.ok) {
      linkError.value = result.message ?? t('installed.errSave');
      return;
    }
    if (result.duplicateOf) {
      notify(`编号 ${result.modId} 之前绑在 ${result.duplicateOf} 上，两个目录指向同一个模组`, 'err');
    } else {
      notify(result.cleared ? '已解除关联' : `已关联到 N 网模组 #${result.modId}`);
    }
    closeLinkEdit();
    await loadModLinks();
    // 重新扫盘：homepage 变了，封面、更新状态、「N 网页面」按钮才会跟着走
    await refresh();
    // 如果这一行本来在「待挑」清单里，手填完也算挑过了
    if (ambiguousList.value.some((item) => item.folder === folder)) {
      if (pickFor.value?.folder === folder) backToPickList();
      dropAmbiguous(folder);
    }
  } finally {
    linkBusy.value = false;
  }
}
async function clearModLink(): Promise<void> {
  linkInput.value = '';
  await saveModLink();
}
/** 不记得编号时先在站内搜：用英文原名搜命中率更高 */
async function searchNexusForName(folder: string | null): Promise<void> {
  const name = nameOfFolder(folder);
  if (!name) return;
  const result = await window.api.nexusSearchPage(name);
  notifySearch(result, name);
}
/* ---------------- 手动填写模组信息 ----------------
 * 一半模组没有 info.json，版本号、作者、简介都是空的，更新检查只能回「版本未知」。
 * 用户在弹窗里填一次就存进 mod-overrides.json，优先级高于 info.json 与 .mod 字面量；
 * 提交是合并语义，只发用户真改过的字段，没动过的不会被标成「手填」。
 */
type OverrideField = 'name' | 'version' | 'author' | 'description';
/** 手填字段的界面名：存的是语言键，用的时候再 t()，切语言能跟着变 */
const OVERRIDE_LABELS: Record<OverrideField, string> = {
  name: 'modals.fName',
  version: 'modals.fVersion',
  author: 'modals.fAuthor',
  description: 'modals.fDesc',
};
/** 手填字段是否生效：旧弹窗已删，这里只服务新编辑弹窗与详情面板 */
function isOverridden(mod: InstalledMod | null, field: OverrideField): boolean {
  return Boolean(mod?.overridden?.includes(field));
}
// 扫盘结果变了就补翻新出现的名字，第一次进已安装页也走这里，顺便补封面
watch(mods, () => {
  void enqueueModNames();
  enqueueSummaries();
  void loadCovers();
  void loadModLinks();
});
// 加载顺序、发现这两页的数据各自加载，落地后也要补翻一遍
watch([orderMods, browseList], () => {
  void enqueueModNames();
  enqueueSummaries();
});
// 规则包（含互斥清单）换了以后，诊断页冲突卡片的简介也要补译
watch(rules, () => {
  enqueueSummaries();
});
// 翻译开关 / 密钥 / 名称开关任何一个打开，都把没翻过的名字补上
watch(namesOn, (on) => {
  if (on) void enqueueModNames();
});
// 翻译恢复可用时（刚填好密钥、刚下完离线模型、重新打开总开关），把没翻过的简介补上
watch(translateReady, (on) => {
  if (on) enqueueSummaries();
});
// 换模组：作废上一条，然后立刻自动译这一段
watch(
  selectedMod,
  (mod) => {
    void translateDesc(mod);
  },
  { immediate: true },
);
// 刚打开应用时 translation 还没读到；读完之后如果详情面板已经开着，补一次自动翻译。
// 关掉开关就直接退回英文，不用等下次切模组。
watch(translation, (state) => {
  if (!state.enabled) {
    descSeq++;
    descZhFor.value = null;
    descZh.value = null;
    descError.value = '';
    descShowOriginal.value = false;
    descStatus.value = 'idle';
    return;
  }
  if (selectedMod.value && descStatus.value === 'idle') void translateDesc(selectedMod.value);
});
// 切语言等于换了「要不要翻译」：切回中文补译一次，切到英文把译文收起来，别让中文简介留在英文界面上
watch(zhUi, (zh) => {
  if (zh) enqueueSummaries();
  const mod = selectedMod.value;
  if (!mod) return;
  if (zh) {
    if (descStatus.value === 'idle' || descStatus.value === 'error') void translateDesc(mod);
    return;
  }
  descSeq++;
  descZhFor.value = null;
  descZh.value = null;
  descError.value = '';
  descShowOriginal.value = false;
  descStatus.value = 'idle';
});
/* ---------- 外观：主题、背景壁纸、界面缩放 ---------- */
/** 设置页色块卡片用；顺序就是顶栏轮转的顺序。name 存的是语言键，显示时再翻 */
const THEME_META: { key: ThemeName; name: string; hint: string; bg: string; accent: string }[] = [
  { key: 'dark', name: 'theme.dark', hint: 'theme.hint.dark', bg: '#0d0f12', accent: '#c9a24d' },
  { key: 'light', name: 'theme.light', hint: 'theme.hint.light', bg: '#f2f0eb', accent: '#9a7626' },
  { key: 'deep', name: 'theme.deep', hint: 'theme.hint.deep', bg: '#080d14', accent: '#4f9ec4' },
  { key: 'tundra', name: 'theme.tundra', hint: 'theme.hint.tundra', bg: '#0b100e', accent: '#9ab55e' },
  { key: 'dusk', name: 'theme.dusk', hint: 'theme.hint.dusk', bg: '#0e0a14', accent: '#a07fd0' },
  { key: 'sand', name: 'theme.sand', hint: 'theme.hint.sand', bg: '#12100c', accent: '#d3a95a' },
];
const themeLabel = computed(() => {
  const meta = THEME_META.find((item) => item.key === currentTheme.value);
  return meta ? t(meta.name) : t('nav.settings');
});
/** 内置壁纸：文件在 src/renderer/public/wallpapers/<key>.jpg */
const WALLPAPERS: { key: Settings['bgMode']; name: string }[] = [
  { key: 'vermilion', name: 'wallpaper.vermilion' },
  { key: 'ash', name: 'wallpaper.ash' },
  { key: 'gilt', name: 'wallpaper.gilt' },
  { key: 'void', name: 'wallpaper.void' },
];
/** 界面缩放档位：0.9 到 1.4，高分屏上放大、小屏幕上缩回来 */
const SCALE_OPTIONS = [
  { label: '90%', value: 0.9 },
  { label: '100%', value: 1 },
  { label: '110%', value: 1.1 },
  { label: '120%', value: 1.2 },
  { label: '130%', value: 1.3 },
  { label: '140%', value: 1.4 },
];
/** 自定义壁纸的 data URI：主进程存在 userData/backdrop.jpg，切到 custom 时才拉一次 */
const customBackdrop = ref<string | null>(null);
async function ensureBackdrop(): Promise<void> {
  if (settings.value?.bgMode !== 'custom' || customBackdrop.value) return;
  const got = await window.api.getBackdrop();
  if (got.ok && got.dataUrl) customBackdrop.value = got.dataUrl;
}
/** public 里的壁纸按当前页面地址解析：打包后是 file://，开发时是 localhost，两种都能取到 */
function wallpaperUrl(key: string): string {
  return new URL(`./wallpapers/${key}.jpg`, window.location.href).href;
}
const backdropUrl = computed<string | null>(() => {
  const mode = settings.value?.bgMode ?? 'none';
  if (mode === 'none') return null;
  // 内置壁纸全是暗调，压在浅色主题的亮底上会把整页染成脏红，字反而更糊；
  // 浅色下直接不铺，设置页里也写了这条
  if (currentTheme.value === 'light') return null;
  if (mode === 'custom') return customBackdrop.value;
  return wallpaperUrl(mode);
});
/** 可见度 0-100 → 0-1 的 opacity；壁纸本身是暗图，满档也不会盖住内容 */
const bgOpacity = computed(() => Math.min(100, Math.max(0, settings.value?.bgOpacity ?? 35)) / 100);
async function setAppearance(patch: Parameters<typeof window.api.setAppearance>[0]): Promise<void> {
  const result = await window.api.setAppearance(patch);
  if (!result.ok || !result.settings) {
    notify(result.message ?? '保存外观设置失败', 'err');
    return;
  }
  settings.value = result.settings;
  document.documentElement.dataset.theme = result.settings.theme;
  if (result.settings.bgMode === 'custom') void ensureBackdrop();
}
async function setTheme(name: ThemeName): Promise<void> {
  await setAppearance({ theme: name });
  const meta = THEME_META.find((item) => item.key === name);
  notify(`主题已切换：${meta ? t(meta.name) : name}`);
}
/** 顶栏按钮：在六套主题里循环，懒得进设置页时用 */
async function toggleTheme(): Promise<void> {
  const idx = THEME_META.findIndex((t) => t.key === currentTheme.value);
  const next = THEME_META[(idx + 1) % THEME_META.length];
  if (next) await setTheme(next.key);
}
/** 选一张本地图片当背景；主进程会缩到 2000px 宽再回传 */
async function pickBackdrop(): Promise<void> {
  const picked = await window.api.pickBackdrop();
  if (!picked.ok || !picked.dataUrl) {
    if (picked.message) notify(picked.message, 'err');
    return;
  }
  customBackdrop.value = picked.dataUrl;
  await setAppearance({ bgMode: 'custom' });
  notify('已换成自定义背景图');
}
async function setBgMode(mode: Settings['bgMode']): Promise<void> {
  if (mode === 'custom') {
    await pickBackdrop();
    return;
  }
  await setAppearance({ bgMode: mode });
}
/** 拖动滑杆时先本地更新，松手（change）才落盘，避免每帧写一次 settings.json */
function setBgOpacity(value: number): void {
  if (settings.value) settings.value.bgOpacity = value;
}
async function commitBgOpacity(value: number): Promise<void> {
  await setAppearance({ bgOpacity: value });
}
async function setUiScale(scale: number): Promise<void> {
  await setAppearance({ uiScale: scale });
  notify(`界面缩放 ${Math.round(scale * 100)}%`);
}
/** 自动化开关：自动安装 / 装完自动启用 / 启动时查更新 / 自动检查规则包；点一下立刻落盘，不做「保存」按钮 */
async function setAutomation(patch: {
  autoInstall?: boolean;
  autoEnable?: boolean;
  checkUpdateOnStart?: boolean;
  rulesAutoUpdate?: boolean;
}) {
  const result = await window.api.setAutomation(patch);
  if (!result.ok || !result.settings) {
    notify('保存设置失败', 'err');
    return;
  }
  settings.value = result.settings;
  document.documentElement.dataset.theme = result.settings.theme;
  if (patch.autoInstall !== undefined) notify(patch.autoInstall ? '已开启：下载完自动安装' : '已关闭下载后自动安装');
  if (patch.autoEnable !== undefined) notify(patch.autoEnable ? '已开启：装完自动启用' : '已关闭：装完只登记，不启用');
  if (patch.checkUpdateOnStart !== undefined) {
    notify(patch.checkUpdateOnStart ? '已开启：下次启动会自动查一遍更新' : '已关闭自动查更新，需要时点「检查更新」');
  }
  if (patch.rulesAutoUpdate !== undefined) {
    notify(
      patch.rulesAutoUpdate ? '已开启：自动检查规则包更新' : '已关闭自动检查规则包，需要时点「检查更新」',
    );
    if (patch.rulesAutoUpdate) void checkRulesUpdate(true);
  }
}
/** 窗口与启动：收进托盘、开机自启。开发模式下自启只是记下来，不进注册表 */
async function setDesktop(patch: { trayOnClose?: boolean; autoLaunch?: boolean }) {
  const result = await window.api.setDesktop(patch);
  if (!result.ok || !result.settings) {
    notify('保存设置失败', 'err');
    return;
  }
  settings.value = result.settings;
  if (patch.trayOnClose !== undefined) {
    notify(patch.trayOnClose ? '已开启：点 × 后留在托盘，下载继续' : '已关闭：点 × 直接退出');
  }
  if (patch.autoLaunch !== undefined) {
    if (!patch.autoLaunch) notify('已关闭开机自启');
    else if (result.packaged) notify('已开启：下次登录 Windows 自动启动');
    else notify('已记录。开发模式下不写注册表，打包安装后才真正自启', 'ok', 5000);
  }
}
/* ---------------- 设置页：分页 / 搜索 / 通知位置 / 磁盘 / 关于 ----------------
 * 分页是为了解决「一页太长」：以前五组内容竖着排下来要滚四五屏，
 * 现在一页只放同类设置，切页比滚屏快。搜索是第二道保险，
 * 输入时只过滤当前页，其余分页上有命中就在标签上点个圆点提示。
 */
type SetTabKey = 'general' | 'appearance' | 'mods' | 'account' | 'keys' | 'storage' | 'about';
/** 设置页左侧分页：icon 用图标名而不是字符，换主题/字体也不会变形 */
const SET_TABS: { key: SetTabKey; name: string; icon: IconName; kw: string }[] = [
  { key: 'general', name: 'settings.tabs.general', icon: 'settings', kw: '启动 恢复 上次 页面 窗口 托盘 关闭 开机 自启 后台 通知 位置 测试 提醒 弹出 角落 语言 language' },
  { key: 'appearance', name: 'settings.tabs.appearance', icon: 'palette', kw: '主题 配色 色调 壁纸 背景 可见度 不透明度 缩放 界面 字号 皮肤 纯色 图片 大小' },
  { key: 'mods', name: 'settings.tabs.mods', icon: 'puzzle', kw: '模组 游戏 目录 路径 mods 自动 安装 启用 更新 检查 配额 关联 n网 补全 链接 覆盖 回收站 搜索' },
  { key: 'account', name: 'settings.tabs.account', icon: 'globe', kw: 'nexus 账号 key 密钥 配额 中文名 数据库 翻译 缓存 有道 离线 会员 引擎 资料库 导入 移除 每小时 每天' },
  { key: 'keys', name: 'settings.tabs.keys', icon: 'keyboard', kw: '快捷键 键盘 ctrl shift 空格 删除 f5 esc home end 翻页 搜索 多选 上下 全选 设置' },
  { key: 'storage', name: 'settings.tabs.storage', icon: 'trash', kw: '回收站 磁盘 空间 占用 容量 旧版本 清理 大小 剩余 删除 恢复 缓存 日志 清除 cache' },
  { key: 'about', name: 'settings.tabs.about', icon: 'file', kw: '关于 版本 更新 electron chromium node 系统 数据目录 日志 环境 许可 声明 商标 第三方 版权' },
];
/** 界面语言三选一；label 存语言键，显示时再翻 */
const LANG_OPTIONS: { key: LangSetting; label: string }[] = [
  { key: 'auto', label: 'settings.language.auto' },
  { key: 'zh', label: 'settings.language.zh' },
  { key: 'en', label: 'settings.language.en' },
];
const setTab = ref<SetTabKey>('general');
const setQuery = ref('');
/** 模板里点标签走这个函数，避免依赖模板对 ref 的解包赋值行为 */
function pickTab(key: SetTabKey): void {
  setTab.value = key;
}
/** 搜索过滤：关键词串里按空格拆词，全部命中才算（"缩放 界面" 会同时缩小范围） */
function setHit(kw: string): boolean {
  const q = setQuery.value.trim().toLowerCase();
  if (!q) return true;
  const hay = kw.toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}
/** 当前页没搜到、但别的分页有时，把那些分页列出来当跳转入口 */
const setOtherHits = computed(() => {
  const q = setQuery.value.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  return SET_TABS.filter((t) => t.key !== setTab.value && words.every((w) => t.kw.includes(w))).map((t) => ({
    key: t.key,
    name: t.name,
    icon: t.icon,
  }));
});
/**
 * 当前页一条都没命中时，自动跳到第一个有命中的分页。
 * 不这么做的话，用户在「常规」搜「缩放」只会看到一屏空白加一句「其他页也有匹配」，
 * 还得自己再点一下；跳过去是同一个结果，少一步。
 */
watch(setQuery, (q) => {
  if (!q.trim()) return;
  const cur = SET_TABS.find((t) => t.key === setTab.value);
  if (cur && setHit(cur.kw)) return;
  const next = SET_TABS.find((t) => setHit(t.kw));
  if (next && next.key !== setTab.value) setTab.value = next.key;
});
const TOAST_POS = [
  { key: 'tl', name: 'toast.tl' },
  { key: 'tr', name: 'toast.tr' },
  { key: 'bl', name: 'toast.bl' },
  { key: 'br', name: 'toast.br' },
] as const;
const currentToastPos = computed<Settings['toastPos']>(() => settings.value?.toastPos ?? 'br');
async function setToastPos(pos: Settings['toastPos']): Promise<void> {
  const result = await window.api.setPrefs({ toastPos: pos });
  if (!result.ok || !result.settings) {
    notify(t('settings.saveFailed'), 'err');
    return;
  }
  settings.value = result.settings;
  const label = t(TOAST_POS.find((p) => p.key === pos)?.name ?? 'toast.br');
  // 立刻在新区位弹一条，不用去别的页面等自然通知
  notify(t('settings.toastChanged', { name: label }), 'ok');
}
/** 启动时回到上次页面：开关本身存进 settings.json，页面名存 localStorage */
async function setRestoreLastView(on: boolean): Promise<void> {
  const result = await window.api.setPrefs({ restoreLastView: on });
  if (!result.ok || !result.settings) {
    notify('保存设置失败', 'err');
    return;
  }
  settings.value = result.settings;
  notify(on ? '已开启：下次启动回到这次停留的页面' : '已关闭：每次启动都从「已安装」进入');
}
/** 界面语言：存盘 + 立刻切换，不重启 */
const currentLanguage = computed<LangSetting>(() => settings.value?.language ?? 'auto');
async function setLanguage(lang: LangSetting): Promise<void> {
  const result = await window.api.setPrefs({ language: lang });
  if (!result.ok || !result.settings) {
    notify(t('settings.language.name') + '：' + t('common.save'), 'err');
    return;
  }
  // 不写回 settings，界面里的当前语言就永远停在旧值上 —— 选中的那个不会亮
  settings.value = result.settings;
  applyLang(lang);
}
const VIEW_KEYS = ['installed', 'order', 'browse', 'diag', 'translate', 'settings'] as const;
/** 只在首次拿到设置时恢复一次，后续 refresh 不再抢用户的页面 */
let viewRestored = false;
watch(view, (next) => {
  try {
    localStorage.setItem('dtf.lastView', next);
  } catch {
    // 隐私模式 / 存储被禁用时忽略，导航本身不受影响
  }
});
/* ---------------- 新手引导 ----------------
 * 首次启动自动弹一次，跳过也算看过；之后从 设置 → 常规 → 新手引导 重看。
 *
 * 没有引第三方引导库：高亮块就是一个比目标大一圈的 div，
 * 再用 box-shadow 把窗口其余部分压暗，一个元素就能画出「镂空」效果。
 * 这类一次性功能不值得多背一个依赖。
 */
interface TourStep {
  key: string;
  title: string;
  /** 文案里带 <b>，内容全部是本文件里的常量，不接任何外部输入 */
  html: string;
  /** 进入这一步前先切到哪个页面 */
  view?: (typeof VIEW_KEYS)[number];
  tab?: SetTabKey;
  /** 需要高亮的元素；找不到（比如还没装模组）就不高亮，卡片居中 */
  target?: string;
}
const TOUR_STEPS: TourStep[] = [
  {
    key: 'welcome',
    title: 'tour.s.welcome.title',
    html: 'tour.s.welcome.html',
  },
  {
    key: 'gamedir',
    view: 'installed',
    target: '[data-tour="gamedir"]',
    title: 'tour.s.gamedir.title',
    html: 'tour.s.gamedir.html',
  },
  {
    key: 'install',
    target: '[data-tour="install"]',
    title: 'tour.s.install.title',
    html: 'tour.s.install.html',
  },
  {
    key: 'row',
    // 列表视图指一行，卡片视图指一张卡：同一个「每一行能做些什么」的说法两边都成立
    target: '.trow, .mcard',
    title: 'tour.s.row.title',
    html: 'tour.s.row.html',
  },
  {
    key: 'check',
    target: '[data-tour="check"]',
    title: 'tour.s.check.title',
    html: 'tour.s.check.html',
  },
  {
    key: 'order',
    view: 'order',
    target: '.orow',
    title: 'tour.s.order.title',
    html: 'tour.s.order.html',
  },
  {
    key: 'rail',
    view: 'installed',
    target: '[data-tour="rail"]',
    title: 'tour.s.rail.title',
    html: 'tour.s.rail.html',
  },
  {
    key: 'done',
    title: 'tour.s.done.title',
    html: 'tour.s.done.html',
  },
];
const tourOpen = ref(false);
const tourIndex = ref(0);
const tourRect = ref<{ x: number; y: number; w: number; h: number } | null>(null);
/**
 * 目标怎么等都等不到（比如列表里还一个模组都没有，`.trow` 根本不存在）。
 * 这时候别再憋着不显示，退回居中把话说完。
 */
const tourFallback = ref(false);
/** 引导会把页面切来切去，结束时要回到进来之前那一页 */
let tourReturnView: (typeof VIEW_KEYS)[number] | null = null;
/** 连点「下一步」时，上一轮还没跑完的定位要作废，否则会把旧坐标盖回来 */
let tourToken = 0;
const tourStep = computed<TourStep | null>(() => TOUR_STEPS[tourIndex.value] ?? null);
const tourIsLast = computed(() => tourIndex.value >= TOUR_STEPS.length - 1);
/**
 * 引导第 4 步（一行能做什么）和第 6 步（拖顺序）讲的是列表里的行，
 * 可刚装好的用户一个模组都没有，`.trow` / `.orow` 根本不存在，高亮框落空、讲解悬空。
 * 所以这两步在对应列表为空时铺几行示例：只在引导打开期间渲染，纯展示
 * （pointer-events: none），不进筛选、不进批量、不参与任何写操作，关掉引导立刻消失。
 */
const TOUR_DEMO_ROWS = [
  { folder: 'dml', name: 'Darktide Mod Loader', version: '26.06.24', latest: null as string | null, author: 'Darktide Modders', bytes: 1_350_000, order: 1 },
  { folder: 'dmf', name: 'Darktide Mod Framework', version: '26.10.22', latest: '26.11.03', author: 'Darktide Modders', bytes: 28_600_000, order: 2 },
];
const TOUR_DEMO_ORDER = [
  { folder: 'dml', name: 'Darktide Mod Loader' },
  { folder: 'dmf', name: 'Darktide Mod Framework' },
];
/** 列表里一条真实行都看不到（没装模组，或筛选筛空了）才让示例顶上去 */
const tourDemoRows = computed(() => tourOpen.value && viewMode.value === 'list' && filtered.value.length === 0);
const tourDemoOrder = computed(() => tourOpen.value && orderMods.value.length === 0);
/**
 * 量一次目标并写坐标。元素不在、或还是 0 尺寸，就返回 false 让调用方再等。
 *
 * 已经在视口里的元素不滚动：引导是从上往下走的，多数目标本来就看得见，
 * 无谓地滚一下只会让画面自己抖一次。
 */
function placeTour(selector: string): boolean {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return false;
  const before = el.getBoundingClientRect();
  if (before.width === 0 && before.height === 0) return false;
  const visible = before.top >= 8 && before.bottom <= window.innerHeight - 8;
  if (!visible) {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const after = el.getBoundingClientRect();
    if (after.width === 0 && after.height === 0) return false;
    tourRect.value = { x: after.left, y: after.top, w: after.width, h: after.height };
    return true;
  }
  tourRect.value = { x: before.left, y: before.top, w: before.width, h: before.height };
  return true;
}
/**
 * 量高亮位置。
 *
 * 顺序很重要：先同步试一次，命中就立刻定位 —— 目标大多已经在页面上，
 * 白等一百多毫秒，用户看到的就是卡片先在屏幕正中站一下再飞过去。
 * 只有列表（.trow）这种要等扫描结果的，才走后面的重试。
 */
async function measureTour(): Promise<void> {
  const token = ++tourToken;
  tourRect.value = null;
  tourFallback.value = false;
  const step = tourStep.value;
  if (!step?.target) return;
  await nextTick();
  if (token !== tourToken) return;
  if (placeTour(step.target)) return;
  // 异步扫描出来的目标：给几次重试（每次 260ms），最多等将近 1 秒
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 140 : 260));
    if (token !== tourToken) return;
    if (placeTour(step.target)) return;
  }
  // 实在没有这个元素：卡片居中把这一步讲完，而不是一直藏着
  if (token === tourToken) tourFallback.value = true;
}
async function goTourStep(next: number): Promise<void> {
  const index = Math.max(0, Math.min(TOUR_STEPS.length - 1, next));
  tourIndex.value = index;
  const step = TOUR_STEPS[index];
  if (step?.view && view.value !== step.view) view.value = step.view;
  if (step?.tab) setTab.value = step.tab;
  await measureTour();
}
async function startTour(): Promise<void> {
  if (tourOpen.value) return;
  tourReturnView = view.value;
  tourOpen.value = true;
  await goTourStep(0);
}
/** 关掉引导并记住「看过了」；设置里重看不会重复写盘 */
async function endTour(): Promise<void> {
  if (!tourOpen.value) return;
  tourOpen.value = false;
  tourRect.value = null;
  tourFallback.value = false;
  tourToken += 1;
  if (tourReturnView) view.value = tourReturnView;
  tourReturnView = null;
  if (settings.value?.onboarded) return;
  // 存盘失败只是下次还会弹一遍，不值得弹错误打断用户
  const result = await window.api.setPrefs({ onboarded: true }).catch(() => null);
  if (result?.ok && result.settings) settings.value = result.settings;
}
async function tourNext(): Promise<void> {
  if (tourIsLast.value) await endTour();
  else await goTourStep(tourIndex.value + 1);
}
async function tourPrev(): Promise<void> {
  if (tourIndex.value <= 0) return;
  await goTourStep(tourIndex.value - 1);
}
/** 窗口大小变了要重新量：高亮框用的是绝对坐标，不重算就错位 */
function onTourResize(): void {
  if (tourOpen.value) void measureTour();
}
function onTourKey(event: KeyboardEvent): void {
  if (!tourOpen.value) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    void endTour();
  } else if (event.key === 'ArrowRight' || event.key === 'Enter') {
    event.preventDefault();
    void tourNext();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    void tourPrev();
  }
}
/** 高亮框比目标大 6px，看着不那么贴边 */
const tourHoleStyle = computed(() => {
  const r = tourRect.value;
  if (!r) return {};
  const pad = 6;
  return {
    left: `${Math.max(0, r.x - pad)}px`,
    top: `${Math.max(0, r.y - pad)}px`,
    width: `${r.w + pad * 2}px`,
    height: `${r.h + pad * 2}px`,
  };
});
/** 卡片默认贴在目标下方；下方放不下就翻到上方，左右夹在窗口里 */
const tourCardStyle = computed(() => {
  const r = tourRect.value;
  if (!r) return {};
  const CARD_W = 360;
  const CARD_H = 220;
  const MARGIN = 16;
  const GAP = 16;
  /*
   * 竖长的目标（左侧导航栏就是典型：一列按钮，几百像素高）不能上下挤：
   * 贴下面放不下、翻到上面又会落在列表表头上，几乎整张卡都压在内容上。
   * 这种情况横着放到目标右边，垂直方向跟目标顶端对齐 —— 卡片只压住内容区左侧一条，
   * 被讲的导航栏仍然完整露在旁边。
   */
  const tall = r.h > window.innerHeight * 0.5;
  const roomRight = window.innerWidth - (r.x + r.w) - GAP - MARGIN;
  if (tall && roomRight >= CARD_W) {
    // 纵向跟目标中点对齐，避开列表表头和第一行 —— 那里通常是用户正在读的内容
    const centered = r.y + r.h / 2 - CARD_H / 2;
    const top = Math.min(Math.max(MARGIN, centered), window.innerHeight - CARD_H - MARGIN);
    return { left: `${r.x + r.w + GAP}px`, top: `${top}px`, width: `${CARD_W}px` };
  }
  const maxLeft = Math.max(MARGIN, window.innerWidth - CARD_W - MARGIN);
  const left = Math.min(Math.max(MARGIN, r.x + r.w / 2 - CARD_W / 2), maxLeft);
  const below = r.y + r.h + GAP;
  const top =
    below + CARD_H > window.innerHeight - MARGIN ? Math.max(MARGIN, r.y - GAP - CARD_H) : below;
  return { left: `${left}px`, top: `${top}px`, width: `${CARD_W}px` };
});
/* ---------- 磁盘占用 ---------- */
const diskInfo = ref<{ drive: string; total: number; free: number } | null>(null);
async function loadDiskInfo(): Promise<void> {
  const result = await window.api.diskUsage();
  diskInfo.value = result.ok
    ? { drive: result.drive ?? '', total: result.total ?? 0, free: result.free ?? 0 }
    : null;
}
/** 磁盘条的四段：模组、回收站、其他已用、空闲。总量拿不到时整块不渲染 */
const diskSegments = computed(() => {
  const d = diskInfo.value;
  if (!d || d.total <= 0) return null;
  const modsBytes = ownedMods.value.reduce((sum, m) => sum + (m.bytes ?? 0), 0);
  const trash = trashBytes.value;
  const used = d.total - d.free;
  return {
    total: d.total,
    free: d.free,
    mods: modsBytes,
    trash,
    other: Math.max(0, used - modsBytes - trash),
  };
});
function diskPct(value: number, total: number): string {
  if (total <= 0) return '0%';
  return `${Math.min(100, (value / total) * 100).toFixed(2)}%`;
}
/* ---------- 设置页：分类缓存清理 ----------
 * 每种缓存都可以单独勾选；只删可重建的缓存与日志，不动模组、顺序、设置、密钥、
 * 关联、手改信息、规则包、模组中文名库与回收站。真正删文件只发生在主进程白名单里。
 */
const CACHE_CLEAN_ORDER: CacheCleanupKind[] = ['translation', 'covers', 'nexusMeta', 'updates', 'autoLink', 'logs'];
const cacheCleanStats = ref<CacheStatsResponse | null>(null);
const cacheCleanLoading = ref(false);
const cacheCleanBusy = ref(false);
const cacheCleanError = ref(false);
const cacheCleanConfirm = ref(false);
const cachePicked = ref<CacheCleanupKind[]>([]);
let cacheCleanSeq = 0;
function cacheItemName(id: CacheCleanupKind): string {
  switch (id) {
    case 'translation': return t('settings.rows.cacheTranslationName');
    case 'covers': return t('settings.rows.cacheCoversName');
    case 'nexusMeta': return t('settings.rows.cacheNexusMetaName');
    case 'updates': return t('settings.rows.cacheUpdatesName');
    case 'autoLink': return t('settings.rows.cacheAutoLinkName');
    default: return t('settings.rows.cacheLogsName');
  }
}
function cacheItemDesc(id: CacheCleanupKind): string {
  switch (id) {
    case 'translation': return t('settings.rows.cacheTranslationDesc');
    case 'covers': return t('settings.rows.cacheCoversDesc');
    case 'nexusMeta': return t('settings.rows.cacheNexusMetaDesc');
    case 'updates': return t('settings.rows.cacheUpdatesDesc');
    case 'autoLink': return t('settings.rows.cacheAutoLinkDesc');
    default: return t('settings.rows.cacheLogsDesc');
  }
}
const cacheCleanItems = computed(() => {
  const stats = cacheCleanStats.value;
  return CACHE_CLEAN_ORDER.map((id) => {
    const item = stats?.items.find((entry) => entry.id === id);
    return {
      id,
      bytes: item?.bytes ?? 0,
      files: item?.files ?? 0,
      name: cacheItemName(id),
      desc: cacheItemDesc(id),
    };
  });
});
const cacheAvailableItems = computed(() => cacheCleanItems.value.filter((item) => item.files > 0));
const cachePickedItems = computed(() => cacheCleanItems.value.filter((item) => cachePicked.value.includes(item.id)));
const cachePickedCount = computed(() => cachePickedItems.value.length);
const cachePickedBytes = computed(() => cachePickedItems.value.reduce((sum, item) => sum + item.bytes, 0));
const cachePickedNames = computed(() =>
  cachePickedItems.value.map((item) => item.name).join(locale.value === 'zh' ? '、' : ', '),
);
const cacheAllPicked = computed(
  () => cacheAvailableItems.value.length > 0 && cacheAvailableItems.value.every((item) => cachePicked.value.includes(item.id)),
);
const cacheSomePicked = computed(() => cachePickedCount.value > 0 && !cacheAllPicked.value);
async function loadCacheCleanStats(): Promise<void> {
  const seq = ++cacheCleanSeq;
  cacheCleanLoading.value = true;
  cacheCleanError.value = false;
  try {
    const result = await window.api.cacheStats();
    if (seq !== cacheCleanSeq) return;
    if (!result.ok) {
      cacheCleanStats.value = null;
      cacheCleanError.value = true;
      cachePicked.value = [];
      return;
    }
    cacheCleanStats.value = result;
    const available = new Set(result.items.filter((item) => item.files > 0).map((item) => item.id));
    cachePicked.value = CACHE_CLEAN_ORDER.filter((id) => cachePicked.value.includes(id) && available.has(id));
    if (cachePicked.value.length === 0) cacheCleanConfirm.value = false;
  } catch {
    if (seq !== cacheCleanSeq) return;
    cacheCleanStats.value = null;
    cacheCleanError.value = true;
    cachePicked.value = [];
  } finally {
    if (seq === cacheCleanSeq) cacheCleanLoading.value = false;
  }
}
function refreshCacheCleanStats(): void {
  if (cacheCleanBusy.value) return;
  cacheCleanConfirm.value = false;
  void loadCacheCleanStats();
}
function toggleCacheItem(id: CacheCleanupKind, checked: boolean): void {
  if (cacheCleanBusy.value) return;
  const target = cacheCleanItems.value.find((item) => item.id === id);
  if (!target || target.files <= 0) return;
  const next = new Set(cachePicked.value);
  if (checked) next.add(id);
  else next.delete(id);
  cachePicked.value = CACHE_CLEAN_ORDER.filter((key) => next.has(key));
  cacheCleanConfirm.value = false;
}
function toggleAllCacheItems(checked: boolean): void {
  if (cacheCleanBusy.value) return;
  cachePicked.value = checked ? cacheAvailableItems.value.map((item) => item.id) : [];
  cacheCleanConfirm.value = false;
}
/** 清掉渲染层自己留的译文 / 本地译文缓存，免得主进程删了文件列表还在用旧译名 */
function clearRendererTranslationCaches(): void {
  if (nameCacheTimer) {
    clearTimeout(nameCacheTimer);
    nameCacheTimer = undefined;
  }
  if (nameFlushTimer) {
    clearTimeout(nameFlushTimer);
    nameFlushTimer = undefined;
  }
  namePending = {};
  nameQueue.length = 0;
  nameQueued.clear();
  nameFailed.clear();
  nameZh.value = {};
  if (sumCacheTimer) {
    clearTimeout(sumCacheTimer);
    sumCacheTimer = undefined;
  }
  sumQueue.length = 0;
  sumQueued.clear();
  sumFailed.clear();
  sumZh.value = {};
  try {
    localStorage.removeItem('forge:nameZh');
    localStorage.removeItem('forge:sumZh');
  } catch {
    // 存不进去只是下次重新翻，不影响其它功能
  }
  descCache.clear();
  descZhFor.value = null;
  descZh.value = null;
  descError.value = '';
  descStatus.value = 'idle';
}
async function cleanPickedCaches(): Promise<void> {
  if (cacheCleanBusy.value) return;
  const kinds = [...cachePicked.value];
  if (kinds.length === 0) return;
  cacheCleanBusy.value = true;
  try {
    const result: CacheCleanResult = await window.api.cleanCaches(kinds);
    if (result.cleared.length === 0 && result.failed.length === 0) {
      notify(result.message ?? t('settings.rows.cacheFail'), 'err');
      return;
    }
    if (result.failed.length > 0) {
      notify(
        t('settings.rows.cachePartial', { ok: result.cleared.length, failed: result.failed.length }),
        'err',
        7000,
      );
    } else {
      notify(t('settings.rows.cacheDone', { n: result.cleared.length, size: fmtBytes(result.freedBytes) }));
    }
    const cleared = new Set(result.cleared.map((item) => item.id));
    cacheCleanConfirm.value = false;
    cachePicked.value = cachePicked.value.filter((id) => !cleared.has(id));
    if (cleared.has('translation')) {
      clearRendererTranslationCaches();
      void refreshCacheStats();
    }
    if (cleared.has('updates')) {
      updateRows.value = [];
      updateCheckedAt.value = null;
      updateNote.value = null;
      void refreshLocalUnlinked();
    }
    if (cleared.has('autoLink')) {
      linkNoResults.value = new Map();
      ambiguousList.value = [];
      pickFor.value = null;
      void loadModLinks();
    }
    if (cleared.has('logs')) logLines.value = [];
  } catch {
    notify(t('settings.rows.cacheFail'), 'err');
  } finally {
    cacheCleanBusy.value = false;
    await loadCacheCleanStats();
  }
}
/**
 * 设置页「游戏目录」行下方的状态：通 / 没设 / 设错，用颜色一句话说清，
 * 免得用户以为目录设好了其实选的是上一级。
 */
const gamePathState = computed<{ tone: 'ok' | 'warn' | 'err'; text: string }>(() => {
  if (!settings.value?.gamePath) return { tone: 'warn', text: 'settings.rows.gpNoDir' };
  if (probe.value?.ok) return { tone: 'ok', text: 'settings.rows.gpOk' };
  return { tone: 'err', text: 'settings.rows.gpNoMods' };
});
/* ---------- 关于本机 ---------- */
const appInfo = ref<{
  appVersion: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
  userData: string;
  logs: string;
  packaged: boolean;
} | null>(null);
async function loadAppInfo(): Promise<void> {
  appInfo.value = await window.api.appInfo();
}
/* 切页时按需拉数据：存储页要磁盘容量与回收站清单，关于页要环境信息 */
watch(setTab, (tab) => {
  if (tab === 'storage') {
    void loadDiskInfo();
    void loadTrash();
    void loadCacheCleanStats();
  }
  if (tab === 'about' && !appInfo.value) void loadAppInfo();
});
/* ---------- 自动更新：状态全部来自主进程推送，渲染层不自己推断 ---------- */
const updState = ref<UpdateState>({ status: 'idle' });
const appVersion = ref('0.1.0');
const updateLabel = computed(() => {
  const s = updState.value;
  if (s.status === 'checking') return t('installed.status.updateChecking');
  if (s.status === 'downloading') return t('installed.status.downloading', { percent: s.percent });
  if (s.status === 'available') return t('installed.status.available', { version: s.version });
  if (s.status === 'ready') return t('installed.status.ready', { version: s.version });
  if (s.status === 'latest') return t('installed.status.latest', { version: s.version });
  return `v${appVersion.value}`;
});
const updateDot = computed(() => updState.value.status === 'available' || updState.value.status === 'ready');
/** 「关于」页那颗按钮：顶栏那颗要显示版本号，这里只说明点下去会发生什么 */
/** 按钮文案：返回语言键，模板里再 t()，这样中英文都跟着设置走 */
const updateBtnLabel = computed(() => {
  const s = updState.value;
  if (s.status === 'checking') return 'settings.rows.updChecking';
  if (s.status === 'downloading') return t('settings.rows.updDownloading', { n: s.percent });
  if (s.status === 'available') return 'settings.rows.updAvailable';
  if (s.status === 'ready') return 'settings.rows.updReady';
  // latest / dev 都是「再点一次没有新东西」，按钮只说动作，状态交给上面的说明
  if (s.status === 'latest') return 'settings.rows.updLatest';
  return 'settings.rows.updCheck';
});
const updateHint = computed(() => {
  const s = updState.value;
  if (s.status === 'available') return t('settings.rows.updHintAvailable', { v: s.version });
  if (s.status === 'ready') return t('settings.rows.updHintReady');
  if (s.status === 'dev') return t('settings.rows.updHintDev');
  return t('settings.rows.updCheck');
});
async function onUpdateClick() {
  const s = updState.value;
  if (s.status === 'available') {
    // 先让人看清这版改了什么，下载按钮放在更新日志弹窗里，别一按就闷头拉几百兆
    openChangelog(s.version);
    return;
  }
  if (s.status === 'ready') {
    await window.api.installUpdate();
    return;
  }
  const r = await window.api.checkUpdate();
  updState.value = r.state;
  appVersion.value = r.version;
  if (r.state.status === 'latest') notify(`已经是最新版本 v${r.state.version}`);
  if (r.state.status === 'dev') notify('开发模式不检查更新，打包安装后才会生效');
  if (r.state.status === 'error') notify(r.state.message, 'err');
}
/* ---------- 更新日志 ----------
 * 两个入口共用一份数据：顶栏发现新版本时点开的是「这一版」，关于页点开的是完整的按版本列表。
 * 正文优先用 GitHub Release 里的说明（发版时就是人写给用户看的那几句），
 * 拿不到再退回仓库里随包带的 CHANGELOG，保证离线也有东西看。
 */
const changelogOpen = ref(false);
/** 打开时聚焦的版本号：新版本弹窗传具体版本，关于页传空表示「从头看」 */
const changelogFocus = ref<string | null>(null);
function kindLabel(kind: ChangeKind): string {
  if (kind === 'add') return t('changelog.kindAdd');
  if (kind === 'fix') return t('changelog.kindFix');
  return t('changelog.kindTweak');
}
function itemText(item: ChangeItem): string {
  return zhUi.value ? item.zh : item.en;
}
/** 打包进程序的版本列表：草稿排在最前，同时标出「当前版本」 */
const changelogList = computed<{ entry: ChangeVersion; isCurrent: boolean }[]>(() =>
  changelogSorted().map((entry) => ({ entry, isCurrent: compareVersion(entry.version, appVersion.value) === 0 })),
);
/** 新版本那一版的更新内容：Release 说明 → 随包日志 → 空 */
const pendingNotes = computed<{ version: string; items: ChangeItem[]; fromRelease: boolean } | null>(() => {
  const s = updState.value;
  if (s.status !== 'available' && s.status !== 'ready') return null;
  const fromRelease = s.status === 'available' ? parseReleaseNotes(s.notes) : [];
  if (fromRelease.length > 0) return { version: s.version, items: fromRelease, fromRelease: true };
  const local = changelogOf(s.version);
  return { version: s.version, items: local?.items ?? [], fromRelease: false };
});
/** 关于页那一行的小结：只放前三条，剩下的让用户点进弹窗看 */
const pendingNotesBrief = computed(() => (pendingNotes.value ? pendingNotes.value.items.slice(0, 3) : []));
function openChangelog(version?: string): void {
  changelogFocus.value = version ?? null;
  changelogOpen.value = true;
}
function closeChangelog(): void {
  changelogOpen.value = false;
  changelogFocus.value = null;
}
/** 弹窗里的「下载更新」：先关掉弹窗，进度交给顶栏那颗按钮显示 */
async function onUpdateDownload(): Promise<void> {
  if (updState.value.status !== 'available') return;
  closeChangelog();
  updState.value = await window.api.downloadUpdate().then((r) => r.state);
}
async function onUpdateInstall(): Promise<void> {
  if (updState.value.status !== 'ready') return;
  await window.api.installUpdate();
}
/** 弹窗里的版本顺序：有聚焦版本就只看它，没有就列全部（当前版本高亮） */
const changelogView = computed(() => {
  const focus = changelogFocus.value;
  if (!focus) return changelogList.value;
  // 点的是「要装的那一版」时，正文用 Release 说明为准：作者刚写的那几句话最贴版本，
  // 随包的日志可能是还没补的旧稿。没有 Release 说明就退回随包条目
  const pending = pendingNotes.value;
  if (pending && pending.items.length > 0 && compareVersion(pending.version, focus) === 0) {
    return [
      {
        entry: { version: pending.version, date: changelogOf(pending.version)?.date ?? '', items: pending.items } as ChangeVersion,
        isCurrent: false,
      },
    ];
  }
  const hit = changelogList.value.filter((v) => compareVersion(v.entry.version, focus) === 0);
  return hit.length > 0 ? hit : changelogList.value;
});
/** 第一段：选包（可多选）+ 体检，把结果摊给用户看，不落盘 */
async function startInstall() {
  const picked = await window.api.pickArchives();
  if (picked.length === 0) return;
  await showPlan(picked);
}
/** 按钮选包和拖拽走同一套体检，只是路径来源不同 */
/** 这一批压缩包的来源信息（从下载页来的才有），装完由主进程写进模组目录 */
const planSources = ref<Record<string, { modId: number; fileId: number | null; version: string | null }>>({});
async function showPlan(
  paths: string[],
  sources?: Record<string, { modId: number; fileId: number | null; version: string | null }>,
) {
  planning.value = true;
  planSources.value = sources ?? {};
  try {
    const response = await window.api.planBatch(paths);
    rejectedFiles.value = response.rejected ?? [];
    if (!response.ok) {
      notify(response.message ?? '没有可安装的压缩包', 'err');
      pending.value = [];
      return;
    }
    addToOrder.value = true;
    // 默认全部勾上，但装不了的（路径穿越等）强制不勾，避免用户误以为是漏选
    pending.value = response.items.map((item) => ({ ...item, chosen: Boolean(item.canInstall) }));
  } finally {
    planning.value = false;
  }
}
function toggleAll() {
  const next = !allChosen.value;
  for (const item of pending.value) if (item.canInstall) item.chosen = next;
}
function closeModal() {
  pending.value = [];
  rejectedFiles.value = [];
  planSources.value = {};
  loaderResult.value = null;
}
/** 第二段：用户勾选确认后才真正逐个解压落盘 */
async function confirmInstall() {
  const chosen = pending.value.filter((p) => p.chosen && p.archivePath);
  if (chosen.length === 0) return;
  installing.value = true;
  try {
    // IPC 走的是 structured clone，ref 的 value 是深层 Proxy，直接传会抛
    // "An object could not be cloned."——界面上只会看到一句莫名其妙的安装失败。
    // 这里手工拆成纯对象，字段全是原始类型，克隆才稳。
    const plainSources = Object.keys(planSources.value).length
      ? Object.fromEntries(
          Object.entries(planSources.value).map(([key, value]) => [
            key,
            { modId: value.modId, fileId: value.fileId, version: value.version },
          ]),
        )
      : undefined;
    const response = await window.api.installBatch(
      chosen.map((p) => p.archivePath as string),
      addToOrder.value,
      plainSources,
    );
    if (!response.ok) {
      notify(response.message ?? '安装失败', 'err');
      return;
    }
    const results = response.results ?? [];
    pending.value = [];
    // 装完直接关弹窗，结果逐条推到右下角：以前要再点一次「好」，
    // 而且弹窗盖住了详情面板底部，用户还得先关掉才能继续操作。
    const okCount = results.filter((r) => r.ok).length;
    const failed = results.length - okCount;
    if (results.length === 0) {
      notify('安装没有返回任何结果', 'err');
    } else if (failed === 0) {
      notify(okCount === 1 ? '安装完成' : `${okCount} 个模组全部安装完成`);
    } else {
      notify(`${okCount} 个安装成功，${failed} 个失败`, 'err', 6000);
    }
    for (const r of results) {
      if (r.ok) {
        notify(
          t('installed.okMods', {
            name: r.name,
            root: r.modRoot,
            tail: isReservedFolder(r.modRoot ?? '')
              ? t('installed.okModsReserved')
              : r.ordered
                ? t('installed.okModsOrdered')
                : '',
            trashed: r.backupPath ? t('installed.okModsTrashed') : '',
          }),
          'ok',
          5000,
        );
      } else {
        notify(`${r.name}：${r.error ?? '未知原因'}`, 'err');
      }
    }
    closeModal();
    const first = results.find((r) => r.ok);
    if (first?.modRoot) selected.value = first.modRoot;
    await refresh();
    // 装完来源记录变了，发现页的「已安装」要跟着亮
    await loadSources();
    /**
     * 刚把新版装进去，之前那条「可更新」的结论已经过时了，必须重新问一遍 N 网，
     * 否则用户装完看到的还是「可更新 5」，以为没装上。
     * 只查刚装的这几个：全量重查既慢又白吃 N 网的请求配额。
     */
    const installed = results.filter((r) => r.ok && r.modRoot).map((r) => r.modRoot as string);
    if (installed.length > 0 && nexus.value.hasKey) void checkUpdates(true, installed);
  } catch (err) {
    notify(`安装失败：${(err as Error).message}`, 'err');
  } finally {
    installing.value = false;
  }
}
/* 拖拽：dragenter/dragleave 会成对乱序触发（子元素也算离开），所以用计数而不是布尔 */
const dragging = ref(false);
let dragDepth = 0;
function carriesFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes('Files');
}
function onDragEnter(e: DragEvent) {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  dragDepth += 1;
  dragging.value = true;
}
function onDragOver(e: DragEvent) {
  if (!carriesFiles(e)) return;
  // 不拦截默认行为，Electron 会把整个窗口导航到那个文件
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
}
function onDragLeave(e: DragEvent) {
  if (!carriesFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragging.value = false;
}
async function onDrop(e: DragEvent) {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dragging.value = false;
  const paths = Array.from(e.dataTransfer?.files ?? [])
    .map((file) => window.api.getPathForFile(file))
    .filter((path): path is string => Boolean(path));
  if (paths.length === 0) {
    notify('没拿到文件路径，用「安装模组」按钮选包吧', 'err');
    return;
  }
  // 拖单个 json 进来：按文件名分流，zip 永远走安装
  // - mod_database.json → 模组资料库（中文名、作者、分类）
  // - 其余（mandatory_obsolete_incompatible_dependencies.json 等）→ 社区规则包
  // 两份都是 json，只能靠名字认；认错了主进程会回一句「里面没有…」，用户换个文件即可
  if (paths.length === 1 && paths[0].toLowerCase().endsWith('.json')) {
    const name = (paths[0].split(/[\\/]/).pop() ?? '').toLowerCase();
    if (name.includes('mod_database')) {
      await importModDb(paths[0]);
    } else {
      await importRulesPack(paths[0]);
    }
    return;
  }
  await showPlan(paths);
}
async function uninstall(mod: InstalledMod) {
  if (rowBusy.value) return;
  rowBusy.value = true;
  try {
    const result = await window.api.uninstallMod(mod.folder);
    if (!result.ok) {
      if (result.message !== '已取消') notify(result.message ?? '卸载失败', 'err');
      return;
    }
    notify(`${mod.name} 已卸载，文件夹在回收站：${result.trashPath ?? ''}`);
    if (selected.value === mod.folder) selected.value = null;
    await refresh();
  } finally {
    rowBusy.value = false;
  }
}
/* ---------------- 行级展示数据预计算 ----------------
 * 已安装页以前在模板里对每一行反复调 displayNameTip / tagsOf（每行 3 次）/ flagsOf（每行 2 次，
 * 每次都重拼整组 flag）/ updateOf（每行 6 次）/ isOverridden 等，110 行一屏就是几万次函数调用；
 * 再加上任意一个 ref 变化都触发整页 patch（浮动滚动条以前也在响应式里），滚一下就要 60ms+。
 * 这里一次把行上要显示的东西算好，模板只取值；配合 v-memo，选中 / 勾选只更新动到的那一两行。
 */
const pickedSet = computed(() => new Set(picked.value));
interface InstalledRow {
  mod: InstalledMod;
  key: string;
  name: string;
  nameTip: string | undefined;
  localCustom: boolean;
  localMarkTip: string;
  tags: string[];
  tags3: string[];
  tags2: string[];
  tagsTitle: string;
  flags: ModFlag[];
  versionText: string;
  versionHand: boolean;
  versionTip: string | undefined;
  handShort: string;
  updateKind: 'update' | null;
  updateLatest: string;
  updateTip: string;
  updateChipText: string;
  newVer: string;
  unlinked: boolean;
  /** 未关联且自动搜过：N 网没有匹配结果（未关联里的子状态，用来和「还没搜过」区分） */
  noResult: boolean;
  unlinkedTip: string;
  unlinkedTag: string;
  authorText: string;
  authorTitle: string;
  orderText: string;
  sizeText: string;
  cover: string | undefined;
  pickDisabled: boolean;
  pickTitle: string;
  switchTitle: string;
}
const installedRows = computed<InstalledRow[]>(() => {
  const list = filtered.value;
  const rows: InstalledRow[] = new Array(list.length);
  const newVer = t('installed.newVer');
  for (let i = 0; i < list.length; i++) {
    const mod = list[i];
    const key = mod.folder;
    const tags = tagsOf(key);
    const update = updateOf(key);
    const isUpdate = update?.kind === 'update';
    const versionHand = isOverridden(mod, 'version');
    const unlinked = isUnlinked(key);
    const miss = unlinked ? linkNoResultOf(key) : null;
    rows[i] = {
      mod,
      key,
      name: displayNameOf(mod),
      nameTip: displayNameTip(mod),
      localCustom: localNameCustom(mod),
      localMarkTip: t('modals.localMarkTip', { name: mod.origin?.name || mod.name }),
      tags,
      tags3: tags.slice(0, 3),
      tags2: tags.slice(0, 2),
      tagsTitle: tags.join('、'),
      flags: flagsOf(key),
      versionText: mod.version ?? '—',
      versionHand,
      versionTip: versionHand ? t('installed.handVerTip') : undefined,
      handShort: t('installed.handShort'),
      updateKind: isUpdate ? 'update' : null,
      updateLatest: update?.latest ?? '',
      updateTip: isUpdate ? t('installed.latestIs', { v: update?.latest ?? newVer }) : '',
      updateChipText: isUpdate ? updateChip(mod) : '',
      newVer,
      unlinked,
      noResult: miss !== null,
      unlinkedTip: miss ? linkNoResultTip(key) : t('installed.unlinkedColTip'),
      unlinkedTag: miss ? t('installed.noResultTag') : t('installed.unlinkedTag'),
      authorText: mod.author ?? '—',
      authorTitle: mod.author ?? '',
      orderText: String(mod.orderIndex ?? t('installed.unlistedShort')),
      sizeText: fmtBytes(mod.bytes),
      cover: covers.value[key],
      pickDisabled: mod.orderIndex === null,
      pickTitle: mod.orderIndex === null ? t('installed.rowNotInOrderTip') : t('installed.rowPickTip'),
      switchTitle: mod.enabled ? t('installed.clickDisable') : t('installed.clickEnable'),
    };
  }
  return rows;
});
/* ---------------- 顺序页行级展示数据预计算 ----------------
 * 和已安装页同理：以前每行模板要调 3 次 issuesOfName（每次都新分配一个数组）+ zhNameOf + 现拼序号，
 * 拖动时 dragover 每换一行落点就整页重渲染一次。这里预计算 + v-memo，
 * 拖动只剩「离开的那行」和「进入的那行」两次最小更新。
 */
const orderPickedSet = computed(() => new Set(orderPicked.value));
const dragSet = computed(() => new Set(dragNames.value));
const flashSet = computed(() => new Set(orderFlash.value));
interface OrderRow {
  entry: OrderEntry;
  key: string;
  name: string;
  idx: string;
  label: string;
  nameTip: string | undefined;
  hasIssue: boolean;
  issueCount: number;
  issueTitle: string;
  cover: string | undefined;
  first: boolean;
  last: boolean;
}
const orderRows = computed<OrderRow[]>(() => {
  const list = orderMods.value;
  const rows: OrderRow[] = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    const zh = zhNameOf(entry.name);
    const issueList = issuesOfName(entry.name);
    rows[i] = {
      entry,
      key: entry.name + entry.line,
      name: entry.name,
      idx: String(i + 1).padStart(2, '0'),
      label: zh || entry.name,
      nameTip: zh ? t('installed.detail.origName', { name: entry.name }) : undefined,
      hasIssue: issueList.length > 0,
      issueCount: issueList.length,
      issueTitle: issueList.map((x) => x.message).join('\n'),
      cover: covers.value[entry.name],
      first: i === 0,
      last: i === list.length - 1,
    };
  }
  return rows;
});
let offNxm: (() => void) | null = null;
let offUpdate: (() => void) | null = null;
let offProgress: (() => void) | null = null;
let offAutoLinked: (() => void) | null = null;
onMounted(async () => {
  void refresh();
  // 上次检查的快照：先让「可更新 / 未关联」按旧结论显示，联网检查只负责覆盖（issue #2 第 3 条）
  void hydrateUpdateCache();
  void loadPendingPicks();
  void loadNexusStatus();
  void refreshNxm();
  void loadSources();
  void loadModTags();
  void loadRulesPack();
  void loadModDb();
  const boot = await window.api.updateState();
  updState.value = boot.state;
  appVersion.value = boot.version;
  offUpdate = window.api.onUpdateState((state) => {
    updState.value = state;
    if (state.status === 'ready') notify(`v${state.version} 已下载，点顶栏按钮重启安装`);
    if (state.status === 'error') notify(state.message, 'err');
  });
  // 主进程收到 nxm 链接时推事件过来，界面上直接刷新队列并切到发现页
  offNxm = window.api.onNxmReceived(() => {
    void refreshNxm();
    view.value = 'browse';
    notify('收到一条来自浏览器的下载请求');
  });
  // 装完后台认领到 N 网编号了：刷新编号并提示一句，更新检查才有依据。
  // 手动点「补全 N 网链接」那次的结果由 invoke 的返回值负责，别在这里再接一遍
  offAutoLinked = window.api.onAutoLinked((payload) => {
    if (payload.scope === 'manual') return;
    void onAutoLinkedRefresh(payload);
  });
  // 更新检查的进度：每问完一个模组推一次，顶栏和工具栏按钮都靠它显示「查到了第几个」
  offProgress = window.api.onUpdatesProgress((progress) => {
    updateProgress.value = progress;
  });
  void loadTranslation();
  // 离线模型的下载进度：第一次下 114 MB，切页/重启都要能看到进度
  subscribeOfflineProgress();
  // 启动后静默查一次模组更新：只点亮角标，不弹提示。
  // 这一步费 Nexus 配额（一个模组一次请求），默认关，用户可以在设置里打开。
  updateTimer = window.setTimeout(() => {
    if (!settings.value?.checkUpdateOnStart) return;
    if (settings.value.gamePath && nexus.value.hasKey) void checkUpdates(true);
  }, 6000);
  // 社区规则包：启动几秒后静默检查一次（主进程按 24h / 游戏 exe 变化 / 开关决定是否真发请求），
  // 之后每小时再问一次主进程，长时间开着程序也能在满 24h 或检测到游戏更新后自动拉新规则。
  rulesAutoTimer = window.setTimeout(() => {
    void checkRulesUpdate(true);
  }, 5000);
  rulesAutoInterval = window.setInterval(() => {
    void checkRulesUpdate(true);
  }, 60 * 60 * 1000);
  window.addEventListener('dragenter', onDragEnter);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('dragleave', onDragLeave);
  window.addEventListener('drop', onDrop);
  window.addEventListener('click', closeFileMenu);
  window.addEventListener('keydown', onGlobalKey);
  // 引导自己的键：Esc 跳过、← → 翻页。挂在 window 上是因为遮罩层里没有可聚焦元素
  window.addEventListener('keydown', onTourKey);
  window.addEventListener('resize', onTourResize);
  // 列表行数变化（筛选、搜索、装卸模组）也要重算；放在这里是为了让所有 computed 先就位
  watch(
    () => filtered.value.length,
    () => void nextTick(syncTableSb),
  );
  // 列表高度会随详情面板开合、uiScale、窗口大小变化，浮动滚动条的长度得跟着重算
  await nextTick();
  syncTableSb();
  if (tbodyEl.value && typeof ResizeObserver !== 'undefined') {
    sbResizeObserver = new ResizeObserver(() => syncTableSb());
    sbResizeObserver.observe(tbodyEl.value);
  }
});
onUnmounted(() => {
  offNxm?.();
  offUpdate?.();
  offProgress?.();
  offlineProgressOff?.();
  offAutoLinked?.();
  stopLogTimer();
  window.clearTimeout(updateTimer);
  window.clearTimeout(rulesAutoTimer);
  window.clearInterval(rulesAutoInterval);
  window.removeEventListener('dragenter', onDragEnter);
  window.removeEventListener('dragover', onDragOver);
  window.removeEventListener('dragleave', onDragLeave);
  window.removeEventListener('drop', onDrop);
  window.removeEventListener('click', closeFileMenu);
  window.removeEventListener('keydown', onGlobalKey);
  window.removeEventListener('keydown', onTourKey);
  window.removeEventListener('resize', onTourResize);
  sbResizeObserver?.disconnect();
  sbResizeObserver = null;
  window.clearTimeout(sbIdleTimer);
  if (nameFlushTimer) clearTimeout(nameFlushTimer);
});
/* ---------------- 键盘快捷键 ----------------
 * 口径：
 *  - 输入框 / 下拉里一律不抢键（Ctrl+A 要留给选字）
 *  - 焦点停在按钮上时单键不处理，否则空格会既按了按钮又改了模组开关
 *  - 有副作用的只有 Delete（弹确认框）和空格（改一行启停）
 */
const searchInput = ref<{ focus: () => void } | null>(null);
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}
/** 焦点在控件上（按钮、链接、开关）时，空格式的单键快捷键让给控件自己 */
function isControlTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  if (isTypingTarget(el)) return true;
  if (el.tagName === 'BUTTON' || el.tagName === 'A') return true;
  return typeof el.closest === 'function' && el.closest('.n-switch') !== null;
}
function gotoView(next: 'installed' | 'order' | 'browse' | 'diag' | 'translate' | 'settings'): void {
  if (next === 'browse') void openBrowse();
  else if (next === 'diag') void openDiagnose();
  else if (next === 'translate') void openTranslate();
  else view.value = next;
}
function scrollIntoViewSoon(selector: string, block: ScrollLogicalPosition = 'nearest'): void {
  void nextTick(() => {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement) el.scrollIntoView({ block });
  });
}
/** 已安装页：方向键挪「详情选中」的行；带 Shift 时把经过的这一段选进批量集合 */
function moveInstalledCursor(delta: number, extend: boolean): void {
  const list = filtered.value;
  if (list.length === 0) return;
  const cur = selected.value ? list.findIndex((m) => m.folder === selected.value) : -1;
  const raw = cur < 0 ? (delta > 0 ? 0 : list.length - 1) : cur + delta;
  const next = Math.min(list.length - 1, Math.max(0, raw));
  const target = list[next];
  if (!target) return;
  if (extend && cur >= 0 && next !== cur) {
    const from = Math.min(cur, next);
    const to = Math.max(cur, next);
    const range = list
      .slice(from, to + 1)
      .map((m) => m.folder)
      .filter((f) => pickable.value.includes(f));
    picked.value = Array.from(new Set([...picked.value, ...range]));
  } else if (!extend) {
    picked.value = [];
  }
  selected.value = target.folder;
  pickAnchor.value = target.folder;
  scrollIntoViewSoon('.trow.sel, .mcard.sel');
}
/** 加载顺序页：方向键挪多选光标（最后一项）；带 Shift 时连选一段 */
function moveOrderCursor(delta: number, extend: boolean): void {
  const list = orderMods.value;
  if (list.length === 0) return;
  const last = orderPicked.value[orderPicked.value.length - 1];
  const cur = last ? list.findIndex((e) => e.name === last) : -1;
  const raw = cur < 0 ? (delta > 0 ? 0 : list.length - 1) : cur + delta;
  const next = Math.min(list.length - 1, Math.max(0, raw));
  const target = list[next];
  if (!target) return;
  if (extend && cur >= 0) {
    const from = Math.min(cur, next);
    const to = Math.max(cur, next);
    orderPicked.value = list.slice(from, to + 1).map((e) => e.name);
  } else {
    orderPicked.value = [target.name];
  }
  orderPickAnchor.value = target.name;
  scrollIntoViewSoon('.orow.picked');
}
/** 空格：切换当前那一行的启停（多选时请用批量条，避免误改一片） */
async function toggleCursorRow(): Promise<void> {
  if (view.value === 'installed') {
    const mod = filtered.value.find((m) => m.folder === selected.value);
    if (mod) await toggleMod(mod);
    return;
  }
  if (view.value === 'order') {
    const name = orderPicked.value[orderPicked.value.length - 1];
    const entry = orderMods.value.find((e) => e.name === name);
    if (entry) await toggleByName(entry.name, entry.name, entry.enabled);
  }
}
/** Delete：已安装页卸载（多选时整批，主进程会弹确认框逐个列出） */
function deletePickedMods(): void {
  const names = pickedValid.value.length > 0 ? pickedValid.value : selected.value ? [selected.value] : [];
  if (names.length === 0) return;
  if (names.length === 1) {
    const mod = mods.value.find((m) => m.folder === names[0]);
    if (mod) void uninstall(mod);
    return;
  }
  void bulkUninstall();
}
function onGlobalKey(event: KeyboardEvent): void {
  const key = event.key;
  // 灯箱打开时只认 Esc，别让空格/方向键在背后乱动列表
  if (lightboxSrc.value) {
    if (key === 'Escape') {
      event.preventDefault();
      closeLightbox();
    }
    return;
  }
  if (key === 'Escape') {
    // 更新日志是浮在最上层的，先关它
    if (changelogOpen.value) {
      closeChangelog();
      event.preventDefault();
      return;
    }
    // 右键子菜单里正在输入新分类：先退掉输入框，别把整个菜单关了
    if (ctxNewTagEditing.value) {
      cancelCtxNewTag();
      event.preventDefault();
      return;
    }
    if (tagPanelOpen.value) {
      closeTagPanel();
      event.preventDefault();
      return;
    }
    if (ctxMenu.value) {
      // 二级菜单先收起来，再按一次才关整个菜单（和 Windows 的逐级退出一致）
      if (ctxSub.value) closeCtxSubNow();
      else closeCtxMenu();
      event.preventDefault();
      return;
    }
    if (picked.value.length > 0) {
      clearPick();
      event.preventDefault();
      return;
    }
    if (orderPicked.value.length > 0) {
      clearOrderPick();
      event.preventDefault();
    }
    return;
  }
  if (isTypingTarget(event.target)) return;
  if (key === 'F5') {
    event.preventDefault();
    void refresh();
    notify('已重新扫描 mods 目录');
    return;
  }
  if (event.ctrlKey || event.metaKey) {
    const lower = key.toLowerCase();
    if (lower === 'f') {
      event.preventDefault();
      gotoView('installed');
      void nextTick(() => searchInput.value?.focus());
      return;
    }
    if (lower === 'a') {
      if (view.value === 'installed') {
        event.preventDefault();
        picked.value = [...pickable.value];
        notify(`已选中 ${pickable.value.length} 个可操作的模组`);
      } else if (view.value === 'order') {
        event.preventDefault();
        orderPicked.value = orderMods.value.map((e) => e.name);
        notify(`已选中 ${orderMods.value.length} 行`);
      }
      return;
    }
    if (lower === 'z') {
      // 只接管「加载顺序」页的撤销：别的页面没有排序可退，Ctrl+Z 留给系统
      if (view.value === 'order') {
        event.preventDefault();
        void undoOrder();
      }
      return;
    }
    if (lower === 'd') {
      event.preventDefault();
      clearPick();
      clearOrderPick();
      return;
    }
    // Ctrl+1~7 切左侧导航
    const nav: Record<string, Parameters<typeof gotoView>[0]> = {
      '1': 'installed',
      '2': 'order',
      '3': 'browse',
      '5': 'diag',
      '6': 'translate',
      '7': 'settings',
    };
    const target = nav[key];
    if (target) {
      event.preventDefault();
      gotoView(target);
    }
    return;
  }
  // 单键：焦点在控件上就让给控件
  if (isControlTarget(event.target)) return;
  if (view.value === 'installed') {
    if (key === 'ArrowDown') {
      event.preventDefault();
      moveInstalledCursor(1, event.shiftKey);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      moveInstalledCursor(-1, event.shiftKey);
    } else if (key === 'Home') {
      event.preventDefault();
      moveInstalledCursor(-9999, event.shiftKey);
    } else if (key === 'End') {
      event.preventDefault();
      moveInstalledCursor(9999, event.shiftKey);
    } else if (key === ' ') {
      event.preventDefault();
      void toggleCursorRow();
    } else if (key === 'Delete') {
      event.preventDefault();
      deletePickedMods();
    }
    return;
  }
  if (view.value === 'order') {
    if (key === 'ArrowDown') {
      event.preventDefault();
      moveOrderCursor(1, event.shiftKey);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      moveOrderCursor(-1, event.shiftKey);
    } else if (key === 'Home') {
      event.preventDefault();
      moveOrderCursor(-9999, event.shiftKey);
    } else if (key === 'End') {
      event.preventDefault();
      moveOrderCursor(9999, event.shiftKey);
    } else if (key === ' ') {
      event.preventDefault();
      void toggleCursorRow();
    }
  }
}
</script>
<template>
  <n-config-provider :theme="naiveTheme" :theme-overrides="themeOverrides" :locale="naiveLocale" :date-locale="naiveDateLocale">
  <div class="app" :data-bg="backdropUrl ? 'on' : 'off'">
    <!-- 背景壁纸：垫在整个界面下面，透明度就是设置里的「背景可见度」 -->
    <div
      v-if="backdropUrl"
      class="backdrop"
      :style="{ backgroundImage: `url(${backdropUrl})`, opacity: bgOpacity }"
    ></div>
    <div class="titlebar">
      <div class="brand">
        <div class="brand-mark"></div>
        <div>
          <div class="brand-name">DARKTIDE FORGE</div>
          <div class="brand-sub">{{ t('app.tagline') }} · {{ appVersion }}</div>
        </div>
      </div>
      <div class="spacer"></div>
      <!-- 全局进行中指示器：任何耗时操作都会在这里出一句话，点完按钮不用猜有没有反应 -->
      <div v-if="activeTask" class="task-pill" :title="activeTaskHint">
        <span class="task-spin"></span>
        <span class="task-text">{{ activeTask }}</span>
        <span v-if="updateProgress?.label" class="task-detail">{{ updateProgress.label }}</span>
      </div>
      <!-- 搜索框已经挪进「已安装」页：它只筛已安装列表，挂在全局标题栏会让人以为能搜别的页 -->
      <AppButton class="topbar-upd" :class="{ 'upd-glow': updateDot }" :title="updateHint" @click="onUpdateClick">
        {{ updateLabel }}
      </AppButton>
      <AppButton :title="t('theme.switchTip', { name: themeLabel })" @click="toggleTheme">{{ themeLabel }}</AppButton>
      <!-- 通知中心：条子自己会消失，这里留着本次运行的全部提示，错过的也能补看 -->
      <n-popover
        v-model:show="noticesOpen"
        trigger="click"
        placement="bottom-end"
        :show-arrow="false"
        :offset="12"
        raw
        @update:show="openNotices"
      >
        <template #trigger>
          <button class="notice-btn" :class="{ hot: unreadCount > 0 }" :title="t('notice.title')" :aria-label="t('notice.title')">
            <Icon name="bell" :size="14" />
            <span v-if="unreadCount > 0" class="notice-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
          </button>
        </template>
        <div class="notice-card">
          <div class="notice-head">
            <span class="notice-title">{{ t('notice.title') }}</span>
            <button class="notice-clear" :disabled="notices.length === 0" @click="clearNotices">
              {{ t('notice.clear') }}
            </button>
          </div>
          <div v-if="notices.length === 0" class="notice-empty">{{ t('notice.empty') }}</div>
          <div v-else class="notice-list">
            <div v-for="n in notices" :key="n.id" class="notice-row" :class="n.type">
              <span class="notice-ic" aria-hidden="true"></span>
              <div class="notice-body">
                <span class="notice-text">
                  <template v-for="(seg, si) in toastParts(n.text)" :key="si">
                    <mark v-if="seg.hit" class="toast-hit">{{ seg.text }}</mark>
                    <template v-else>{{ seg.text }}</template>
                  </template>
                </span>
                <span class="notice-time">{{ noticeTime(n.at) }}</span>
              </div>
            </div>
          </div>
        </div>
      </n-popover>
      <!-- 账号入口：和设置页「账号」页同一份数据。没填 Key 也留着按钮，否则新用户找不到入口 -->
      <n-popover
        v-model:show="acctOpen"
        trigger="click"
        placement="bottom-end"
        :show-arrow="false"
        :offset="12"
        raw
        @update:show="onAccountPopover"
      >
        <template #trigger>
          <button
            class="acct-btn"
            :class="{ off: !nexus.hasKey }"
            :title="nexus.hasKey ? t('account.connectedTip', { name: nexus.account?.name ?? t('account.notConnected') }) : t('account.notConnectedTip')"
          >
            <span class="acct-ava">{{ accountInitial }}</span>
            <span v-if="nexus.account?.isPremium" class="acct-crown" :title="t('account.planPremium')"><Icon name="star" :size="9" /></span>
          </button>
        </template>
        <div class="acct-card">
          <div class="acct-head">
            <div class="acct-ava big">{{ accountInitial }}</div>
            <div class="acct-id">
              <div class="acct-name">
                {{ nexus.account?.name ?? (nexus.hasKey ? t('account.notConnected') : t('account.notConnected')) }}
                <button v-if="nexus.hasKey" class="acct-ext" :title="t('account.openPage')" :aria-label="t('account.openPage')" @click="openKeyPage"><Icon name="external" :size="12" /></button>
              </div>
              <div class="acct-plan" :class="{ premium: nexus.account?.isPremium }">
                <template v-if="!nexus.hasKey">{{ t('account.noKey') }}</template>
                <template v-else-if="nexus.account?.isPremium">Premium · {{ t('account.planPremium') }}</template>
                <template v-else>Member · {{ t('account.planFree') }}</template>
              </div>
            </div>
          </div>
          <div class="acct-sec">{{ t('account.quotaTitle') }}</div>
          <template v-if="nexus.hasKey && quota">
            <div class="acct-q">
              <div class="acct-qhead">
                <span>{{ t('account.quotaHour') }}</span>
                <b>{{ quota.hourlyLimit - quota.hourlyRemaining }} / {{ quota.hourlyLimit }}</b>
              </div>
              <div class="acct-qbar">
                <i
                  :class="'s-' + quotaStatus(quota.hourlyRemaining, quota.hourlyLimit)"
                  :style="{ width: usedPct(quota.hourlyRemaining, quota.hourlyLimit) + '%' }"
                ></i>
              </div>
              <div class="acct-qreset">{{ t('account.quotaReset', { time: quota.hourlyReset }) }}</div>
            </div>
            <div class="acct-q">
              <div class="acct-qhead">
                <span>{{ t('account.quotaDay') }}</span>
                <b>{{ quota.dailyLimit - quota.dailyRemaining }} / {{ quota.dailyLimit }}</b>
              </div>
              <div class="acct-qbar">
                <i
                  :class="'s-' + quotaStatus(quota.dailyRemaining, quota.dailyLimit)"
                  :style="{ width: usedPct(quota.dailyRemaining, quota.dailyLimit) + '%' }"
                ></i>
              </div>
              <div class="acct-qreset">{{ t('account.quotaReset', { time: quota.dailyReset }) }}</div>
            </div>
          </template>
          <div v-else class="acct-qempty">
            <template v-if="!nexus.hasKey">{{ t('account.quotaEmpty') }}</template>
            <template v-else>{{ quotaBusy ? t('account.refreshing') : quotaError || t('account.quotaNotYet') }}</template>
          </div>
          <div class="acct-acts">
            <template v-if="nexus.hasKey">
              <AppButton block :loading="quotaBusy" @click="loadQuota">{{ t('account.refresh') }}</AppButton>
              <n-popconfirm @positive-click="logoutNexus">
                <template #trigger>
                  <button class="acct-logout">{{ t('account.logout') }}</button>
                </template>
                {{ t('account.logoutConfirm') }}
              </n-popconfirm>
            </template>
            <AppButton v-else variant="primary" block @click="goAccountSettings">{{ t('account.fillKey') }}</AppButton>
          </div>
        </div>
      </n-popover>
    </div>
    <div class="body">
      <div class="rail" data-tour="rail">
        <button class="rail-item" :class="{ active: view === 'installed' }" :title="t('nav.installedTip')" @click="view = 'installed'">
          <span class="ic"><Icon name="grid" :size="18" /></span>{{ t('nav.installed') }}
        </button>
        <button class="rail-item" :class="{ active: view === 'order' }" :title="t('nav.orderTip')" @click="view = 'order'">
          <span class="ic"><Icon name="order" :size="18" /></span>{{ t('nav.order') }}
        </button>
        <button class="rail-item" :class="{ active: view === 'browse' }" :title="t('nav.browseTip')" @click="openBrowse">
          <span class="ic"><Icon name="search" :size="18" /></span>{{ t('nav.browse') }}
        </button>
        <button class="rail-item" :class="{ active: view === 'diag' }" :title="t('nav.diagTip')" @click="openDiagnose">
          <span class="ic"><Icon name="pulse" :size="18" /></span>{{ t('nav.diag') }}
          <span v-if="diagErrorCount > 0" class="rail-badge">{{ diagErrorCount }}</span>
        </button>
        <button class="rail-item" :class="{ active: view === 'translate' }" :title="t('nav.translateTip')" @click="openTranslate">
          <span class="ic"><Icon name="globe" :size="18" /></span>{{ t('nav.translate') }}
        </button>
        <button class="rail-item" :class="{ active: view === 'settings' }" :title="t('nav.settingsTip')" @click="view = 'settings'">
          <span class="ic"><Icon name="settings" :size="18" /></span>{{ t('nav.settings') }}
        </button>
      </div>
      <div class="main">
        <template v-if="!settings?.gamePath && view !== 'browse' && view !== 'settings' && view !== 'diag'">
          <div class="empty">
            <h3>{{ t('app.noGameTitle') }}</h3>
            <div class="hint">
              {{ t('app.noGameDesc1') }}<br />
              {{ t('app.noGameDesc2') }}
            </div>
            <AppButton size="md" variant="primary" @click="chooseGameDir">{{ t('app.chooseGameDir') }}</AppButton>
          </div>
        </template>
        <!-- 发现页：不依赖游戏目录，先能用起来 -->
        <template v-else-if="view === 'browse'">
          <div class="page-head">
            <div class="page-title">{{ t('browse.title') }}</div>
            <div class="page-desc">{{ t('browse.desc') }}</div>
            <div class="spacer"></div>
            <AppBadge :tone="nexus.account.isPremium ? 'ok' : 'warn'" v-if="nexus.account">
              {{ nexus.account.name }} · {{ nexus.account.isPremium ? t('browse.planPremium') : t('browse.planFree') }}
            </AppBadge>
            <AppButton size="md" v-if="nexus.hasKey" :disabled="browseLoading" @click="loadMods">
              {{ browseLoading ? t('browse.pulling') : t('browse.refresh') }}
            </AppButton>
          </div>
          <!-- 未连账号：先引导拿 key -->
          <div v-if="!nexus.hasKey" class="browse-setup">
            <h3>{{ t('browse.noKeyTitle') }}</h3>
            <div class="hint">
              {{ t('browse.noKeyDesc1') }}<br />
              {{ t('browse.noKeyDesc2') }}
            </div>
            <div class="row">
              <n-input v-model:value="keyInput" size="small" :placeholder="t('browse.keyPlaceholder')" style="flex: 1" @keyup.enter="saveKey" />
              <AppButton size="md" variant="primary" :disabled="keyBusy" @click="saveKey">{{ keyBusy ? t('browse.verifying') : t('browse.testSave') }}</AppButton>
            </div>
            <div class="hint" style="margin-top: 10px">
              {{ t('browse.howToGet') }}
              <AppButton @click="openKeyPage">{{ t('browse.openKeyPage') }}</AppButton>
            </div>
          </div>
          <template v-else>
            <!-- 浏览器转过来的下载请求 -->
            <div v-if="pendingNxm.length > 0" class="nxm-strip">
              <div class="nxm-head">
                <b>{{ t('browse.nxmTitle', { n: pendingNxm.length }) }}</b>
                <span class="dim">{{ t('browse.nxmHint') }}</span>
                <div class="spacer"></div>
                <AppButton v-if="!protocolDone" @click="registerProtocol">{{ t('browse.registerProtocol') }}</AppButton>
                <AppButton @click="clearNxmAll">{{ t('browse.clear') }}</AppButton>
              </div>
              <div v-for="item in pendingNxm" :key="item.id" class="nxm-row">
                <span class="mono">mods/{{ item.modId }}{{ item.fileId ? ` · ${t('browse.fileNo', { id: item.fileId })}` : '' }}</span>
                <span class="dim">{{ remainingText(item) }}</span>
                <div class="spacer"></div>
                <AppButton variant="primary" @click="downloadNxm(item)">{{ t('browse.addDownload') }}</AppButton>
                <AppButton @click="openModPage(item.modId)">{{ t('browse.openMod') }}</AppButton>
                <AppButton @click="dropNxm(item.id)">{{ t('browse.ignore') }}</AppButton>
              </div>
            </div>
            <div class="toolbar">
              <AppButton :variant="browseMode === 'all' ? 'primary' : 'default'" @click="setBrowseMode('all')">
                {{ t('browse.modeAll') }}
              </AppButton>
              <AppButton
                :variant="browseMode === 'tracked' ? 'primary' : 'default'"
                :title="t('browse.modeTrackedTip')"
                @click="setBrowseMode('tracked')"
              >
                <Icon name="star" :size="13" /> {{ t('browse.modeTracked') }}<span v-if="trackedCount"> · {{ trackedCount }}</span>
              </AppButton>
              <span class="toolbar-sep"></span>
              <n-input
                v-model:value="browseKeyword"
                size="small"
                :placeholder="browseMode === 'tracked' ? t('browse.trackedSearchPlaceholder') : t('browse.searchPlaceholder')"
                style="width: 240px"
                @keyup.enter="searchMods"
              />
              <AppButton :disabled="browseLoading" @click="searchMods">{{ t('browse.search') }}</AppButton>
              <template v-if="browseMode === 'all'">
                <span class="dim">{{ t('browse.sort') }}</span>
                <AppButton :variant="browseSort === 'downloads' ? 'primary' : 'default'" @click="setSort('downloads')">{{ t('browse.sortDownloads') }}</AppButton>
                <AppButton :variant="browseSort === 'endorsements' ? 'primary' : 'default'" @click="setSort('endorsements')">{{ t('browse.sortEndorsements') }}</AppButton>
                <AppButton :variant="browseSort === 'createdAt' ? 'primary' : 'default'" @click="setSort('createdAt')">{{ t('browse.sortCreated') }}</AppButton>
                <AppButton :variant="browseSort === 'updatedAt' ? 'primary' : 'default'" @click="setSort('updatedAt')">{{ t('browse.sortUpdated') }}</AppButton>
              </template>
              <div class="spacer"></div>
              <span class="count">{{ t('browse.total', { n: browseTotal }) }}</span>
            </div>
            <div class="browse-body">
              <!-- 收藏里有几条在站点上已经取不到了（作者删了/隐藏了），说明一句，免得数字对不上像是丢数据 -->
              <div v-if="browseMode === 'tracked' && trackedMissing > 0" class="tracked-missing">
                {{ t('browse.trackedMissing', { n: trackedMissing }) }}
              </div>
              <div v-if="browseLoading" class="empty"><div class="hint">{{ t('browse.loading') }}</div></div>
              <div v-else-if="browseError" class="empty">
                <h3>{{ t('browse.failTitle') }}</h3>
                <div class="hint">{{ browseError }}</div>
                <AppButton size="md" @click="loadMods">{{ t('browse.retry') }}</AppButton>
              </div>
              <div v-else-if="browseShown.length === 0" class="empty">
                <div class="hint" v-if="browseMode === 'tracked' && !browseKeyword.trim()">{{ t('browse.trackedEmpty') }}</div>
                <div class="hint" v-else>{{ browseKeyword.trim() ? t('browse.emptyKeyword', { kw: browseKeyword.trim() }) : t('browse.emptyAll') }}</div>
              </div>
              <div v-else class="cards">
                <!-- 整张卡片不再可点（避免误触跳去 N 网）：只有封面能点开放大，跳 N 网只走右下角的按钮 -->
                <div v-for="mod in browseShown" :key="mod.id" class="card">
                  <div class="card-cover">
                    <template v-if="mod.pictureUrl && !brokenCovers.has(mod.id)">
                      <img
                        :src="mod.pictureUrl"
                        alt=""
                        loading="lazy"
                        decoding="async"
                        @error="hideCover(mod.id)"
                      />
                      <button
                        type="button"
                        class="card-zoom"
                        :title="t('installed.coverZoomTip')"
                        :aria-label="t('installed.coverZoomAria', { name: zhNameOf(mod.name) || mod.name })"
                        @click.stop="openLightbox(mod.pictureUrl, zhNameOf(mod.name) || mod.name, $event.currentTarget)"
                      >
                        <span class="zoom-badge" aria-hidden="true"><Icon name="search" :size="11" /></span>
                      </button>
                    </template>
                    <div v-else class="card-ph"><Icon name="puzzle" :size="26" /></div>
                    <span class="card-id mono">#{{ mod.id }}</span>
                    <span v-if="modInstalled(mod)" class="card-installed">{{ t('browse.installed') }}</span>
                    <button
                      class="card-star"
                      :class="{ on: trackedIds.has(mod.id) }"
                      :title="trackedIds.has(mod.id) ? t('browse.starOnTip') : t('browse.starOffTip')"
                      :disabled="trackBusy === mod.id"
                      @click.stop="toggleTracked(mod)"
                    >
                      <Icon :name="trackedIds.has(mod.id) ? 'star' : 'star-off'" :size="13" />
                    </button>
                  </div>
                  <div class="card-body">
                    <div class="card-name" :title="zhNameOf(mod.name) ? t('browse.originalName', { name: mod.name }) : undefined">
                      {{ zhNameOf(mod.name) || mod.name }}
                    </div>
                    <div class="card-author">{{ mod.author ?? t('browse.unknownAuthor') }}{{ mod.version ? ` · ${mod.version}` : '' }}</div>
                    <div class="card-summary" :title="mod.summary ?? ''">{{ sumZhOf(mod.summary) || t('browse.noSummary') }}</div>
                    <div class="card-stats">
                      <span><Icon name="download" :size="12" /> {{ fmtCount(mod.downloads) }}</span>
                      <span><Icon name="thumbs-up" :size="12" /> {{ fmtCount(mod.endorsements) }}</span>
                      <div class="spacer"></div>
                      <AppButton class="card-dl" @click.stop="openFileMenu(mod)">
                        <Icon name="download" :size="13" /> {{ t('browse.downloadWord') }}
                        <Icon :name="menuMod?.id === mod.id ? 'chevron-up' : 'chevron-down'" :size="12" />
                      </AppButton>
                      <button
                        type="button"
                        class="card-nexus"
                        :title="t('browse.openNexusTip', { id: mod.id })"
                        :aria-label="t('browse.openNexusTip', { id: mod.id })"
                        @click.stop="openModPage(mod.id)"
                      >
                        <Icon name="external" :size="12" />
                        <span class="card-nexus-label">{{ t('browse.openNexusShort') }}</span>
                      </button>
                    </div>
                  </div>
                  <!-- 版本下拉：一个文件一行，带状态与下载按钮 -->
                  <div v-if="menuMod?.id === mod.id" class="file-menu" @click.stop>
                    <div class="file-menu-head">
                      <b>{{ t('browse.versions') }}</b>
                      <span class="dim" :title="mod.name">{{ zhNameOf(mod.name) || mod.name }}</span>
                    </div>
                    <div v-if="menuLoading" class="file-menu-tip">{{ t('browse.loadingFiles') }}</div>
                    <div v-else-if="menuError" class="file-menu-tip err">{{ menuError }}</div>
                    <template v-else>
                      <div v-for="file in menuVisible" :key="file.fileId" class="file-row">
                        <div class="file-main">
                          <div class="file-title">
                            <span class="file-ver mono">{{ file.version ?? t('browse.noVersion') }}</span>
                            <AppBadge :tone="file.category === 'MAIN' ? 'ok' : 'warn'">
                              {{ fileCategoryLabel(file.category) }}
                            </AppBadge>
                            <AppBadge tone="ok" v-if="fileInstalled(file)">{{ t('browse.installed') }}</AppBadge>
                          </div>
                          <div class="file-sub">
                            <span v-if="file.name && file.name !== file.version">{{ file.name }} · </span>
                            {{ file.sizeKb >= 1024 ? `${(file.sizeKb / 1024).toFixed(1)} MB` : `${file.sizeKb} KB` }}
                            <span v-if="file.uploadedAt"> · {{ file.uploadedAt.slice(0, 10) }}</span>
                          </div>
                        </div>
                        <AppButton
                          :class="{ primary: !fileInstalled(file) }"
                          :disabled="startingFile === `${mod.id}:${file.fileId}`"
                          @click.stop="startDownload(mod, file)"
                        >
                          {{ startingFile === `${mod.id}:${file.fileId}` ? t('browse.installing') : fileInstalled(file) ? t('browse.reinstall') : t('browse.download') }}
                        </AppButton>
                      </div>
                    </template>
                    <AppButton v-if="hiddenVersionCount > 0 || menuExpanded" class="file-more" @click.stop="menuExpanded = !menuExpanded">
                      {{ menuExpanded ? t('browse.collapseHistory') : t('browse.showHistory', { n: hiddenVersionCount }) }}
                    </AppButton>
                  </div>
                </div>
              </div>
            </div>
            <!-- 分页条：贴底固定，翻页时列表滚动位置不影响它 -->
            <!-- 收藏是一次全取，没有分页 -->
            <div v-if="browseMode === 'all' && browseTotal > browseCount" class="pager">
              <AppButton :disabled="browseLoading || browseOffset === 0" @click="goPage(-1)">{{ t('browse.prevPage') }}</AppButton>
              <span class="dim">{{ t('browse.page', { cur: browsePage, total: browsePages }) }}</span>
              <AppButton :disabled="browseLoading || browseOffset + browseCount >= browseTotal" @click="goPage(1)">
                {{ t('browse.nextPage') }}
              </AppButton>
              <div class="spacer"></div>
              <span class="dim">
                {{ t('browse.range', { from: browseOffset + 1, to: Math.min(browseOffset + browseCount, browseTotal), total: browseTotal }) }}
              </span>
            </div>
          </template>
        </template>
        <!-- 诊断页：环境检查 + 最近日志 -->
        <!-- 翻译中心：密钥、开关、试译、缓存都在这一页，设置页只留一个入口 -->
        <template v-else-if="view === 'translate'">
          <div class="page-head">
            <div class="page-title">{{ t('translateCenter.title') }}</div>
            <div class="page-desc">
              <template v-if="translation.engine === 'offline'">
                {{ t('translateCenter.offlineLine', { state: translation.configured ? t('translateCenter.ready') : t('translateCenter.notDownloaded'), cache: t('translateCenter.cacheCount', { n: cacheStats?.count ?? 0 }) }) }}
              </template>
              <template v-else-if="translation.configured">
                {{ t('translateCenter.youdaoLine', { key: maskedKey, cache: t('translateCenter.cacheCount', { n: cacheStats?.count ?? 0 }) }) }}
              </template>
              <template v-else>{{ t('translateCenter.youdaoNoKey') }}</template>
            </div>
            <div class="spacer"></div>
            <AppBadge :tone="translation.configured ? 'ok' : 'err'">
              {{ translation.engine === 'offline' ? (translation.configured ? t('translateCenter.modelReady') : t('translateCenter.modelMissing')) : (translation.configured ? t('translateCenter.keySaved') : t('translateCenter.notConfigured')) }}
            </AppBadge>
            <AppBadge :tone="translation.enabled ? 'ok' : 'warn'">
              {{ translation.enabled ? t('translateCenter.enabled') : t('translateCenter.disabled') }}
            </AppBadge>
            <AppButton size="sm" :disabled="!translation.configured" @click="setTranslateEnabled(!translation.enabled)">
              {{ translation.enabled ? t('translateCenter.pause') : t('translateCenter.enable') }}
            </AppButton>
          </div>
          <div class="settings-page">
            <!-- 引擎选择放在最上面：整页其余内容都跟着它变 -->
            <div class="setting-block">
              <div class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.engineTitle') }}</div>
                  <div class="setting-hint">
                    <div><b>{{ t('translateCenter.engineBoldOffline') }}</b>{{ t('translateCenter.engineDescA') }}</div>
                    <div><b>{{ t('translateCenter.engineBoldYoudao') }}</b>{{ t('translateCenter.engineDescB') }}</div>
                  </div>
                </div>
                <n-radio-group v-model:value="engineDraft" size="small" class="engine-pick" @update:value="setTranslateEngine">
                  <n-radio value="offline">{{ t('translateCenter.radioOffline') }}</n-radio>
                  <n-radio value="youdao">{{ t('translateCenter.radioYoudao') }}</n-radio>
                </n-radio-group>
              </div>
              <!-- 离线模型的状态与下载入口 -->
              <div v-if="translation.engine === 'offline'" class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.modelTitle') }}</div>
                  <div class="setting-hint">
                    <template v-if="translation.offline.state === 'ready'">
                      {{ t('translateCenter.modelReadyDesc', { size: formatMb(translation.offline.bytes) }) }}
                    </template>
                    <template v-else-if="translation.offline.state === 'downloading'">
                      {{ t('translateCenter.modelDownloading') }}
                    </template>
                    <template v-else-if="translation.offline.state === 'error'">
                      {{ t('translateCenter.modelError', { msg: translation.offline.message }) }}
                    </template>
                    <template v-else>
                      {{ t('translateCenter.modelNotReady', { size: formatMb(OFFLINE_MODEL_BYTES) }) }}
                    </template>
                  </div>
                  <div
                    v-if="translation.offline.state === 'downloading'"
                    class="offline-bar"
                    :class="{ indet: translation.offline.progress < 0 }"
                  >
                    <i :style="{ width: translation.offline.progress < 0 ? '35%' : translation.offline.progress + '%' }"></i>
                  </div>
                </div>
                <AppBadge tone="ok" v-if="translation.offline.state === 'ready'">{{ offlineBadgeText(translation.offline) }}</AppBadge>
                <AppButton
                  v-else
                  variant="primary"
                  :loading="offlineBusy || translation.offline.state === 'downloading'"
                  @click="prepareOfflineModel"
                >
                  {{ translation.offline.state === 'downloading' ? t('translateCenter.downloading') : translation.offline.state === 'error' ? t('translateCenter.retry') : t('translateCenter.downloadModel') }}
                </AppButton>
              </div>
              <!-- 两个开关与引擎无关：离线、有道都吃这一套 -->
              <div class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.detailTitle') }}</div>
                  <div class="setting-hint">
                    <template v-if="translation.configured">{{ t('translateCenter.detailOn') }}</template>
                    <template v-else-if="translation.engine === 'offline'">{{ t('translateCenter.needModel') }}</template>
                    <template v-else>{{ t('translateCenter.needKey') }}</template>
                  </div>
                </div>
                <AppSwitch
                  :value="translation.enabled && translation.configured"
                  :disabled="!translation.configured || !zhUi"
                  :title="translation.enabled ? t('translateCenter.clickOff') : t('translateCenter.clickOn')"
                  @update:value="setTranslateEnabled(!translation.enabled)"
                />
              </div>
              <div class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.namesTitle') }}</div>
                  <div class="setting-hint">
                    <template v-if="translation.configured">{{ t('translateCenter.namesOn') }}</template>
                    <template v-else-if="translation.engine === 'offline'">{{ t('translateCenter.needModel') }}</template>
                    <template v-else>{{ t('translateCenter.needKey') }}</template>
                  </div>
                </div>
                <AppSwitch
                  :value="translation.enabled && translation.names && translation.configured"
                  :disabled="!translation.configured || !zhUi"
                  :title="translation.names ? t('translateCenter.clickOff') : t('translateCenter.clickOn')"
                  @update:value="setNamesTranslated(!translation.names)"
                />
              </div>
              <!-- 英文界面下这两个开关本来就不生效，明说一句，免得以为坏了 -->
              <div v-if="!zhUi" class="setting-hint zh-only-note">{{ t('translateCenter.zhOnly') }}</div>
            </div>
            <!-- 有道只在选中它时出现：密钥表单摆在那儿会让人以为必须填 -->
            <div v-if="translation.engine === 'youdao'" class="setting-block">
              <div class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.youdaoTitle') }}</div>
                  <div class="setting-hint">
                    {{ t('translateCenter.youdaoDesc1') }}
                    {{ t('translateCenter.youdaoDesc2') }}
                  </div>
                </div>
                <AppButton @click="openYoudaoConsole">{{ t('translateCenter.consoleEntry') }}</AppButton>
              </div>
              <div class="setting-row inputs">
                <n-input v-model:value="tKeyInput" size="small" :placeholder="t('translateCenter.appKeyPh')" />
                <n-input v-model:value="tSecretInput" size="small" type="password" show-password-on="click" :placeholder="t('translateCenter.appSecretPh')" @keyup.enter="saveTranslateKeys" />
                <AppButton size="md" variant="primary" :disabled="tBusy" @click="saveTranslateKeys">
                  {{ tBusy ? t('translateCenter.testing') : t('translateCenter.saveTest') }}
                </AppButton>
              </div>
              <div v-if="tResult" class="setting-hint">
                <AppBadge :tone="tResult.ok ? 'ok' : 'err'">{{ tResult.ok ? t('translateCenter.connOk') : t('translateCenter.testFail') }}</AppBadge>
                <span v-if="tResult.ok"> {{ t('translateCenter.sample', { text: tResult.sample }) }}</span>
                <span v-else> {{ tResult.message }}</span>
              </div>
            </div>
            <div class="setting-block">
              <div class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.trialTitle') }}</div>
                  <div class="setting-hint">
                    {{ t('translateCenter.trialDesc') }}
                    <template v-if="translation.engine === 'offline'">{{ t('translateCenter.trialHintOffline') }}</template>
                  </div>
                </div>
                <AppButton @click="trialText = TRIAL_SAMPLE">{{ t('translateCenter.fillSample') }}</AppButton>
              </div>
              <div class="trial-box">
                <n-input
                  v-model:value="trialText"
                  type="textarea"
                  :autosize="{ minRows: 3, maxRows: 6 }"
                  :placeholder="t('translateCenter.trialPh')"
                />
                <div class="trial-foot">
                  <span class="hint">{{ t('translateCenter.chars', { n: trialText.trim().length }) }}</span>
                  <div class="spacer"></div>
                  <AppButton size="sm" :disabled="trialBusy || !trialText.trim()" @click="runTrial">
                    {{ trialBusy ? t('translateCenter.translating') : t('translateCenter.trial') }}
                  </AppButton>
                </div>
              </div>
              <div v-if="trialOut" class="trial-out">
                <div class="trial-meta">{{ t('translateCenter.elapsed', { ms: trialMs }) }}</div>
                <p>{{ trialOut }}</p>
              </div>
              <div v-if="trialErr" class="trans-state err">{{ trialErr }}</div>
              <div v-if="!translation.configured" class="setting-hint">{{ translation.engine === 'offline' ? t('translateCenter.trialNeedModel') : t('translateCenter.trialNeedKey') }}</div>
            </div>
            <div class="setting-block">
              <div class="setting-row">
                <div class="setting-text">
                  <div class="setting-name">{{ t('translateCenter.cacheTitle') }}</div>
                  <div class="setting-hint">
                    {{ t('translateCenter.cacheDesc1') }}
                    {{ t('translateCenter.cacheDesc2') }}
                  </div>
                </div>
                <AppBadge>{{ t('translateCenter.cacheBadge', { n: cacheStats?.count ?? '—', size: cacheSizeText }) }}</AppBadge>
                <AppButton :disabled="cacheBusy" @click="refreshCacheStats">{{ t('translateCenter.refresh') }}</AppButton>
                <AppButton
                  v-if="!cacheConfirmClear"
                  variant="danger"
                  :disabled="cacheBusy || !cacheStats?.count"
                  @click="cacheConfirmClear = true"
                >{{ t('translateCenter.clear') }}</AppButton>
              </div>
              <div v-if="cacheConfirmClear" class="setting-row confirm-row">
                <span class="log-warn">{{ t('translateCenter.clearWarn', { n: cacheStats?.count ?? 0 }) }}</span>
                <div class="spacer"></div>
                <AppButton :disabled="cacheBusy" @click="cacheConfirmClear = false">{{ t('translateCenter.cancel') }}</AppButton>
                <AppButton variant="danger" :disabled="cacheBusy" @click="clearTranslateCache">
                  {{ cacheBusy ? t('translateCenter.clearing') : t('translateCenter.confirmClear') }}
                </AppButton>
              </div>
            </div>
          </div>
        </template>
        <template v-else-if="view === 'diag'">
          <div class="toolbar">
            <span class="count">
              <template v-if="diagRan">
                {{ t('diag.countError') }} <b>{{ diagCounts.error }}</b> · {{ t('diag.countWarn') }} <b>{{ diagCounts.warn }}</b> ·
                {{ t('diag.countInfo') }} <b>{{ diagCounts.info }}</b> · {{ t('diag.countOk') }} <b>{{ diagCounts.ok }}</b>
              </template>
              <template v-else>{{ t('diag.notRun') }}</template>
            </span>
            <div class="spacer"></div>
            <AppBadge tone="err" v-if="diagRan && diagCounts.error > 0">{{ diagHeadlineText }}</AppBadge>
            <AppBadge tone="warn" v-else-if="diagRan && diagCounts.warn > 0">{{ diagHeadlineText }}</AppBadge>
            <AppBadge tone="ok" v-else-if="diagRan">{{ diagHeadlineText }}</AppBadge>
            <AppButton :disabled="diagBusy" @click="runDiagnose">
              {{ diagBusy ? t('diag.checking') : t('diag.recheck') }}
            </AppButton>
            <AppButton :disabled="diagBusy" @click="copyDiagnoseReport">{{ t('diag.copyReport') }}</AppButton>
            <AppButton @click="openLogDir">{{ t('diag.openLogDir') }}</AppButton>
          </div>
          <div class="diag-scroll">
            <div v-if="diagBusy && !diagRan" class="empty" style="height: 200px">
              <div class="hint">{{ t('diag.loadingHint') }}</div>
            </div>
            <div v-for="group in diagGroups" :key="group.group" class="diag-group">
              <h4>{{ group.label }}</h4>
              <div v-for="item in group.items" :key="item.id" class="diag-item" :class="item.status">
                <span class="dot" :class="item.status === 'error' ? 'err' : item.status === 'warn' ? 'warn' : 'ok'"></span>
                <div class="grow">
                  <div class="diag-title">
                    {{ diagText('title', item) }}
                    <span class="diag-tag">{{ item.status === 'error' ? t('diag.tagError') : item.status === 'warn' ? t('diag.tagWarn') : item.status === 'info' ? t('diag.tagInfo') : t('diag.tagOk') }}</span>
                  </div>
                  <div class="diag-detail">{{ diagText('detail', item) }}</div>
                  <div v-if="diagText('fix', item) || item.action" class="diag-fix">
                    <span v-if="diagText('fix', item)">→ {{ diagText('fix', item) }}</span>
                    <AppButton
                      v-if="item.action"
                      variant="primary"
                      :loading="diagActionBusy === item.action.label"
                      :disabled="Boolean(diagActionBusy) && diagActionBusy !== item.action.label"
                      @click="runDiagnoseAction(item)"
                    >
                      {{ diagActionLabel(item) }}
                    </AppButton>
                  </div>
                </div>
              </div>
            </div>
            <!-- 社区规则：原「依赖」页删掉后搬过来的 —— 过时模组、互斥、必装缺、必装没前置
                 这四类都是「照着做就能修好」的，配一键按钮比纯文字有用。
                 规则数据由用户自己导入，没导入时这里给入口，不能整块消失。 -->
            <div v-if="rules" class="diag-group" data-goto="rules" :class="{ flash: flashSettingBlock === 'rules' }">
              <h4>
                {{ t('diag.rulesTitle') }}
                <AppBadge :tone="rulesReady && ruleIssueCount > 0 ? 'warn' : 'ok'">
                  {{ !rulesReady ? t('diag.rulesOff') : ruleIssueCount > 0 ? t('diag.rulesCount', { n: ruleIssueCount }) : t('diag.tagOk') }}
                </AppBadge>
                <span v-if="rulesReady" class="diag-sub">
                  {{ t('diag.rulesVersion', { v: rules.version }) }} ·
                  {{ rulesPack.lastCheckedAt ? t('diag.rulesCheckedAt', { when: fmtDateTime(rulesPack.lastCheckedAt) }) : t('diag.rulesNotChecked') }}
                </span>
              </h4>
              <div v-if="!rulesReady" class="issue">
                <div class="grow" style="min-width: 0">
                  <div>{{ t('diag.rulesMissing') }}</div>
                  <div class="dep-fix">
                    <AppButton
                      variant="primary"
                      :loading="rulesCheckBusy"
                      :disabled="rulesPackBusy"
                      @click="checkRulesUpdate(false)"
                    >
                      {{ rulesCheckBusy ? t('diag.rulesChecking') : t('diag.rulesImportBtn') }}
                    </AppButton>
                    <AppButton :disabled="rulesPackAnyBusy" @click="importRulesPack()">
                      {{ t('diag.rulesGetBtn') }}
                    </AppButton>
                  </div>
                </div>
              </div>
              <template v-if="rulesReady">
              <div v-for="pair in conflictCards" :key="pair.key" class="rule-conflict">
                <div class="rule-conflict-title">
                  <span class="dot err"></span>
                  <span>{{ pair.text }}</span>
                </div>
                <div class="conflict-grid">
                  <template v-for="(item, idx) in [pair.a, pair.b]" :key="item.folder + (idx === 0 ? ':a' : ':b')">
                    <div class="conflict-card">
                      <button
                        v-if="item.cover"
                        type="button"
                        class="rule-icon-btn"
                        :title="t('installed.coverZoomTip')"
                        :aria-label="t('installed.coverZoomAria', { name: item.title })"
                        @click="openLightbox(item.cover, item.title, $event.currentTarget)"
                      >
                        <span class="conflict-icon" aria-hidden="true">
                          <img :src="item.cover" alt="" loading="lazy" decoding="async" />
                        </span>
                        <span class="zoom-badge" aria-hidden="true"><Icon name="search" :size="11" /></span>
                      </button>
                      <span v-else class="conflict-icon conflict-icon-empty" aria-hidden="true"><Icon name="puzzle" :size="22" /></span>
                      <div class="conflict-body">
                        <div class="conflict-name" :title="item.title">{{ item.title }}</div>
                        <div class="conflict-meta" :title="item.meta">{{ item.meta }}</div>
                        <p v-if="item.desc" class="conflict-desc" :title="item.desc">{{ item.desc }}</p>
                      </div>
                      <AppButton
                        size="sm"
                        :disabled="rulesBusy"
                        :title="t('diag.disableMod', { name: item.title })"
                        :aria-label="t('diag.disableMod', { name: item.title })"
                        @click="disableRuleMod(item.folder)"
                      >{{ t('diag.disable') }}</AppButton>
                    </div>
                    <div v-if="idx === 0" class="conflict-vs" aria-hidden="true">×</div>
                  </template>
                </div>
              </div>
              <div v-if="(rules.obsolete || []).length > 0" class="issue dep-issue">
                <span class="dot warn"></span>
                <div class="grow" style="min-width: 0">
                  <div>
                    {{ t('diag.obsoleteLine', { n: rules.obsolete.length, list: rules.obsolete.slice(0, 4).map((f) => zhNameOf(f) || f).join('、') }) }}
                    <span v-if="rules.obsolete.length > 4">{{ t('diag.etc') }}</span>
                  </div>
                  <div class="dep-fix">
                    <AppButton :disabled="rulesBusy" @click="disableObsolete">{{ t('diag.disableAllObsolete') }}</AppButton>
                  </div>
                </div>
              </div>
              <div v-for="dep in rules.missingRequired" :key="'mr' + dep.required" class="issue dep-issue">
                <span class="dot warn"></span>
                <div class="grow" style="min-width: 0">
                  <div>
                    {{ t('diag.missingLine', { mods: missingUsedText(dep), name: zhNameOf(dep.required) || dep.required }) }}
                  </div>
                  <div class="dep-fix">
                    <AppButton
                      :disabled="rulesBusy"
                      :title="zhNameOf(dep.required) ? t('diag.zhNameTip', { name: zhNameOf(dep.required) }) : ''"
                      @click="openDepSearch(dep.required)"
                    >
                      {{ t('diag.searchOnNexus', { name: dep.required }) }}
                    </AppButton>
                  </div>
                </div>
              </div>
              <div v-if="rules.mandatoryNotFirst.length > 0" class="issue dep-issue">
                <span class="dot warn"></span>
                <div class="grow" style="min-width: 0">
                  <div>{{ t('diag.mandatoryLine', { n: rules.mandatoryNotFirst.length }) }}</div>
                  <!-- 先把要挪的名单摆出来，用户才知道按钮会动哪几个 -->
                  <div class="dep-names">
                    <span v-for="name in rules.mandatoryNotFirst" :key="'mn' + name" class="dep-name">{{
                      zhNameOf(name) || name
                    }}</span>
                  </div>
                  <div class="dep-fix">
                    <AppButton
                      :disabled="rulesBusy"
                      :title="t('diag.mandatoryMoveTip', { n: rules.mandatoryNotFirst.length })"
                      @click="moveMandatoryTop"
                    >{{ t('diag.moveTopSome', { n: rules.mandatoryNotFirst.length }) }}</AppButton>
                  </div>
                </div>
              </div>
              <div v-if="ruleIssueCount === 0" class="issue">
                {{ t('diag.allClear') }}
              </div>
              </template>
            </div>
            <AppPanel class="diag-panel">
              <template #title>
                {{ t('diag.recentLog') }}
                <span class="diag-sub">
                  {{ t('diag.logStat', { size: fmtBytes(logBytes), n: logFileCount }) }}
                  <template v-if="logFull">{{ t('diag.logFullMode') }}</template>
                </span>
              </template>
              <div class="log-tools">
                <AppButton :variant="logLevel === 'all' ? 'primary' : 'default'" @click="logLevel = 'all'">{{ t('diag.logAll') }}</AppButton>
                <AppButton :variant="logLevel === 'warn' ? 'primary' : 'default'" @click="logLevel = 'warn'">{{ t('diag.logWarn') }}</AppButton>
                <AppButton :variant="logLevel === 'error' ? 'primary' : 'default'" @click="logLevel = 'error'">{{ t('diag.logErr') }}</AppButton>
                <div class="spacer"></div>
                <AppButton v-if="!logFull" @click="showFullLog">{{ t('diag.logEarlier') }}</AppButton>
                <AppButton v-else @click="backToTail">{{ t('diag.logLatest') }}</AppButton>
                <template v-if="!confirmClearLog">
                  <AppButton @click="confirmClearLog = true">{{ t('diag.logClearToday') }}</AppButton>
                </template>
                <template v-else>
                  <span class="log-warn">{{ t('diag.logClearWarn') }}</span>
                  <AppButton @click="confirmClearLog = false">{{ t('diag.cancel') }}</AppButton>
                  <AppButton variant="danger" @click="clearTodayLog">{{ t('diag.confirmClear') }}</AppButton>
                </template>
              </div>
              <!-- 内存缓冲模式：结构化行，级别可筛 -->
              <div v-if="!logFull" class="log-box">
                <div v-if="logFiltered.length === 0" class="log-empty">
                  {{ logLevel === 'all' ? t('diag.logEmptyAll') : t('diag.logEmptyLevel') }}
                </div>
                <div v-for="(line, i) in logFiltered" :key="i" class="log-row" :class="line.level">
                  <span class="log-t mono">{{ logTime(line.at) }}</span>
                  <span class="log-lv">{{ logLevelText(line.level) }}</span>
                  <span class="log-m" :title="logLineText(line.text)">{{ logLineText(line.text) }}</span>
                </div>
              </div>
              <!-- 完整文件模式：直接显示文件里的原始行 -->
              <div v-else class="log-box">
                <div v-if="logFull.length === 0" class="log-empty">{{ t('diag.logEmptyFile') }}</div>
                <div v-for="(line, i) in logFull" :key="i" class="log-row raw">
                  <span class="log-m" :title="line">{{ line }}</span>
                </div>
              </div>
              <div class="log-path mono">{{ logDir }}</div>
            </AppPanel>
          </div>
        </template>
        <!-- 设置页：按分页收好，一页只放同类设置 —— 以前五组竖着排要滚四五屏 -->
        <template v-else-if="view === 'settings'">
          <div class="page-head">
            <div class="page-title">{{ t('settings.title') }}</div>
            <div class="page-desc">{{ t('settings.desc') }}</div>
            <div class="spacer"></div>
            <n-input
              v-model:value="setQuery"
              size="small"
              clearable
              :placeholder="t('settings.searchPlaceholder')"
              class="set-search"
            />
          </div>
          <div class="set-tabs">
            <button
              v-for="tb in SET_TABS"
              :key="tb.key"
              class="set-tab"
              :class="{ active: setTab === tb.key }"
              :title="t('settings.tabSwitchTip', { name: t(tb.name) })"
              @click="pickTab(tb.key)"
            >
              <span class="set-tab-ic"><Icon :name="tb.icon" :size="15" /></span>
              <span>{{ t(tb.name) }}</span>
              <span
                v-if="setQuery.trim() && setOtherHits.some((h) => h.key === tb.key)"
                class="set-tab-dot"
                :title="t('settings.hitHere')"
              ></span>
            </button>
          </div>
          <!-- 别的分页有命中就列出来：当前页可能一条都没有，光靠标签上的小点不够显眼 -->
          <div v-if="setQuery.trim() && setOtherHits.length" class="set-hits">
            <span>{{ t('settings.otherHits') }}</span>
            <button v-for="h in setOtherHits" :key="h.key" class="set-hit" @click="pickTab(h.key)">
              <Icon :name="h.icon" :size="13" /> {{ t(h.name) }}
            </button>
          </div>
          <div class="settings-page">
            <!-- ============ 常规 ============ -->
            <template v-if="setTab === 'general'">
              <div class="set-group" v-show="setHit('语言 language 中文 english 英文')">{{ t('settings.group.language') }}</div>
              <div class="set-block" v-show="setHit('语言 language 中文 english 英文')">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="globe" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ t('settings.language.name') }}</div>
                      <div class="set-hint">{{ t('settings.language.hint') }}</div>
                    </div>
                  </div>
                  <div class="lang-chips">
                    <button
                      v-for="opt in LANG_OPTIONS"
                      :key="opt.key"
                      class="chip"
                      :class="{ on: currentLanguage === opt.key }"
                      @click="setLanguage(opt.key)"
                    >
                      {{ t(opt.label) }}
                    </button>
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('启动 恢复 页面 窗口 托盘 开机 自启 后台')">{{ t('settings.group.launch') }}</div>
              <div class="set-block" v-show="setHit('启动 恢复 页面 窗口 托盘 开机 自启 后台')">
                <div class="set-row" v-show="setHit('恢复 上次 页面 启动 位置')">
                  <span class="set-ic"><Icon name="undo" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.restoreLastView') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.restoreLastViewHint') }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppSwitch
                      :value="Boolean(settings?.restoreLastView)"
                      :title="settings?.restoreLastView ? t('settings.toggleOff') : t('settings.toggleOn')"
                      @update:value="setRestoreLastView(!settings?.restoreLastView)"
                    />
                  </div>
                </div>
                <div class="set-row" v-show="setHit('托盘 关闭 窗口 后台 下载')">
                  <span class="set-ic"><Icon name="pin" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.trayOnClose') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.trayOnCloseHint') }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppSwitch
                      :value="Boolean(settings?.trayOnClose)"
                      :title="settings?.trayOnClose ? t('settings.toggleOff') : t('settings.toggleOn')"
                      @update:value="setDesktop({ trayOnClose: !settings?.trayOnClose })"
                    />
                  </div>
                </div>
                <div class="set-row" v-show="setHit('开机 自启 启动 登录 windows')">
                  <span class="set-ic"><Icon name="rocket" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.autoLaunch') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.autoLaunchHint') }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppSwitch
                      :value="Boolean(settings?.autoLaunch)"
                      :title="settings?.autoLaunch ? t('settings.toggleOff') : t('settings.toggleOn')"
                      @update:value="setDesktop({ autoLaunch: !settings?.autoLaunch })"
                    />
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('通知 位置 弹出 角落 测试')">{{ t('settings.group.notify') }}</div>
              <div class="set-block" v-show="setHit('通知 位置 弹出 角落 测试')">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="bell" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ t('settings.rows.notifyPos') }}</div>
                      <div class="set-hint">{{ t('settings.rows.notifyPosHint') }}</div>
                    </div>
                    <div class="set-ctl">
                      <AppButton @click="notify(t('settings.rows.notifyTestToast'))">{{ t('settings.rows.notifyTest') }}</AppButton>
                    </div>
                  </div>
                  <div class="toast-pos">
                    <div class="tp-frame">
                      <span class="tp-title">DARKTIDE FORGE</span>
                      <button
                        v-for="p in TOAST_POS"
                        :key="p.key"
                        class="tp-btn"
                        :class="[p.key, { active: currentToastPos === p.key }]"
                        :title="t('settings.rows.toastPosTip', { name: t(p.name) })"
                        @click="setToastPos(p.key)"
                      >
                        {{ t(p.name) }}
                      </button>
                    </div>
                    <div class="tp-hint">{{ t('settings.rows.toastCurrent', { name: t(TOAST_POS.find((p) => p.key === currentToastPos)?.name ?? 'toast.br') }) }}</div>
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('帮助 新手 引导 教程 怎么用')">{{ t('settings.group.help') }}</div>
              <div class="set-block" v-show="setHit('帮助 新手 引导 教程 怎么用')">
                <div class="set-row" data-tour="tourEntry">
                  <span class="set-ic"><Icon name="graduation" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.tour') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.tourHint') }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton data-tour="tourEntryBtn" @click="startTour">{{ t('settings.rows.tourBtn') }}</AppButton>
                  </div>
                </div>
              </div>
              <div class="set-note">
                {{ t('settings.rows.tourNote') }}
              </div>
            </template>
            <!-- ============ 外观 ============ -->
            <template v-else-if="setTab === 'appearance'">
              <div class="set-group" v-show="setHit('主题 配色 色调 皮肤')">{{ t('theme.title') }}</div>
              <div class="set-block" v-show="setHit('主题 配色 色调 皮肤')">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="palette" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ t('settings.rows.theme') }}</div>
                      <div class="set-hint">{{ t('settings.rows.themeHint') }}</div>
                    </div>
                  </div>
                  <div class="theme-grid">
                    <button
                      v-for="tm in THEME_META"
                      :key="tm.key"
                      class="theme-chip"
                      :class="{ active: currentTheme === tm.key }"
                      :title="t(tm.hint)"
                      @click="setTheme(tm.key)"
                    >
                      <span class="swatch" :style="{ background: `linear-gradient(135deg, ${tm.bg} 52%, ${tm.accent})` }"></span>
                      <span class="theme-chip-name">{{ t(tm.name) }}</span>
                    </button>
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('壁纸 背景 可见度 不透明度 纯色 图片')">{{ t('settings.rows.bgGroup') }}</div>
              <div class="set-block" v-show="setHit('壁纸 背景 可见度 不透明度 纯色 图片')">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="wallpaper" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ t('settings.rows.bg') }}</div>
                      <div class="set-hint">{{ t('settings.rows.bgHint') }}</div>
                    </div>
                  </div>
                  <div class="wall-grid">
                    <button class="wall-chip" :class="{ active: settings?.bgMode === 'none' }" @click="setBgMode('none')">
                      <span class="wall-blank">{{ t('settings.rows.bgBlank') }}</span>
                    </button>
                    <button
                      v-for="w in WALLPAPERS"
                      :key="w.key"
                      class="wall-chip"
                      :class="{ active: settings?.bgMode === w.key }"
                      @click="setBgMode(w.key)"
                    >
                      <img :src="wallpaperUrl(w.key)" :alt="t(w.name)" />
                      <span>{{ t(w.name) }}</span>
                    </button>
                    <button class="wall-chip" :class="{ active: settings?.bgMode === 'custom' }" @click="setBgMode('custom')">
                      <span class="wall-blank">{{ t('settings.rows.bgCustom') }}</span>
                    </button>
                  </div>
                </div>
                <div class="set-row" v-show="setHit('背景 可见度 不透明度 深浅')">
                  <span class="set-ic"><Icon name="moon" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.bgOpacity') }}</div>
                    <div class="set-hint">{{ t('settings.rows.bgOpacityHint') }}</div>
                  </div>
                  <div class="set-ctl opacity-ctl">
                    <n-slider
                      :value="settings?.bgOpacity ?? 35"
                      :min="0"
                      :max="100"
                      :step="5"
                      :disabled="!backdropUrl"
                      style="width: 150px"
                      @update:value="setBgOpacity"
                      @dragend="commitBgOpacity(settings?.bgOpacity ?? 35)"
                    />
                    <span class="mono dim">{{ settings?.bgOpacity ?? 35 }}%</span>
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('缩放 界面 字号 大小')">{{ t('settings.rows.scaleGroup') }}</div>
              <div class="set-block" v-show="setHit('缩放 界面 字号 大小')">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="search" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ t('settings.rows.scale') }}</div>
                      <div class="set-hint">{{ t('settings.rows.scaleHint') }}</div>
                    </div>
                  </div>
                  <div class="seg-row">
                    <button
                      v-for="opt in SCALE_OPTIONS"
                      :key="opt.value"
                      class="seg-btn"
                      :class="{ active: Math.abs((settings?.uiScale ?? 1) - opt.value) < 0.001 }"
                      @click="setUiScale(opt.value)"
                    >
                      {{ opt.label }}
                    </button>
                  </div>
                </div>
              </div>
            </template>
            <!-- ============ 模组 ============ -->
            <template v-else-if="setTab === 'mods'">
              <div class="set-group" v-show="setHit('模组 更新 检查 启动 配额 版本')">{{ t('settings.group.modsUpdate') }}</div>
              <div class="set-block" v-show="setHit('模组 更新 检查 启动 配额 版本')">
                <div class="set-row" v-show="setHit('模组 更新 检查 启动 配额 自动')">
                  <span class="set-ic"><Icon name="refresh" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.checkUpdateOnStart') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.checkUpdateOnStartHint') }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppSwitch
                      :value="Boolean(settings?.checkUpdateOnStart)"
                      :title="settings?.checkUpdateOnStart ? t('settings.toggleOff') : t('settings.toggleOn')"
                      @update:value="setAutomation({ checkUpdateOnStart: !settings?.checkUpdateOnStart })"
                    />
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('游戏 目录 路径 更换')">{{ t('settings.group.gameDir') }}</div>
              <div class="set-block" v-show="setHit('游戏 目录 路径 更换')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="gamepad" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.gameDir') }}</div>
                    <div class="set-hint mono">{{ settings?.gamePath || t('settings.rows.gameDirEmpty') }}</div>
                    <div class="set-state" :class="gamePathState.tone">
                      <span class="dot"></span>{{ t(gamePathState.text) }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton @click="chooseGameDir">{{ t('settings.rows.changeDir') }}</AppButton>
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('关联 n网 编号 补全 链接 搜索')">{{ t('settings.group.netLink') }}</div>
              <div class="set-block" v-show="setHit('关联 n网 编号 补全 链接 搜索')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="link" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.autoLink') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.autoLinkHint') }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton variant="primary" :loading="autoLinkBusy" @click="autoFillLinks">
                      {{ autoLinkBusy ? t('settings.rows.autoLinkBusy') : t('settings.rows.autoLinkBtn') }}
                    </AppButton>
                  </div>
                </div>
              </div>
              <div class="set-note">
                {{ t('settings.rows.autoLinkNote') }}
              </div>
              </template>
            <!-- ============ 账号 ============ -->
            <template v-else-if="setTab === 'account'">
              <div class="set-group" v-show="setHit('中文名 数据库 资料库 规则 规则包 社区 排序 冲突 依赖 导入 移除')">{{ t('settings.group.dataSource') }}</div>
              <div class="set-block" v-show="setHit('中文名 数据库 资料库 规则 规则包 社区 排序 冲突 依赖 导入 移除')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="book" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.modDb') }}</div>
                    <div class="set-hint">
                      <template v-if="modDb.imported">
                        {{ t('settings.rows.modDbImported', { count: modDb.count, withZh: modDb.withZh, source: modDb.source, version: modDb.version ? t('settings.rows.modDbImportedVersion', { version: modDb.version }) : '' }) }}
                      </template>
                      <template v-else>
                        {{ t('settings.rows.modDbEmpty') }}
                      </template>
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton variant="primary" :loading="modDbBusy" @click="importModDb()">
                      {{ modDb.imported ? t('settings.rows.modDbReimport') : t('settings.rows.modDbImport') }}
                    </AppButton>
                    <AppButton :disabled="modDbBusy" @click="openModDbSource">{{ t('settings.rows.modDbGet') }}</AppButton>
                    <n-popconfirm v-if="modDb.imported" @positive-click="clearModDb">
                      <template #trigger>
                        <AppButton :disabled="modDbBusy">{{ t('settings.rows.modDbRemove') }}</AppButton>
                      </template>
                      {{ t('settings.rows.modDbRemoveConfirm') }}
                    </n-popconfirm>
                  </div>
                </div>
              </div>
              <div class="set-note">
                {{ t('settings.rows.modDbNote') }}
              </div>
              <div class="set-block" v-show="setHit('规则 规则包 社区 排序 冲突 依赖 导入 移除 自动 更新 检查')" data-goto="rulesPack" :class="{ flash: flashSettingBlock === 'rulesPack' }">
                <div class="set-row">
                  <span class="set-ic"><Icon name="puzzle" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.rulesPack') }}</div>
                    <div class="set-hint">
                      <template v-if="rulesPack.imported">
                        {{ t('settings.rows.rulesPackImported', {
                          version: rulesPack.version,
                          obsolete: rulesPack.counts.obsolete,
                          orderRules: rulesPack.counts.orderRules,
                          conflicts: rulesPack.counts.conflicts,
                          deps: rulesPack.counts.dependencies,
                          source: rulesPack.source,
                        }) }}
                        <div class="mono">
                          {{ t('settings.rows.rulesPackTimes', {
                            importedAt: fmtDateTime(rulesPack.importedAt),
                            checkedAt: rulesPack.lastCheckedAt ? fmtDateTime(rulesPack.lastCheckedAt) : t('settings.rows.rulesPackNeverChecked'),
                          }) }}
                        </div>
                      </template>
                      <template v-else>
                        {{ t('settings.rows.rulesPackEmpty') }}
                      </template>
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton
                      variant="primary"
                      :loading="rulesCheckBusy"
                      :disabled="rulesPackBusy"
                      @click="checkRulesUpdate(false)"
                    >
                      {{ rulesCheckBusy
                        ? t('settings.rows.rulesPackChecking')
                        : rulesPack.imported
                          ? t('settings.rows.rulesPackCheck')
                          : t('settings.rows.rulesPackFetch') }}
                    </AppButton>
                    <AppButton :disabled="rulesPackAnyBusy" @click="importRulesPack()">
                      {{ rulesPack.imported ? t('settings.rows.rulesPackReimport') : t('settings.rows.rulesPackImport') }}
                    </AppButton>
                    <n-popconfirm v-if="rulesPack.imported" @positive-click="clearRulesPack">
                      <template #trigger>
                        <AppButton :disabled="rulesPackAnyBusy">{{ t('settings.rows.rulesPackRemove') }}</AppButton>
                      </template>
                      {{ t('settings.rows.rulesPackRemoveConfirm') }}
                    </n-popconfirm>
                  </div>
                </div>
                <div class="set-row" v-show="setHit('规则 规则包 社区 自动 检查 更新 开关 定时')">
                  <span class="set-ic"><Icon name="refresh" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.rulesPackAutoUpdate') }}</div>
                    <div class="set-hint">{{ t('settings.rows.rulesPackAutoUpdateHint') }}</div>
                  </div>
                  <div class="set-ctl">
                    <AppSwitch
                      :value="Boolean(settings?.rulesAutoUpdate)"
                      :title="settings?.rulesAutoUpdate ? t('settings.toggleOff') : t('settings.toggleOn')"
                      @update:value="setAutomation({ rulesAutoUpdate: !settings?.rulesAutoUpdate })"
                    />
                  </div>
                </div>
              </div>
              <div class="set-note">
                {{ t('settings.rows.rulesPackNote') }}
                <button class="link-btn" @click="openRulesPackFolder">{{ t('settings.rows.rulesPackSource') }}</button>
              </div>
            <div class="set-group" v-show="setHit('nexus 账号 配额 会员 密钥 每小时 每天')">{{ t('settings.group.nexus') }}</div>
              <div class="set-block" v-show="setHit('nexus 账号 配额 会员 密钥 每小时 每天')" data-goto="nexusAccount" :class="{ flash: flashSettingBlock === 'nexusAccount' }">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="key" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ t('settings.rows.nexusAccount') }}</div>
                      <div class="set-hint">
                        <template v-if="nexus.account">
                          {{ t('settings.rows.nexusConnected', { name: nexus.account.name, plan: nexus.account.isPremium ? t('settings.rows.nexusPremium') : t('settings.rows.nexusFree') }) }}
                        </template>
                        <template v-else-if="nexus.hasKey">{{ t('settings.rows.keySaved') }}</template>
                        <template v-else>{{ t('settings.rows.noKey') }}</template>
                      </div>
                    </div>
                    <div class="set-ctl">
                      <AppButton :disabled="!nexus.hasKey || quotaBusy" @click="loadQuota">
                        {{ quotaBusy ? t('settings.rows.quotaBusy') : t('settings.rows.quotaRefresh') }}
                      </AppButton>
                    </div>
                  </div>
                  <div class="key-line">
                    <n-input
                      v-model:value="keyInput"
                      size="small"
                      :placeholder="nexus.hasKey ? t('settings.rows.keyPlaceholderChange') : t('settings.rows.keyPlaceholder')"
                      style="flex: 1"
                      @keyup.enter="saveKey"
                    />
                    <AppButton variant="primary" size="sm" :disabled="keyBusy" @click="saveKey">
                      {{ keyBusy ? t('settings.rows.keyValidating') : t('settings.rows.keyTestSave') }}
                    </AppButton>
                    <AppButton size="sm" @click="openKeyPage">{{ t('settings.rows.keyApply') }}</AppButton>
                  </div>
                  <div class="set-hint key-tip">
                    {{ t('settings.rows.keyTip') }}
                  </div>
                  <template v-if="quota">
                    <div class="quota-row">
                      <div class="quota-head">
                        <span class="quota-label">{{ t('settings.rows.quotaHour') }}</span>
                        <span class="quota-num">{{ t('settings.rows.quotaLeft', { left: quota.hourlyRemaining, limit: quota.hourlyLimit }) }}</span>
                      </div>
                      <n-progress
                        type="line"
                        :percentage="usedPct(quota.hourlyRemaining, quota.hourlyLimit)"
                        :status="quotaStatus(quota.hourlyRemaining, quota.hourlyLimit)"
                        :height="6"
                        :show-indicator="false"
                        :border-radius="3"
                      />
                      <div class="quota-reset">{{ t('settings.rows.quotaReset', { time: quota.hourlyReset }) }}</div>
                    </div>
                    <div class="quota-row">
                      <div class="quota-head">
                        <span class="quota-label">{{ t('settings.rows.quotaDay') }}</span>
                        <span class="quota-num">{{ t('settings.rows.quotaLeft', { left: quota.dailyRemaining, limit: quota.dailyLimit }) }}</span>
                      </div>
                      <n-progress
                        type="line"
                        :percentage="usedPct(quota.dailyRemaining, quota.dailyLimit)"
                        :status="quotaStatus(quota.dailyRemaining, quota.dailyLimit)"
                        :height="6"
                        :show-indicator="false"
                        :border-radius="3"
                      />
                      <div class="quota-reset">{{ t('settings.rows.quotaReset', { time: quota.dailyReset }) }}</div>
                    </div>
                  </template>
                  <div v-if="quotaError" class="set-hint quota-err">{{ quotaError }}</div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('翻译 引擎 缓存 语言 有道 离线')">{{ t('settings.group.translate') }}</div>
              <div class="set-block" v-show="setHit('翻译 引擎 缓存 语言 有道 离线')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="globe" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.translate') }}</div>
                    <div class="set-hint">
                      <template v-if="translation.engine === 'offline'">
                        {{ t('settings.rows.translateOffline', { state: translation.configured ? t('settings.rows.translateOfflineReady') : t('settings.rows.translateOfflineMissing'), switchState: translation.enabled ? t('settings.rows.translateOn') : t('settings.rows.translatePaused'), count: cacheStats?.count ?? 0 }) }}
                      </template>
                      <template v-else-if="translation.configured">
                        {{ t('settings.rows.translateYoudao', { key: maskedKey, switchState: translation.enabled ? t('settings.rows.translateOn') : t('settings.rows.translatePaused'), count: cacheStats?.count ?? 0 }) }}
                      </template>
                      <template v-else>{{ t('settings.rows.translateEmpty') }}</template>
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton variant="primary" @click="openTranslate">{{ t('settings.rows.translateOpen') }}</AppButton>
                  </div>
                </div>
              </div>
            </template>
            <!-- ============ 快捷键 ============ -->
            <template v-else-if="setTab === 'keys'">
              <div class="set-group" v-show="setHit('快捷键 键盘 翻页 搜索 设置')">{{ t('settings.group.keysPaging') }}</div>
              <div class="set-block" v-show="setHit('快捷键 键盘 翻页 搜索 设置')">
                <div class="keys">
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>1</kbd><span class="key-desc">{{ t('settings.rows.keyInstalled') }}</span></div>
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>2</kbd><span class="key-desc">{{ t('settings.rows.keyOrder') }}</span></div>
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>3</kbd><span class="key-desc">{{ t('settings.rows.keyBrowse') }}</span></div>
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>5</kbd><span class="key-desc">{{ t('settings.rows.keyMore') }}</span></div>
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>F</kbd><span class="key-desc">{{ t('settings.rows.keySearch') }}</span></div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('快捷键 键盘 多选 删除 空格 上下 全选')">{{ t('settings.group.listOps') }}</div>
              <div class="set-block" v-show="setHit('快捷键 键盘 多选 删除 空格 上下 全选')">
                <div class="keys">
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>A</kbd><span class="key-desc">{{ t('settings.rows.keySelectAll') }}</span></div>
                  <div class="key-row"><kbd>Ctrl</kbd><span>+</span><kbd>D</kbd><span class="key-desc">{{ t('settings.rows.keyDeselect') }}</span></div>
                  <div class="key-row"><kbd>↑</kbd><kbd>↓</kbd><span class="key-desc">{{ t('settings.rows.keyMove') }}</span></div>
                  <div class="key-row"><kbd>Home</kbd><kbd>End</kbd><span class="key-desc">{{ t('settings.rows.keyHomeEnd') }}</span></div>
                  <div class="key-row"><kbd>{{ t('settings.rows.keySpace') }}</kbd><span class="key-desc">{{ t('settings.rows.keyToggle') }}</span></div>
                  <div class="key-row"><kbd>Delete</kbd><span class="key-desc">{{ t('settings.rows.keyDelete') }}</span></div>
                  <div class="key-row"><kbd>F5</kbd><span class="key-desc">{{ t('settings.rows.keyRescan') }}</span></div>
                  <div class="key-row"><kbd>Esc</kbd><span class="key-desc">{{ t('settings.rows.keyEsc') }}</span></div>
                </div>
              </div>
              <div class="set-note">{{ t('settings.rows.keysNote') }}</div>
            </template>
            <!-- ============ 存储 ============ -->
            <template v-else-if="setTab === 'storage'">
              <div class="set-group" v-show="setHit('磁盘 空间 占用 容量 剩余')">{{ t('settings.group.disk') }}</div>
              <div class="set-block" v-show="setHit('磁盘 空间 占用 容量 剩余')">
                <div class="set-row col">
                  <div class="set-line">
                    <span class="set-ic"><Icon name="save" :size="16" /></span>
                    <div class="set-main">
                      <div class="set-name">{{ diskInfo ? t('settings.rows.diskDrive', { drive: diskInfo.drive }) : t('settings.rows.disk') }}</div>
                      <div class="set-hint">
                        <template v-if="diskSegments">
                          {{ t('settings.rows.diskSummary', { total: fmtBytes(diskSegments.total), free: fmtBytes(diskSegments.free) }) }}
                        </template>
                        <template v-else-if="diskInfo">{{ t('settings.rows.diskUnreadable') }}</template>
                        <template v-else>{{ t('settings.rows.diskNoDir') }}</template>
                      </div>
                    </div>
                    <div class="set-ctl">
                      <AppButton @click="loadDiskInfo">{{ t('settings.rows.diskReload') }}</AppButton>
                    </div>
                  </div>
                  <div v-if="diskSegments" class="disk-card">
                    <div class="disk-bar">
                      <span
                        class="seg mods"
                        :style="{ width: diskPct(diskSegments.mods, diskSegments.total) }"
                        :title="`${t('settings.rows.diskMods')} ${fmtBytes(diskSegments.mods)}`"
                      ></span>
                      <span
                        class="seg trash"
                        :style="{ width: diskPct(diskSegments.trash, diskSegments.total) }"
                        :title="`${t('settings.rows.diskTrash')} ${fmtBytes(diskSegments.trash)}`"
                      ></span>
                      <span
                        class="seg other"
                        :style="{ width: diskPct(diskSegments.other, diskSegments.total) }"
                        :title="`${t('settings.rows.diskOther')} ${fmtBytes(diskSegments.other)}`"
                      ></span>
                      <span
                        class="seg free"
                        :style="{ width: diskPct(diskSegments.free, diskSegments.total) }"
                        :title="`${t('settings.rows.diskFree')} ${fmtBytes(diskSegments.free)}`"
                      ></span>
                    </div>
                    <div class="disk-legend">
                      <span><i class="sw mods"></i>{{ t('settings.rows.diskMods') }} {{ fmtBytes(diskSegments.mods) }}</span>
                      <span><i class="sw trash"></i>{{ t('settings.rows.diskTrash') }} {{ fmtBytes(diskSegments.trash) }}</span>
                      <span><i class="sw other"></i>{{ t('settings.rows.diskOther') }} {{ fmtBytes(diskSegments.other) }}</span>
                      <span><i class="sw free"></i>{{ t('settings.rows.diskFree') }} {{ fmtBytes(diskSegments.free) }}</span>
                    </div>
                  </div>
                </div>
              </div>
              <div class="set-group" v-show="setHit('缓存 清理 清除 cache 日志 缓存清理')">{{ t('settings.group.cache') }}</div>
              <div class="set-block" v-show="setHit('缓存 清理 清除 cache 日志 缓存清理')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="refresh" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.cacheTitle') }}</div>
                    <div class="set-hint">{{ t('settings.rows.cacheHint') }}</div>
                  </div>
                  <div class="set-ctl">
                    <AppButton :disabled="cacheCleanBusy || cacheCleanLoading" @click="refreshCacheCleanStats">
                      {{ t('settings.rows.cacheReload') }}
                    </AppButton>
                  </div>
                </div>
                <div class="cache-safety" role="note">
                  <Icon name="alert" :size="14" />
                  <div class="cache-safety-main">
                    <div class="cache-safety-title">{{ t('settings.rows.cacheSafetyTitle') }}</div>
                    <div class="cache-safety-text">{{ t('settings.rows.cacheSafety') }}</div>
                  </div>
                </div>
                <div v-if="!cacheCleanStats && cacheCleanLoading" class="cache-loading">{{ t('settings.rows.cacheCounting') }}</div>
                <div v-else-if="!cacheCleanStats" class="cache-loading cache-loading-err">{{ t('settings.rows.cacheLoadFail') }}</div>
                <template v-else>
                  <div class="cache-toolbar">
                    <div
                      class="cache-check-all"
                      @click="!cacheCleanBusy && cacheAvailableItems.length > 0 && toggleAllCacheItems(!cacheAllPicked)"
                    >
                      <n-checkbox
                        size="small"
                        :checked="cacheAllPicked"
                        :indeterminate="cacheSomePicked"
                        :disabled="cacheCleanBusy || cacheAvailableItems.length === 0"
                        @click.stop
                        @update:checked="toggleAllCacheItems"
                      />
                      <span>{{ t('settings.rows.cacheSelectAll') }}</span>
                    </div>
                    <span class="cache-toolbar-total">{{ t('settings.rows.cacheTotal', { size: fmtBytes(cacheCleanStats.totalBytes) }) }}</span>
                  </div>
                  <div class="cache-list">
                    <div
                      v-for="item in cacheCleanItems"
                      :key="item.id"
                      class="cache-row"
                      :class="{ dimmed: item.files <= 0 }"
                      @click="item.files > 0 && !cacheCleanBusy && toggleCacheItem(item.id, !cachePicked.includes(item.id))"
                    >
                      <n-checkbox
                        size="small"
                        :checked="cachePicked.includes(item.id)"
                        :disabled="cacheCleanBusy || item.files <= 0"
                        @click.stop
                        @update:checked="(checked: boolean) => toggleCacheItem(item.id, checked)"
                      />
                      <span class="cache-row-main">
                        <span class="cache-row-head">
                          <span class="cache-row-name">{{ item.name }}</span>
                          <span class="cache-row-size">
                            {{ item.files > 0 ? `${t('settings.rows.cacheFiles', { n: item.files })} · ${fmtBytes(item.bytes)}` : t('settings.rows.cacheEmpty') }}
                          </span>
                        </span>
                        <span class="cache-row-desc">{{ item.desc }}</span>
                      </span>
                    </div>
                  </div>
                  <div class="cache-foot">
                    <span class="cache-foot-sum">
                      {{ cachePickedCount > 0
                        ? t('settings.rows.cachePicked', { n: cachePickedCount, size: fmtBytes(cachePickedBytes) })
                        : t('settings.rows.cacheNone') }}
                    </span>
                    <AppButton
                      v-if="!cacheCleanConfirm"
                      variant="danger"
                      :disabled="cacheCleanBusy || cachePickedCount === 0"
                      @click="cacheCleanConfirm = true"
                    >{{ t('settings.rows.cacheCleanSelected', { n: cachePickedCount }) }}</AppButton>
                  </div>
                  <div v-if="cacheCleanConfirm" class="cache-confirm" role="alert">
                    <div class="cache-confirm-main">
                      <div class="cache-confirm-title">{{ t('settings.rows.cacheConfirmTitle') }}</div>
                      <div class="cache-confirm-text">
                        {{ t('settings.rows.cacheConfirmText', {
                          n: cachePickedCount,
                          size: fmtBytes(cachePickedBytes),
                          names: cachePickedNames,
                        }) }}
                      </div>
                    </div>
                    <AppButton :disabled="cacheCleanBusy" @click="cacheCleanConfirm = false">
                      {{ t('common.cancel') }}
                    </AppButton>
                    <AppButton variant="danger" :disabled="cacheCleanBusy" @click="cleanPickedCaches">
                      {{ cacheCleanBusy ? t('settings.rows.cacheCleaning') : t('settings.rows.cacheConfirm') }}
                    </AppButton>
                  </div>
                </template>
              </div>
              <div class="set-group" v-show="setHit('回收站 旧版本 清理 删除 恢复')">{{ t('settings.group.trash') }}</div>
              <div class="set-block" v-show="setHit('回收站 旧版本 清理 删除 恢复')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="trash" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.trash') }}</div>
                    <div class="set-hint">{{ t('settings.rows.trashHint') }}</div>
                  </div>
                  <div class="set-ctl">
                    <AppButton @click="openTrash">{{ t('settings.rows.trashOpen') }}</AppButton>
                  </div>
                </div>
                <div class="trash-sum">
                  <span v-if="trashItems.length > 0">{{ t('settings.rows.trashSum', { n: trashItems.length, size: fmtBytes(trashBytes) }) }}</span>
                  <span v-else-if="trashBusy">{{ t('settings.rows.trashCounting') }}</span>
                  <span v-else>{{ t('settings.rows.trashEmpty') }}</span>
                  <AppButton v-if="trashItems.length > 0" variant="danger" :disabled="trashBusy" @click="trashConfirm = 'all'">
                    {{ t('settings.rows.trashClear') }}
                  </AppButton>
                </div>
                <div v-if="trashConfirm === 'all'" class="trash-confirm">
                  <span>{{ t('settings.rows.trashWarn') }}</span>
                  <AppButton @click="trashConfirm = null">{{ t('common.cancel') }}</AppButton>
                  <AppButton variant="danger" @click="doClearTrash()">{{ t('settings.rows.trashClearConfirm') }}</AppButton>
                </div>
                <div v-if="trashItems.length > 0" class="trash-list">
                  <div v-for="item in trashItems" :key="item.name" class="trash-row">
                    <div class="trash-name" :title="item.path">{{ item.name }}</div>
                    <div class="dim">{{ trashTime(item.at) }}</div>
                    <div class="dim mono">{{ fmtBytes(item.bytes) }}</div>
                    <div class="trash-actions">
                      <template v-if="trashConfirm === item.name">
                        <AppButton @click="trashConfirm = null">{{ t('common.cancel') }}</AppButton>
                        <AppButton variant="danger" @click="doClearTrash(item.name)">{{ t('common.confirm') }}</AppButton>
                      </template>
                      <AppButton variant="danger" v-else :disabled="trashBusy" @click="trashConfirm = item.name">{{ t('settings.rows.trashDelete') }}</AppButton>
                    </div>
                  </div>
                </div>
              </div>
            </template>
            <!-- ============ 关于 ============ -->
            <template v-else>
              <div class="set-group">{{ t('settings.group.version') }}</div>
              <div class="set-block">
                <div class="set-row">
                  <span class="set-ic"><Icon name="bookmark" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">Darktide Forge {{ appInfo?.appVersion ?? appVersion }}</div>
                    <div class="set-hint">
                      {{ appInfo?.packaged ? t('settings.rows.packaged') : t('settings.rows.dev') }}
                      <template v-if="appInfo"> · {{ appInfo.platform }}/{{ appInfo.arch }}</template>
                    </div>
                  </div>
                </div>
                <div class="set-row">
                  <span class="set-ic"><Icon name="flask" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.env') }}</div>
                    <div class="set-hint mono">
                      Electron {{ appInfo?.electron ?? '—' }} · Chromium {{ appInfo?.chrome ?? '—' }} · Node {{ appInfo?.node ?? '—' }}
                    </div>
                  </div>
                </div>
              </div>
              <div class="set-group">{{ t('settings.group.update') }}</div>
              <div class="set-block">
                <div class="set-row">
                  <span class="set-ic"><Icon name="arrow-up" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.update') }}</div>
                    <div class="set-hint">
                      {{ t('settings.rows.updateHint', { version: appVersion, state: updateHint }) }}
                    </div>
                  </div>
                  <div class="set-ctl">
                    <AppButton :variant="updateDot ? 'primary' : 'default'" @click="onUpdateClick">
                      {{ t(updateBtnLabel) }}
                    </AppButton>
                  </div>
                </div>
                <!-- 有新版本就先摊开这一版改了什么：光一句「有新版本」没人敢点下载 -->
                <div v-if="pendingNotes" class="set-row clog-preview">
                  <span class="set-ic"><Icon name="scroll" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('changelog.newTitle', { v: pendingNotes.version }) }}</div>
                    <ul v-if="pendingNotesBrief.length > 0" class="clog-list brief">
                      <li v-for="(item, i) in pendingNotesBrief" :key="i">
                        <span class="clog-kind" :class="item.kind">{{ kindLabel(item.kind) }}</span>
                        <span class="clog-text">{{ itemText(item) }}</span>
                      </li>
                    </ul>
                    <div v-else class="set-hint">{{ t('changelog.empty') }}</div>
                    <div class="clog-src">
                      {{ pendingNotes.fromRelease ? t('changelog.fromRelease') : t('changelog.fromLocal') }}
                      <button class="link-btn" @click="openChangelog(pendingNotes.version)">{{ t('changelog.viewAll') }}</button>
                    </div>
                  </div>
                </div>
                <div class="set-row">
                  <span class="set-ic"><Icon name="scroll" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.changelog') }}</div>
                    <div class="set-hint">{{ t('settings.rows.changelogHint', { v: appVersion }) }}</div>
                  </div>
                  <div class="set-ctl">
                    <AppButton @click="openChangelog()">{{ t('settings.rows.changelogView') }}</AppButton>
                  </div>
                </div>
              </div>
              <div class="set-group">{{ t('settings.group.data') }}</div>
              <div class="set-block">
                <div class="set-row">
                  <span class="set-ic"><Icon name="folder" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.dataDir') }}</div>
                    <div class="set-hint mono">{{ appInfo?.userData ?? t('settings.rows.reading') }}</div>
                  </div>
                </div>
                <div class="set-row">
                  <span class="set-ic"><Icon name="scroll" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.logs') }}</div>
                    <div class="set-hint mono">{{ appInfo?.logs ?? t('settings.rows.reading') }}</div>
                  </div>
                </div>
              </div>
              <div class="set-note">
                {{ t('settings.rows.dataNote') }}
              </div>
              <!-- 许可与声明：和 README / N 网描述保持一致，别只写在仓库里 -->
              <div class="set-group" v-show="setHit('许可 声明 商标 第三方 非官方 版权')">{{ t('settings.group.legal') }}</div>
              <div class="set-block" v-show="setHit('许可 声明 商标 第三方 非官方 版权')">
                <div class="set-row">
                  <span class="set-ic"><Icon name="scale" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.unofficial') }}</div>
                    <div class="set-hint">{{ t('settings.rows.unofficialHint') }}</div>
                  </div>
                </div>
                <div class="set-row">
                  <span class="set-ic"><Icon name="file" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.license') }}</div>
                    <div class="set-hint">{{ t('settings.rows.licenseHint') }}</div>
                  </div>
                </div>
                <div class="set-row">
                  <span class="set-ic"><Icon name="puzzle" :size="16" /></span>
                  <div class="set-main">
                    <div class="set-name">{{ t('settings.rows.thirdParty') }}</div>
                    <div class="set-hint">{{ t('settings.rows.thirdPartyHint') }}</div>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </template>
        <template v-else>
          <div class="page-head">
            <div class="page-title">{{ pageTitle }}</div>
            <div class="page-desc" :title="settings?.gamePath || ''">{{ settings?.gamePath }}</div>
            <div class="spacer"></div>
            <AppButton size="md" @click="chooseGameDir" data-tour="gamedir">
              <Icon name="folder" :size="14" /> {{ t('installed.changeDir') }}
            </AppButton>
            <AppButton size="md" :disabled="loading" @click="refresh">
              <Icon name="refresh" :size="14" />
              {{ loading ? t('installed.scanning') : t('installed.rescan') }}
            </AppButton>
            <!-- 模组总开关 + 启动游戏：mod 要先给 bundle 打补丁才会加载，这个开关就是那道总闸 -->
            <div class="launch-group">
              <label
                class="mod-switch"
                :class="{ on: modsOn }"
                :title="modsOn
                  ? t('installed.modsOnTip')
                  : t('installed.modsOffTip')"
              >
                <span class="mod-switch-text">{{ modsOn ? t('installed.modsOn') : t('installed.modsOff') }}</span>
                <AppSwitch
                  :value="modsOn"
                  :loading="modSwitchBusy"
                  :disabled="!settings?.gamePath || modSwitchBusy"
                  :show-label="false"
                  @update:value="setModsEnabled"
                />
              </label>
              <AppButton size="md"
                variant="primary"
                :disabled="!settings?.gamePath || launchBusy || skipLauncherBusy"
                :title="launchTip"
                @click="launchGame"
              >
                <Icon name="play" :size="14" />
                {{ launchBusy ? t('installed.launching') : t('installed.launch') }}
              </AppButton>
              <!-- 跳过启动器：只影响这个按钮的启动方式，不改游戏文件，所以放在按钮旁边随手可切 -->
              <label
                class="skip-launcher"
                :class="{ on: Boolean(settings?.skipLauncher) }"
                :title="t('installed.skipLauncherTip')"
                @click.prevent="setSkipLauncher(!settings?.skipLauncher)"
              >
                <n-checkbox
                  size="small"
                  :checked="Boolean(settings?.skipLauncher)"
                  :disabled="!settings?.gamePath || skipLauncherBusy"
                  @update:checked="setSkipLauncher"
                />
                <span class="skip-launcher-text">{{ t('installed.skipLauncher') }}</span>
              </label>
            </div>
          </div>
          <!-- 已安装 -->
          <template v-if="view === 'installed'">
            <!-- 必备框架缺失：所有模组都靠 DML / DMF 启动，缺了先解决这个再谈别的 -->
            <div v-if="missingFrameworks.length > 0" class="notice warn frame-gap">
              <div class="grow">
                <div class="frame-gap-title">{{ t('installed.frameTitle') }}</div>
                <div v-for="gap in missingFrameworks" :key="gap.key" class="frame-gap-line">
                  · <b>{{ gap.name }}</b> —— {{ t(gap.why) }}。{{ t('installed.frameWhere', { where: t(gap.where) }) }}
                </div>
                <div class="dim frame-gap-line">
                  {{ t('installed.frameAfter') }}
                </div>
              </div>
              <div class="frame-gap-act">
                <AppButton
                  v-for="gap in missingFrameworks"
                  :key="'b' + gap.key"
                  variant="primary"
                  @click="openModPage(gap.modId)"
                >
                  {{ t('installed.frameDownload', { key: gap.key.toUpperCase() }) }}
                </AppButton>
                <AppButton :disabled="loading" @click="refresh">{{ t('installed.rescan') }}</AppButton>
              </div>
            </div>
            <div class="toolbar">
              <span class="count">{{ t('installed.summary', { total: ownedMods.length, enabled: enabledCount, problem: errorCount }) }}<template v-if="filtered.length !== ownedMods.length"> · {{ filtered.length }}</template></span>
              <div class="spacer"></div>
              <!-- 搜索框只作用于这一页，就放在这一页的工具栏里（以前挂在标题栏，切到别的页还能输入，纯摆设） -->
              <n-input
                ref="searchInput"
                v-model:value="query"
                size="small"
                :placeholder="t('installed.searchPlaceholder')"
                clearable
                class="search-inline"
              />
              <div class="view-toggle">
                <AppTooltip :tip="t('installed.tipViewList')" placement="bottom">
                  <AppButton
                    :variant="viewMode === 'list' ? 'primary' : 'default'"
                    :aria-label="t('installed.tipViewList')"
                    :aria-pressed="viewMode === 'list'"
                    @click="setViewMode('list')"
                  >
                    <Icon name="list" :size="14" />
                  </AppButton>
                </AppTooltip>
                <AppTooltip :tip="t('installed.tipViewCard')" placement="bottom">
                  <AppButton
                    :variant="viewMode === 'card' ? 'primary' : 'default'"
                    :aria-label="t('installed.tipViewCard')"
                    :aria-pressed="viewMode === 'card'"
                    @click="setViewMode('card')"
                  >
                    <Icon name="cards" :size="14" />
                  </AppButton>
                </AppTooltip>
              </div>
              <AppBadge tone="err" v-if="probe && !probe.hasBundlePatch">{{ t('installed.notPatched') }}</AppBadge>
              <AppBadge tone="ok" v-else-if="probe?.ok">{{ t('installed.envOk') }}</AppBadge>
              <AppBadge tone="warn" v-if="pendingUpdateCount > 0">{{ t('installed.updatableN', { n: pendingUpdateCount }) }}</AppBadge>
              <AppButton
                :loading="autoLinkBusy"
                :title="t('installed.autoLinkTip')"
                @click="autoFillLinks"
              >
                <Icon name="link" :size="14" /> {{ autoLinkBusy ? t('installed.autoLinking') : t('installed.autoLink') }}
              </AppButton>
              <!-- 待挑清单的回头路：弹窗关掉（或重启）之后从这里再打开 -->
              <AppButton v-if="ambiguousList.length > 0" :title="t('installed.pendingPicksTip')" @click="ambiguousOpen = true">
                <Icon name="link" :size="14" /> {{ t('installed.pendingPicksBtn', { n: ambiguousList.length }) }}
              </AppButton>
              <!-- 导出：整合包 / 表格。有勾选就先按勾选来，没勾选是全部。
                   入口暂时藏着（EXPORT_ENABLED），等导出流程和引导做完再放开 -->
              <n-dropdown
                v-if="EXPORT_ENABLED"
                trigger="click"
                size="small"
                :options="EXPORT_MENU"
                @select="(key: string) => openExportDialog(key === 'table' ? 'table' : 'pack')"
              >
                <AppButton :disabled="exportBusy" :title="t('installed.exportTip')">
                  <Icon name="package" :size="14" /> {{ t('installed.export') }}
                  <Icon name="chevron-down" :size="12" />
                </AppButton>
              </n-dropdown>
              <AppButton
                data-tour="check"
                :disabled="updateBusy && !updateSilent"
                :title="updateNote ?? t('installed.checkTip')"
                @click="checkUpdates(false)"
              >
                <Icon name="refresh" :size="14" />
                {{ updateBusy ? (updateProgress ? t('installed.checkingN', { done: updateProgress.done, total: updateProgress.total }) : t('installed.checking')) : t('installed.checkUpdates') }}
              </AppButton>
              <AppButton size="md" variant="primary" :title="t('installed.installTip')" data-tour="install" @click="startInstall">
                <Icon name="download" :size="14" /> {{ t('installed.install') }}
              </AppButton>
            </div>
            <!-- 勾选后浮出来的批量操作条：只对当前筛选可见的模组生效 -->
            <div v-if="pickedValid.length > 0" class="bulk-bar">
              <span class="bulk-count">{{ t('installed.bulk.selected', { n: pickedValid.length }) }}</span>
              <span class="bulk-hint" :title="t('installed.pickHintTip')">{{ t('installed.bulk.hint') }}</span>
              <AppButton :disabled="bulkBusy" @click="togglePickAll">
                {{ allPicked ? t('installed.bulk.selectNone') : t('installed.bulk.selectAll') }}
              </AppButton>
              <span class="bulk-sep"></span>
              <AppButton
                :disabled="bulkBusy || (updateBusy && !updateSilent)"
                :title="t('installed.bulk.checkPickedTip', { n: pickedValid.length })"
                @click="checkPickedUpdates"
              >
                {{ t('installed.bulk.checkPicked') }}
              </AppButton>
              <span class="bulk-sep"></span>
              <AppButton :disabled="bulkBusy" :title="t('installed.bulkEnableTip')" @click="bulkToggle(true)">{{ t('installed.bulk.enable') }}</AppButton>
              <AppButton :disabled="bulkBusy" :title="t('installed.bulkDisableTip')" @click="bulkToggle(false)">{{ t('installed.bulk.disable') }}</AppButton>
              <AppButton variant="danger" :disabled="bulkBusy" :title="t('installed.bulkUninstallTip')" @click="bulkUninstall">
                <Icon name="trash" :size="13" /> {{ bulkBusy ? t('installed.bulk.busy') : t('installed.bulk.uninstall') }}
              </AppButton>
              <span class="bulk-sep"></span>
              <n-select
                :value="bulkTagPick"
                size="tiny"
                :placeholder="t('installed.bulk.tagAdd')"
                class="bulk-tag-select"
                :options="tagGroupOptions"
                :disabled="bulkBusy || tagBusy"
                :consistent-menu-width="false"
                @update:value="applyTagToPicked"
              />
              <n-select
                :value="bulkTagRemove"
                size="tiny"
                :placeholder="t('installed.bulk.tagRemove')"
                class="bulk-tag-select"
                :options="pickedTagOptions"
                :disabled="bulkBusy || tagBusy || pickedTagOptions.length === 0"
                :consistent-menu-width="false"
                @update:value="removeTagFromPicked"
              />
              <AppButton
                :disabled="bulkBusy || tagBusy || pickedTagOptions.length === 0"
                :title="t('installed.clearTagsTip')"
                @click="clearTagsFromPicked"
              >
                {{ t('installed.bulk.clearTags') }}
              </AppButton>
              <AppButton variant="ghost" :title="t('installed.tagPanelTip')" @click="openTagPanel">{{ t('installed.bulk.tags') }}</AppButton>
              <div class="spacer"></div>
              <AppButton variant="ghost" :disabled="bulkBusy" @click="clearPick">{{ t('installed.bulk.cancelPick') }}</AppButton>
            </div>
            <div class="filter-bar">
              <button
                v-for="f in MOD_FILTERS"
                :key="f.key"
                class="chip"
                :class="{ on: modFilter === f.key }"
                :title="
                  f.key === 'problem'
                    ? t('installed.filterProblemTip', { n: filterCounts.problem })
                    : f.key === 'markedLink'
                      ? t('installed.filterManualLinkTip', { n: filterCounts.markedLink })
                      : t('installed.filterTip', { label: t(f.label), n: filterCounts[f.key] })
                "
                @click="modFilter = f.key"
              >
                {{ t(f.label) }}<span class="chip-count">{{ filterCounts[f.key] }}</span>
              </button>
              <div class="spacer"></div>
              <n-select
                :value="tagFilter"
                size="small"
                style="width: 132px"
                :options="tagOptions"
                :title="t('installed.filterByTag')"
                @update:value="(v: string) => (tagFilter = v)"
              />
              <AppButton size="sm" :title="t('installed.tagManage')" @click="openTagPanel">{{ t('installed.bulk.tags') }}</AppButton>
              <n-select
                v-model:value="modAuthor"
                size="small"
                style="width: 126px"
                :options="authorSelectOptions"
                :disabled="authorOptions.length <= 1"
                :title="authorOptions.length <= 1 ? t('installed.noAuthors') : t('installed.filterByAuthor')"
              />
              <n-select
                v-model:value="sortSelect"
                size="small"
                style="width: 116px"
                :options="sortSelectOptions"
                :title="t('installed.sortTip')"
              />
              <AppButton
                class="sort-dir-btn"
                :disabled="!sortKey"
                :title="sortKey ? (sortDir === 'asc' ? t('installed.sortAscTip') : t('installed.sortDescTip')) : t('installed.sortPickTip')"
                @click="flipSortDir"
              >
                <Icon :name="sortDir === 'asc' ? 'arrow-up' : 'arrow-down'" :size="14" />
              </AppButton>
              <AppButton v-if="hasActiveFilter" :title="t('installed.clearFiltersTip')" @click="resetFilters">{{ t('installed.clearFilters') }}</AppButton>
            </div>
            <div class="list-wrap">
              <div v-if="viewMode === 'list'" class="table">
                <div class="thead">
                  <div>
                    <n-checkbox
                      size="small"
                      :checked="allPicked"
                      :indeterminate="somePicked"
                      :disabled="pickable.length === 0"
                      :title="t('installed.tipPickAll')"
                      @update:checked="togglePickAll"
                    />
                  </div>
                  <div>{{ t('installed.colStatus') }}</div>
                  <div
                    class="th-sort"
                    :class="{ on: sortKey === 'name' }"
                    :title="t('installed.tipSortName')"
                    @click="toggleSort('name')"
                  >
                    {{ t('installed.colMod') }}<span class="sort-mark"><Icon :name="sortMark('name')" :size="11" /></span>
                  </div>
                  <div class="col-flags" :title="t('installed.colFlagsTip')">{{ t('installed.colFlags') }}</div>
                  <div
                    class="th-sort col-version"
                    :class="{ on: sortKey === 'version' }"
                    :title="t('installed.tipColCurrent')"
                    @click="toggleSort('version')"
                  >
                    {{ t('installed.colCurrent') }}<span class="sort-mark"><Icon :name="sortMark('version')" :size="11" /></span>
                  </div>
                  <div class="col-latest" :title="t('installed.tipColLatest')">{{ t('installed.colLatest') }}</div>
                  <div
                    class="th-sort col-author"
                    :class="{ on: sortKey === 'author' }"
                    :title="t('installed.tipSortAuthor')"
                    @click="toggleSort('author')"
                  >
                    {{ t('installed.colAuthor') }}<span class="sort-mark"><Icon :name="sortMark('author')" :size="11" /></span>
                  </div>
                  <div
                    class="th-sort"
                    :class="{ on: sortKey === 'order' }"
                    :title="t('installed.tipSortOrder')"
                    @click="toggleSort('order')"
                  >
                    {{ t('installed.colOrder') }}<span class="sort-mark"><Icon :name="sortMark('order')" :size="11" /></span>
                  </div>
                  <div
                    class="th-sort col-size"
                    :class="{ on: sortKey === 'size' }"
                    :title="t('installed.tipSortSize')"
                    @click="toggleSort('size')"
                  >
                    {{ t('installed.colSize') }}<span class="sort-mark"><Icon :name="sortMark('size')" :size="11" /></span>
                  </div>
                  <div>{{ t('installed.colActions') }}</div>
                </div>
                <div
                  ref="tbodyEl"
                  class="tbody"
                  @scroll="pokeTableSb"
                  @mouseenter="pokeTableSb"
                >
                  <div
                    v-for="row in installedRows"
                    :key="row.key"
                    v-memo="[row, selected === row.key, pickedSet.has(row.key), rowBusy]"
                    class="trow"
                    :class="{ sel: selected === row.key, off: !row.mod.enabled, picked: pickedSet.has(row.key) }"
                    @click="onRowClick(row.mod, $event)"
                    @contextmenu.prevent="openCtxMenu($event, row.mod)"
                  >
                    <div @click.stop>
                      <n-checkbox
                        size="small"
                        :checked="pickedSet.has(row.key)"
                        :disabled="row.pickDisabled"
                        :title="row.pickTitle"
                        @update:checked="togglePick(row.key)"
                      />
                    </div>
                    <div>
                      <AppSwitch
                        :value="row.mod.enabled"
                        :loading="rowBusy"
                        :show-label="false"
                        :title="row.switchTitle"
                        @update:value="toggleMod(row.mod)"
                        @click.stop
                      />
                    </div>
                    <div class="modcell">
                      <div class="thumb">
                        <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" />
                        <template v-else><Icon name="puzzle" :size="18" /></template>
                      </div>
                      <div style="min-width: 0">
                        <div class="modname" :title="row.nameTip">
                          {{ row.name }}
                          <span v-if="row.localCustom" class="mini-tag local" :title="row.localMarkTip">{{ t('modals.localMark') }}</span>
                        </div>
                        <div class="folder">
                          <span class="folder-path" :title="`mods/${row.key}`">mods/{{ row.key }}</span>
                          <span v-for="tag in row.tags3" :key="tag" class="mini-tag">{{ tag }}</span>
                          <span v-if="row.tags.length > 3" class="mini-tag more" :title="row.tagsTitle">+{{ row.tags.length - 3 }}</span>
                        </div>
                      </div>
                    </div>
                    <!-- 状态标记：缺前置 / 顺序不对 / 已过时 / 有更新 / 未关联 / N网无结果，短文字 + 颜色分档，具体原因在 tooltip 里 -->
                    <div class="col-flags">
                      <span v-for="flag in row.flags" :key="flag.label" class="flag" :class="`tone-${flag.tone}`" :title="flag.title">{{
                        flag.label
                      }}</span>
                      <span v-if="row.flags.length === 0" class="dim">—</span>
                    </div>
                    <div class="mono col-version">
                      <span :title="row.versionTip">
                        {{ row.versionText
                        }}<span v-if="row.versionHand" class="hand-dot">{{ row.handShort }}</span>
                      </span>
                    </div>
                    <!-- 最新版本：只在真查到有新版时描成暖色，其余保持灰 -->
                    <div class="mono col-latest">
                      <AppBadge tone="warn" class="upd-chip" v-if="row.updateKind === 'update'" :title="row.updateTip">
                        {{ row.updateLatest || row.newVer }}
                      </AppBadge>
                      <span v-else-if="row.updateLatest" class="dim">{{ row.updateLatest }}</span>
                      <!-- 「未关联」是查更新时被跳过的：不标出来的话它和「还没查过」一样显示「—」，用户没法定位；
                          自动搜过但 N 网无结果的，再单独标「N网无结果」，不要和「还没搜过」混在一起 -->
                      <AppBadge tone="warn" class="noresult-chip" v-else-if="row.unlinked && row.noResult" :title="row.unlinkedTip">{{ row.unlinkedTag }}</AppBadge>
                      <AppBadge class="unlink-chip" v-else-if="row.unlinked" :title="row.unlinkedTip">{{ row.unlinkedTag }}</AppBadge>
                      <span v-else class="dim">—</span>
                    </div>
                    <div class="dim col-author" :title="row.authorTitle">{{ row.authorText }}</div>
                    <div class="mono">{{ row.orderText }}</div>
                    <div class="dim col-size">{{ row.sizeText }}</div>
                    <!-- 操作：只留「更新 / 编辑 / ⋯」三个，卸载、挪位置这些收进 ⋯ 或右键 -->
                    <div class="row-actions" @click.stop>
                      <AppButton
                        v-if="row.updateKind === 'update'"
                        variant="primary"
                        :title="t('installed.openInNexusTip')"
                        @click="applyUpdate(row.mod)"
                      >
                        {{ t('installed.rowUpdate') }}
                      </AppButton>
                      <AppButton :title="t('installed.editTip')" @click="openEdit(row.mod)">{{ t('installed.detail.edit') }}</AppButton>
                      <button class="row-more" :title="t('installed.moreTip')" aria-label="更多操作" @click="openCtxMenuAt($event, row.mod)">
                        <Icon name="more" :size="14" />
                      </button>
                    </div>
                  </div>
                  <!-- 引导演示行：列表空着的时候顶上来，让第 4 步有东西可指；纯展示不可操作 -->
                  <template v-if="tourDemoRows">
                    <div v-for="row in TOUR_DEMO_ROWS" :key="`demo-${row.folder}`" class="trow tour-demo" aria-hidden="true">
                      <div><n-checkbox size="small" :checked="false" disabled /></div>
                      <div><AppSwitch :value="true" disabled /></div>
                      <div class="modcell">
                        <div class="thumb"><Icon name="puzzle" :size="18" /></div>
                        <div style="min-width: 0">
                          <div class="modname"><span class="tour-demo-tag">{{ t('tour.demoTag') }}</span>{{ row.name }}</div>
                          <div class="folder"><span class="folder-path">mods/{{ row.folder }}</span></div>
                        </div>
                      </div>
                      <div class="col-flags"><span class="dim">—</span></div>
                      <div class="mono col-version">{{ row.version }}</div>
                      <div class="mono col-latest">
                        <AppBadge tone="warn" class="upd-chip" v-if="row.latest">{{ row.latest }}</AppBadge>
                        <span v-else class="dim">—</span>
                      </div>
                      <div class="dim col-author">{{ row.author }}</div>
                      <div class="mono">{{ row.order }}</div>
                      <div class="dim col-size">{{ fmtBytes(row.bytes) }}</div>
                      <div class="row-actions">
                        <AppButton disabled>{{ t('installed.detail.edit') }}</AppButton>
                        <button class="row-more" disabled><Icon name="more" :size="14" /></button>
                      </div>
                    </div>
                  </template>
                  <div v-if="filtered.length === 0 && !tourDemoRows" class="empty" style="height: 200px">
                    <div class="hint">{{ mods.length === 0 ? t('installed.noMods') : t('installed.noMatch') }}</div>
                  </div>
                </div>
                <!-- 自绘浮动滚动条：不占宽度，所以行底色能一直铺到右边。位置/显隐由 syncTableSb 直接操作 DOM -->
                <div
                  ref="tbodySbEl"
                  class="tbody-sb"
                  @pointerdown="startSbDrag"
                  @pointermove="onSbDrag"
                  @pointerup="endSbDrag"
                  @pointercancel="endSbDrag"
                ></div>
              </div>
              <div v-else class="cards">
                <div
                  v-for="row in installedRows"
                  :key="row.key"
                  v-memo="[row, selected === row.key, pickedSet.has(row.key), rowBusy]"
                  class="mcard"
                  :class="{ sel: selected === row.key, off: !row.mod.enabled, picked: pickedSet.has(row.key) }"
                  role="button"
                  tabindex="0"
                  @click="onRowClick(row.mod, $event)"
                  @keydown.enter="selected = row.key"
                >
                  <div class="mcover">
                    <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" />
                    <span v-else class="mcover-ph"><Icon name="puzzle" :size="26" /></span>
                    <span class="mver mono" :class="{ 'mver-hand': row.versionHand }" :title="row.versionTip">{{
                      row.versionText
                    }}</span>
                    <AppBadge tone="warn" class="mupd" v-if="row.updateKind === 'update'" :title="row.updateTip">
                      {{ row.updateChipText }}
                    </AppBadge>
                    <n-checkbox
                      size="small"
                      class="mcard-pick"
                      :checked="pickedSet.has(row.key)"
                      :disabled="row.pickDisabled"
                      :title="row.pickTitle"
                      @click.stop
                      @update:checked="togglePick(row.key)"
                    />
                  </div>
                  <div class="mbody">
                    <div class="mname" :title="row.nameTip">
                      {{ row.name }}
                      <span v-if="row.localCustom" class="mini-tag local" :title="row.localMarkTip">{{ t('modals.localMark') }}</span>
                    </div>
                    <div class="mfolder">
                      <span class="folder-path" :title="`mods/${row.key}`">mods/{{ row.key }}</span>
                      <span v-for="tag in row.tags2" :key="tag" class="mini-tag">{{ tag }}</span>
                      <span v-if="row.tags.length > 2" class="mini-tag more" :title="row.tagsTitle">+{{ row.tags.length - 2 }}</span>
                    </div>
                    <div class="mfoot">
                      <span class="mauthor dim">{{ row.authorText }}</span>
                      <span v-if="row.unlinked" class="mini-tag" :class="{ 'noresult-tag': row.noResult }" :title="row.unlinkedTip">{{ row.unlinkedTag }}</span>
                      <AppSwitch
                        :value="row.mod.enabled"
                        :loading="rowBusy"
                        :title="row.switchTitle"
                        @update:value="toggleMod(row.mod)"
                        @click.stop
                      />
                    </div>
                  </div>
                </div>
                <div v-if="filtered.length === 0" class="empty" style="grid-column: 1 / -1; height: 200px">
                  <div class="hint">{{ mods.length === 0 ? t('installed.noMods') : t('installed.noMatch') }}</div>
                </div>
              </div>
              <div class="detail">
                <template v-if="selectedMod">
                  <!-- 上面这块自己滚，底部操作按钮固定不跟着走 -->
                  <div class="dscroll" ref="detailScroll">
                    <div class="cover">
                      <div
                        class="cover-hero"
                        :class="{ zoomable: Boolean(covers[selectedMod.folder]) }"
                        :title="covers[selectedMod.folder] ? t('installed.detail.previewTip') : undefined"
                        @click="openLightbox(covers[selectedMod.folder], undefined, $event.currentTarget)"
                      >
                        <img v-if="covers[selectedMod.folder]" :src="covers[selectedMod.folder]" alt="" />
                        <span v-else class="cover-hero-empty"><Icon name="puzzle" :size="40" /></span>
                      </div>
                      <div class="cover-text">
                        <h2 :title="displayNameTip(selectedMod)">
                          {{ displayNameOf(selectedMod) }}
                        </h2>
                        <div class="by">
                          {{ selectedMod.author ?? t('installed.detail.unknownAuthor') }}<span
                            v-if="isOverridden(selectedMod, 'author')"
                            class="hand-tag"
                            :title="t('installed.detail.handAuthorTip')"
                          >{{ t('installed.detail.handFilled') }}</span><span
                            v-else-if="netFilledOf(selectedMod).includes('author')"
                            class="net-tag"
                            :title="t('installed.detail.netAuthorTip', { id: netDetailOf(selectedMod)?.modId ?? '' })"
                          >{{ t('installed.detail.netTag') }}</span>
                          · {{ selectedMod.version ?? t('installed.detail.noVersion') }}<span
                            v-if="isOverridden(selectedMod, 'version')"
                            class="hand-tag"
                            :title="t('installed.detail.versionHandTip')"
                          >{{ t('installed.detail.handFilled') }}</span>
                        </div>
                      </div>
                    </div>
                  <div class="dsec">
                    <div class="dlabel">
                      {{ t('installed.detail.desc') }}
                      <span
                        v-if="netFilledOf(selectedMod).includes('description')"
                        class="net-tag"
                        :title="t('installed.detail.netDescTip', { id: netDetailOf(selectedMod)?.modId ?? '' })"
                      >{{ t('installed.detail.netTag') }}</span>
                      <span v-if="descStatus === 'loading'" class="trans-state">{{ t('installed.detail.translating') }}</span>
                      <AppButton
                        v-else-if="canTranslate(selectedMod) && (descStatus === 'ok' || descStatus === 'error')"
                        class="trans-btn"
                        :title="descStatus === 'error' ? descError : descShowOriginal ? t('installed.detail.toZhTip') : t('installed.detail.toOrigTip')"
                        @click="toggleDescLang(selectedMod)"
                      >
                        {{ descStatus === 'error' ? t('installed.detail.retryTranslate') : descShowOriginal ? t('installed.detail.seeZh') : t('installed.detail.seeOrig') }}
                      </AppButton>
                    </div>
                    <p v-if="descShowingZh" class="ddesc ddesc-zh" :title="descZh ?? ''">{{ descZh }}</p>
                    <p v-else-if="selectedMod.description" class="ddesc" :title="selectedMod.description">{{ selectedMod.description }}</p>
                    <div v-else class="hint">
                      {{ t('installed.detail.noDesc') }}
                      <template v-if="effectiveModId(selectedMod)">{{ t('installed.detail.descLinked', { id: effectiveModId(selectedMod) }) }}</template>
                      <template v-else-if="linkNoResultOf(selectedMod.folder)">{{ t('installed.detail.descNoResult') }}</template>
                      <template v-else>{{ t('installed.detail.descPaste') }}</template>
                    </div>
                    <div v-if="descStatus === 'error'" class="trans-state err">{{ descError }}</div>
                  </div>
                  <div class="dsec">
                    <div class="dlabel">
                      {{ t('installed.detail.tags') }}
                      <span v-if="tagsOf(selectedMod.folder).length === 0" class="dim tag-hint">{{ t('installed.detail.tagsEmpty') }}</span>
                      <AppButton class="trans-btn" @click="openEdit(selectedMod)">{{ t('installed.detail.edit') }}</AppButton>
                    </div>
                    <div class="tag-row">
                      <span v-for="tag in tagsOf(selectedMod.folder)" :key="tag" class="tag-pill">{{ tag }}</span>
                      <span v-if="tagsOf(selectedMod.folder).length === 0" class="dim">
                        {{ t('installed.detail.tagsEmptyHint') }}
                      </span>
                    </div>
                  </div>
                  <div class="dsec">
                    <div class="dlabel">{{ t('installed.detail.state') }}</div>
                    <div class="kv"><span>{{ t('installed.detail.loadState') }}</span><span>{{ selectedMod.enabled ? t('installed.detail.enabled') : t('installed.detail.disabled') }}</span></div>
                    <div class="kv"><span>{{ t('installed.detail.orderIdx') }}</span><span>{{ selectedMod.orderIndex ?? t('installed.detail.unregistered') }}</span></div>
                    <div class="kv"><span>{{ t('installed.detail.fileCount') }}</span><span>{{ selectedMod.fileCount }}</span></div>
                    <div class="kv"><span>{{ t('installed.detail.disk') }}</span><span>{{ fmtBytes(selectedMod.bytes) }}</span></div>
                    <div class="kv"><span>{{ t('installed.detail.localPath') }}</span><span>mods/{{ selectedMod.folder }}</span></div>
                    <div class="kv" v-if="updateOf(selectedMod.folder)">
                      <span>{{ t('installed.detail.netVersion') }}</span>
                      <span>
                        <AppBadge tone="warn" v-if="updateOf(selectedMod.folder)?.kind === 'update'">
                          {{ t('installed.detail.hasNew', { v: updateOf(selectedMod.folder)?.latest }) }}
                        </AppBadge>
                        <AppBadge tone="ok" v-else-if="updateOf(selectedMod.folder)?.kind === 'current'">{{ t('installed.detail.isLatest') }}</AppBadge>
                        <span v-else class="dim">{{ updateNoteOf(selectedMod.folder) }}</span>
                      </span>
                    </div>
                    <div class="kv" v-if="recordVersionOf(selectedMod.folder)">
                      <span>{{ t('installed.detail.record') }}</span>
                      <span class="mono">{{ recordVersionOf(selectedMod.folder) }}</span>
                    </div>
                    <div class="kv">
                      <span>{{ t('installed.detail.modInfo') }}</span>
                      <span class="info-source">
                        <span class="dim">
                          <template v-if="selectedMod.overridden?.length">{{ t('installed.detail.handN', { n: selectedMod.overridden.length }) }}</template>
                          <template v-else-if="netFilledOf(selectedMod).length">{{ t('installed.detail.netN', { n: netFilledOf(selectedMod).length }) }}</template>
                          <template v-else>{{ selectedMod.nameSource === 'folder' ? t('installed.detail.onlyFolder') : t('installed.detail.origAuthor') }}</template>
                        </span>
                        <AppButton
                          v-if="netDetailOf(selectedMod)"
                          class="trans-btn"
                          :title="t('installed.detail.applyNetTip')"
                          @click="applyNetToMod(selectedMod)"
                        >{{ t('installed.detail.applyNet') }}</AppButton>
                      </span>
                    </div>
                    <div class="kv">
                      <span>{{ t('installed.detail.netLink') }}</span>
                      <span class="link-line">
                        <template v-if="effectiveModId(selectedMod)">
                          <span class="mono">#{{ effectiveModId(selectedMod) }}</span>
                          <span
                            class="dim"
                            :title="modLinks[selectedMod.folder]?.auto ? t('installed.detail.autoLinkTip') : ''"
                          >{{ modLinks[selectedMod.folder] ? (modLinks[selectedMod.folder].auto ? t('installed.detail.auto') : t('installed.detail.manual')) : 'info.json' }}</span>
                        </template>
                        <template v-else-if="linkNoResultOf(selectedMod.folder)">
                          <AppBadge tone="warn" class="noresult-chip" :title="linkNoResultTip(selectedMod.folder)">{{ t('installed.noResultTag') }}</AppBadge>
                          <span class="dim">{{ t('installed.detail.noResultShort') }}</span>
                        </template>
                        <span v-else class="dim">{{ t('installed.detail.notLinked') }}</span>
                      </span>
                    </div>
                  </div>
                  <div class="dsec">
                    <div class="dlabel">{{ t('installed.detail.check') }}</div>
                    <div class="kv">
                      <span>{{ t('installed.detail.modFile') }}</span>
                      <span>
                        <AppBadge :tone="selectedMod.hasModFile ? 'ok' : 'err'">
                          {{ selectedMod.hasModFile ? t('installed.detail.exists') : t('installed.detail.missing') }}
                        </AppBadge>
                      </span>
                    </div>
                    <div class="kv">
                      <span>{{ t('installed.detail.orderReg') }}</span>
                      <span>
                        <AppBadge :tone="selectedMod.orderIndex ? 'ok' : 'warn'">
                          {{ selectedMod.orderIndex ? t('installed.detail.registered') : t('installed.detail.unregistered') }}
                        </AppBadge>
                      </span>
                    </div>
                    <!-- 「有问题」的红字到底指什么：把该模组自己的错误条数列出来，一键跳到能修的那页 -->
                    <div class="kv">
                      <span>{{ t('installed.detail.depOrder') }}</span>
                      <span class="issue-line">
                        <template v-if="issuesOfMod(selectedMod.folder).length">
                          <AppBadge tone="err" :title="issuesOfMod(selectedMod.folder).map((i) => i.message).join('\n')">
                            {{ t('installed.detail.errN', { n: issuesOfMod(selectedMod.folder).length }) }}
                          </AppBadge>
                          <AppButton @click="gotoTab(fixPageOf(selectedMod.folder))">
                            {{ t('installed.detail.fixGo') }}
                          </AppButton>
                        </template>
                        <AppBadge tone="ok" v-else>{{ t('installed.detail.ok') }}</AppBadge>
                      </span>
                    </div>
                  </div>
                  </div>
                  <!--
                    这里只留「更新到 X」这一个按钮，而且只有真有新版时才出现。
                    编辑信息、打开文件夹、N 网页面、卸载这些动作，行尾「编辑 / ⋯」与右键菜单里都有了，
                    在面板底部再排一遍只是重复（还把右下角的通知顶到按钮上）。
                  -->
                  <div v-if="updateOf(selectedMod.folder)?.kind === 'update'" class="dactions">
                    <AppButton
                      size="sm"
                      variant="primary"
                      :title="t('installed.detail.updateTip', { v: updateOf(selectedMod.folder)?.latest })"
                      @click="applyUpdate(selectedMod)"
                    >
                      {{ t('installed.detail.updateTo', { v: updateOf(selectedMod.folder)?.latest }) }}
                    </AppButton>
                  </div>
                </template>
                <div v-else class="empty"><div class="hint">{{ t('installed.selectHint') }}</div></div>
              </div>
            </div>
          </template>
          <!-- 加载顺序 -->
          <template v-else-if="view === 'order'">
            <div class="toolbar">
              <span class="count">{{ t('order.summary', { total: orderMods.length, enabled: orderEnabledCount }) }}</span>
              <!-- 每次移动都已经落盘（自动留 .bak），所以这里不是「未保存」而是「改过」，
                   旁边直接给撤销和恢复，比留一个保存按钮更符合桌面软件的手感 -->
              <span v-if="orderDirty" class="order-state">
                <span class="order-state-chip">{{ t('order.changedChip') }}</span>
                <button class="order-state-btn" :disabled="orderHistory.length === 0 || dragBusy" :title="t('order.undoTip')" @click="undoOrder">
                  {{ t('order.undo') }}
                </button>
                <button class="order-state-btn" :disabled="dragBusy" :title="t('order.restoreTip')" @click="restoreBaselineOrder">
                  {{ t('order.restore') }}
                </button>
              </span>
              <div class="spacer"></div>
              <AppButton
                v-if="issues.length > 0"
                variant="warn"
                :title="t('order.jumpIssueTip')"
                @click="jumpToNextIssue"
              >
                <Icon name="alert" :size="13" /> {{ t('order.jumpIssue', { n: issues.length }) }}
              </AppButton>
              <AppButton
                :disabled="sortBusy || orderMods.length < 2"
                :title="t('order.sortTip')"
                @click="openAutoSort"
              >
                <Icon name="order" :size="13" /> {{ sortBusy ? t('order.sorting') : t('order.autoSort') }}
              </AppButton>
            </div>
            <div class="order-grid">
              <div
                ref="orderListEl"
                class="order-list"
                :class="{ 'drop-invalid': dropBad, 'drop-top-zone': dropEdge === 'top', 'drop-bottom-zone': dropEdge === 'bottom' }"
                @dragover.prevent="onOrderListOver"
                @drop.prevent="onOrderDrop"
              >
                <div class="order-hint">
                  {{ t('order.hintPrefix') }} <span class="drag-handle demo"><Icon name="drag" :size="13" /></span> {{ t('order.hintSuffix') }}
                </div>
                <!-- 多选后浮出来的批量条：拖动是整组搬，这里补上批量启停 -->
                <div v-if="orderPicked.length > 1" class="bulk-bar">
                  <span class="bulk-count">{{ t('installed.bulk.selected', { n: orderPicked.length }) }}</span>
                  <span class="bulk-hint" :title="t('installed.pickHintTip')">{{ t('installed.bulk.hint') }}</span>
                  <span class="bulk-sep"></span>
                  <AppButton :disabled="rowBusy" :title="t('installed.bulkEnableTip')" @click="bulkOrderToggle(true)">
                    {{ t('installed.bulk.enable') }}
                  </AppButton>
                  <AppButton :disabled="rowBusy" :title="t('installed.orderBulkDisableTip')" @click="bulkOrderToggle(false)">
                    {{ t('installed.bulk.disable') }}
                  </AppButton>
                  <div class="spacer"></div>
                  <AppButton variant="ghost" :disabled="rowBusy" @click="clearOrderPick">{{ t('installed.bulk.cancelPick') }}</AppButton>
                </div>
                <div
                  v-for="row in orderRows"
                  :key="row.key"
                  v-memo="[
                    row,
                    orderPickedSet.has(row.name),
                    dragSet.has(row.name),
                    dropRow === row.name ? dropSide : '',
                    flashSet.has(row.name),
                    rowBusy,
                  ]"
                  class="orow"
                  :class="{
                    off: !row.entry.enabled,
                    picked: orderPickedSet.has(row.name),
                    'has-issue': row.hasIssue,
                    dragging: dragSet.has(row.name),
                    'drop-top': dropRow === row.name && dropSide === 'top',
                    'drop-bottom': dropRow === row.name && dropSide === 'bottom',
                    'just-moved': flashSet.has(row.name),
                  }"
                  draggable="true"
                  @click="onOrderRowClick(row.entry, $event)"
                  @dragstart="onOrderDragStart(row.name, $event)"
                  @dragover.prevent="onOrderDragOver(row.name, $event)"
                  @dragleave="onOrderDragLeave(row.name)"
                  @drop.prevent="onOrderDrop"
                  @dragend="clearDrag"
                >
                  <n-checkbox
                    size="small"
                    :checked="orderPickedSet.has(row.name)"
                    :title="t('order.checkTip')"
                    @click.stop="toggleOrderPick(row.name)"
                  />
                  <span class="drag-handle" :title="t('order.dragTip')"><Icon name="drag" :size="13" /></span>
                  <span class="idx">{{ row.idx }}</span>
                  <!-- 图标和已安装页同一份封面缓存：顺序页一屏几十行，只靠名字确实难认 -->
                  <div class="thumb">
                    <img v-if="row.cover" :src="row.cover" alt="" loading="lazy" draggable="false" />
                    <span v-else><Icon name="puzzle" :size="18" /></span>
                  </div>
                  <div class="oname">
                    <div class="n" :title="row.nameTip">
                      {{ row.label }}
                      <span v-if="row.hasIssue" class="orow-issue" :title="row.issueTitle">
                        <Icon name="alert" :size="12" /> {{ row.issueCount }}
                      </span>
                    </div>
                    <div class="f">mods/{{ row.name }}</div>
                  </div>
                  <div class="grow"></div>
                  <div class="omove">
                    <button :disabled="row.first || rowBusy" :title="t('order.moveUp')" aria-label="上移" @click.stop="moveBy(row.name, -1)">
                      <Icon name="chevron-up" :size="13" />
                    </button>
                    <button
                      :disabled="row.last || rowBusy"
                      :title="t('order.moveDown')"
                      aria-label="下移"
                      @click.stop="moveBy(row.name, 1)"
                    >
                      <Icon name="chevron-down" :size="13" />
                    </button>
                  </div>
                  <AppSwitch
                    :value="row.entry.enabled"
                    :loading="rowBusy"
                    @click.stop
                    @update:value="toggleByName(row.name, row.name, row.entry.enabled)"
                  />
                  <n-dropdown
                    trigger="click"
                    size="small"
                    :options="ORDER_ROW_MENU"
                    @select="(key: string) => onOrderRowMenu(key, row.entry)"
                  >
                    <button class="row-more" :title="t('order.moreTip')" aria-label="更多操作" @click.stop><Icon name="more" :size="14" /></button>
                  </n-dropdown>
                </div>
                <!-- 引导演示行：顺序为空时顶上来，让第 6 步的拖动说明有行可指 -->
                <template v-if="tourDemoOrder">
                  <div v-for="(row, i) in TOUR_DEMO_ORDER" :key="`demo-${row.folder}`" class="orow tour-demo" aria-hidden="true">
                    <n-checkbox size="small" :checked="false" disabled />
                    <span class="drag-handle"><Icon name="drag" :size="13" /></span>
                    <span class="idx">{{ String(i + 1).padStart(2, '0') }}</span>
                    <div class="thumb"><span><Icon name="puzzle" :size="16" /></span></div>
                    <div class="oname">
                      <div class="n"><span class="tour-demo-tag">{{ t('tour.demoTag') }}</span>{{ row.name }}</div>
                      <div class="f">mods/{{ row.folder }}</div>
                    </div>
                    <div class="grow"></div>
                    <div class="omove">
                      <button disabled><Icon name="chevron-up" :size="13" /></button>
                      <button disabled><Icon name="chevron-down" :size="13" /></button>
                    </div>
                    <AppSwitch :value="true" disabled />
                    <button class="row-more" disabled><Icon name="more" :size="14" /></button>
                  </div>
                </template>
                <div v-if="orderMods.length === 0 && !tourDemoOrder" class="empty" style="height: 200px">
                  <div class="hint">{{ t('order.empty') }}</div>
                </div>
              </div>
              <div class="side">
                <h4>{{ issues.length === 0 ? t('order.noIssues') : t('order.issuesN', { n: issues.length }) }}</h4>
                <div v-for="issue in issues" :key="issue.code + issue.name" class="issue">
                  <span class="dot" :class="issue.level === 'error' ? 'err' : 'warn'"></span>
                  <div class="grow" style="min-width: 0">
                    <span>{{ issueText(issue) }}</span>
                    <div v-if="issueFixLabel(issue)" class="dep-fix">
                      <AppButton :disabled="rowBusy" @click="fixOrderIssue(issue)">
                        {{ issueFixLabel(issue) }}
                      </AppButton>
                    </div>
                  </div>
                </div>
                <div v-if="issues.length === 0" class="issue">
                  {{ t('order.allGood') }}
                </div>
                <!-- 右栏先说清只查了「顺序文件本身」；社区规则查出的互斥/过时问题在诊断页底部，
                     这里给条摘要和直达入口，免得用户以为「没有发现问题」等于全部通过 -->
                <template v-if="rulesReady && ruleIssueCount > 0">
                  <h4 class="rule-head">
                    <span class="dot" :class="ruleHasConflict ? 'err' : 'warn'"></span>
                    {{ t('order.sideRulesTitle', { n: ruleIssueCount }) }}
                  </h4>
                  <div class="issue">
                    <div class="grow" style="min-width: 0">
                      <div>{{ ruleBreakdownText }}</div>
                      <div class="dep-fix">
                        <AppButton @click="gotoRulesSection">{{ t('order.sideRulesGo') }}</AppButton>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </div>
          </template>
          <!-- 依赖：读 .mod 里作者写的 require / load_after / load_before -->
          <div class="statusbar">
            <span>
              <span class="dot" :class="probe?.hasBundlePatch ? 'ok' : 'err'"></span>
              {{ probe?.hasBundlePatch ? t('order.patchOn') : t('order.patchOff') }}
            </span>
            <span class="spacer" style="flex: 1"></span>
            <span>{{ t('order.orderFile') }}</span>
          </div>
        </template>
        <!-- 新手引导：一块高亮 + 一张说明卡。
             遮罩靠 box-shadow 铺满窗口，点击整层拦截，避免引导期间误操作下面的界面 -->
        <div v-if="tourOpen && tourStep" class="tour" :class="{ 'no-hole': !tourRect }">
          <div v-if="tourRect" class="tour-hole" :style="tourHoleStyle"></div>
          <div class="tour-card" :class="{ centered: !tourRect, aiming: Boolean(tourStep.target) && !tourRect && !tourFallback }" :style="tourCardStyle">
            <div class="tour-head">
              <span class="tour-count">{{ tourIndex + 1 }} / {{ TOUR_STEPS.length }}</span>
              <button class="tour-skip" @click="endTour()">{{ t('tour.skip') }}</button>
            </div>
            <div class="tour-title">{{ t(tourStep.title) }}</div>
            <!-- 文案全部来自本文件的 TOUR_STEPS 常量，没有外部输入 -->
            <div class="tour-text" v-html="t(tourStep.html)"></div>
            <div class="tour-foot">
              <div class="tour-dots">
                <i v-for="(step, i) in TOUR_STEPS" :key="step.key" :class="{ on: i === tourIndex }"></i>
              </div>
              <div class="spacer"></div>
              <AppButton :disabled="tourIndex === 0" @click="tourPrev">{{ t('tour.prev') }}</AppButton>
              <AppButton variant="primary" @click="tourNext">
                {{ tourIsLast ? t('tour.start') : t('tour.next') }}
              </AppButton>
            </div>
          </div>
        </div>
        <!-- 关联 N 网：一半模组没有 info.json，版本检查和图标都得靠用户补这一次 -->
        <!-- 移动到指定模组下方 / 上方：几十行的时候翻着找目标太慢，这里直接搜 -->
        <AppDialog
          :open="moveTo.open"
          :title="moveTo.mode === 'before' ? t('order.moveToTitleBefore') : t('order.moveToTitleAfter')"
          :sub="t('order.moveToDesc', { n: moveTo.ids.length })"
          @close="closeMoveTo"
        >
          <n-input
            v-model:value="moveToQuery"
            size="small"
            clearable
            :placeholder="t('order.moveToSearch')"
          />
          <div class="moveto-list">
            <button
              v-for="item in moveToCandidates"
              :key="item.entry.name"
              class="moveto-row"
              @click="pickMoveTarget(item.entry.name)"
            >
              <span class="moveto-idx">{{ String(item.pos).padStart(2, '0') }}</span>
              <span class="moveto-name">{{ zhNameOf(item.entry.name) || item.entry.name }}</span>
              <span class="moveto-folder">mods/{{ item.entry.name }}</span>
            </button>
            <div v-if="moveToCandidates.length === 0" class="moveto-empty">
              {{ t('order.moveToEmpty') }}
            </div>
          </div>
          <template #footer>
            <AppButton @click="closeMoveTo">{{ t('modals.cancel') }}</AppButton>
          </template>
        </AppDialog>
        <div v-if="changelogOpen" class="modal-mask" @click.self="closeChangelog">
          <div class="modal clog-modal">
            <div class="modal-head">
              <div>
                <div class="modal-title">{{ t('changelog.title') }}</div>
                <div class="modal-sub">
                  {{ changelogFocus ? t('changelog.subNew', { v: changelogFocus }) : t('changelog.sub', { v: appVersion }) }}
                </div>
              </div>
              <div class="spacer"></div>
              <AppButton @click="closeChangelog">{{ t('modals.close') }}</AppButton>
            </div>
            <div class="modal-body clog-body">
              <div
                v-for="row in changelogView"
                :key="row.entry.version"
                class="clog-ver"
                :class="{ current: row.isCurrent, draft: row.entry.draft }"
              >
                <div class="clog-ver-head">
                  <span class="clog-ver-no mono">v{{ row.entry.version }}</span>
                  <span v-if="row.entry.date" class="clog-ver-date mono">{{ row.entry.date }}</span>
                  <span v-if="row.entry.draft" class="clog-tag draft">{{ t('changelog.draft') }}</span>
                  <span v-else-if="row.isCurrent" class="clog-tag cur">{{ t('changelog.current') }}</span>
                </div>
                <ul v-if="row.entry.items.length > 0" class="clog-list">
                  <li v-for="(item, i) in row.entry.items" :key="i">
                    <span class="clog-kind" :class="item.kind">{{ kindLabel(item.kind) }}</span>
                    <span class="clog-text">{{ itemText(item) }}</span>
                  </li>
                </ul>
                <div v-else class="hint">{{ t('changelog.empty') }}</div>
              </div>
            </div>
            <div class="modal-foot">
              <AppButton size="md" @click="closeChangelog">{{ t('modals.close') }}</AppButton>
              <div class="spacer"></div>
              <AppButton v-if="updState.status === 'available'" size="md" variant="primary" @click="onUpdateDownload">
                {{ t('changelog.download') }}
              </AppButton>
              <AppButton v-else-if="updState.status === 'ready'" size="md" variant="primary" @click="onUpdateInstall">
                {{ t('changelog.restart') }}
              </AppButton>
            </div>
          </div>
        </div>
        <!-- 补全 N 网链接后「搜到多条结果」的完整清单（issue #2 第 1 条）。
             两件事共用这一个弹窗（HIG modality.md / sheets.md：一个模态任务只占一屏，不叠两层窗）：
             - 第一步 清单：列出所有待挑的目录，整行可点（role=listitem 的 button），行尾「去挑 ›」提示可进入
             - 第二步 候选：标题左侧「‹ 返回清单」回上一步（Esc 同效），右上角 X 关掉整个弹窗；
               每行是候选：[#编号] [主名 + 作者 · 版本 · ↓下载量（+占用警示）] [关联 ›]，点整行就关联
             两步都允许点空白遮罩关闭：工具栏的「待挑」按钮是常驻入口，关掉后随时能再打开 -->
        <AppDialog
          :open="ambiguousOpen"
          :title="pickFor ? t('installed.pickTitle') : t('installed.ambigTitle')"
          :sub="pickFor ? t('installed.pickSub', { folder: zhNameOf(pickFor.folder) || pickFor.folder, n: pickItems.length, total: pickTotal }) : t('installed.ambigSub', { n: ambiguousList.length })"
          :busy="pickSaving"
          :width="pickFor ? 'wide' : 'mid'"
          :back-label="pickFor ? t('installed.pickBack') : ''"
          @back="backToPickList"
          @close="backToPickList(); ambiguousOpen = false"
        >
          <Transition name="pick-step" mode="out-in">
            <div v-if="!pickFor" key="list" class="ambig-wrap">
              <div class="ambig-list" role="list">
                <!-- 一行就是一个整行可点的按钮：序号 · 译名/目录/命中数 · 「去挑 ›」。
                     此时还没确定是哪个 N 网模组，不摆封面，也不按名称去搜首条结果当图标 -->
                <div
                  v-for="row in pendingPickRows"
                  :key="row.folder"
                  class="ambig-row"
                  role="listitem"
                >
                  <button type="button" class="ambig-hit" @click="openPick(row)">
                    <span class="ambig-idx mono" aria-hidden="true">{{ row.idx }}</span>
                    <span class="ambig-main">
                      <span class="ambig-folder">{{ row.label }}</span>
                      <span class="ambig-subline">
                        <span v-if="row.isTranslated" class="ambig-path mono" :title="row.path">{{ row.path }}</span>
                        <span class="ambig-total">{{ t('installed.ambigTotal', { n: row.total }) }}</span>
                      </span>
                    </span>
                    <span class="ambig-go" aria-hidden="true">
                      {{ t('installed.ambigPick') }}<Icon name="chevron-right" :size="13" />
                    </span>
                  </button>
                </div>
              </div>
              <div class="setting-hint ambig-foot">{{ t('installed.ambigTip') }}</div>
            </div>
            <div v-else key="pick" class="pick-wrap">
              <div class="pick-head">
                <span class="pick-target mono" :title="`mods/${pickFor.folder}`">mods/{{ pickFor.folder }}</span>
                <span v-if="pickKeyword" class="pick-kw">{{ t('installed.pickKeyword', { kw: pickKeyword }) }}</span>
              </div>
              <div v-if="pickBusy" class="pick-empty pick-loading" role="status">
                <span class="pick-spin" aria-hidden="true"></span>{{ t('installed.pickSearching') }}
              </div>
              <template v-else-if="pickItems.length === 0">
                <div class="pick-empty pick-err" role="alert">
                  <Icon name="alert" :size="15" />
                  <span>{{ pickError || t('installed.pickEmpty', { keyword: pickKeyword }) }}</span>
                </div>
              </template>
              <template v-else>
                <div v-if="pickError" class="pick-inline-err" role="alert">
                  <Icon name="alert" :size="13" />
                  <span>{{ pickError }}</span>
                </div>
                <div class="pick-list" role="list">
                  <!-- 每行四个独立命中区：#编号 · 图标（点开放大看）· 信息（纯展示，不可点）·
                       「关联」按钮（唯一会写关联的入口，整行不再可点，避免误触）· 「打开 N 网页面」 -->
                  <div
                    v-for="row in pickRows"
                    :key="row.id"
                    class="pick-row"
                    :class="{ occupied: Boolean(row.usedBy), saving: pickingId === row.id, busy: pickSaving }"
                    role="listitem"
                  >
                    <span class="pick-id mono">#{{ row.id }}</span>
                    <button
                      v-if="row.icon"
                      type="button"
                      class="zoom-btn"
                      :title="t('installed.coverZoomTip')"
                      :aria-label="t('installed.coverZoomAria', { name: row.label })"
                      :disabled="pickSaving"
                      @click="openLightbox(row.icon, row.label, $event.currentTarget)"
                    >
                      <span class="pick-icon" aria-hidden="true">
                        <img
                          :src="row.icon"
                          alt=""
                          loading="lazy"
                          decoding="async"
                          @error="hideCover(row.id)"
                        />
                      </span>
                      <span class="zoom-badge" aria-hidden="true"><Icon name="search" :size="11" /></span>
                    </button>
                    <span v-else class="pick-icon" aria-hidden="true"><Icon name="puzzle" :size="18" /></span>
                    <div class="pick-main">
                      <span class="pick-name" :title="row.nameTip">{{ row.label }}</span>
                      <span v-if="row.original" class="pick-orig">{{ t('browse.originalName', { name: row.original }) }}</span>
                      <span class="pick-meta">
                        <span>{{ row.author }}</span>
                        <span class="pick-dot" aria-hidden="true">·</span>
                        <span>{{ row.version }}</span>
                        <span class="pick-dot" aria-hidden="true">·</span>
                        <span>↓ {{ row.downloads }}</span>
                      </span>
                      <span v-if="row.usedBy" class="pick-used">
                        <Icon name="alert" :size="11" /> {{ t('installed.pickUsedBy', { folder: row.usedBy }) }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pick-link"
                      :disabled="pickSaving"
                      @click="chooseCandidate(row.cand)"
                    >
                      <span>{{ pickingId === row.id ? t('installed.pickLinking') : t('installed.pickLink') }}</span>
                      <Icon v-if="pickingId !== row.id" name="chevron-right" :size="13" />
                    </button>
                    <button
                      type="button"
                      class="pick-ext"
                      :title="t('installed.pickOpenNexusTip', { id: row.id })"
                      :disabled="pickSaving"
                      @click="openModPage(row.id)"
                    >
                      <Icon name="external" :size="13" />
                      <span>{{ t('installed.pickOpenNexus') }}</span>
                    </button>
                  </div>
                </div>
              </template>
            </div>
          </Transition>
          <template #footer>
            <template v-if="pickFor">
              <AppButton size="md" :disabled="pickSaving" :title="t('installed.pickManualTip')" @click="pickManually">
                {{ t('installed.pickManual') }}
              </AppButton>
              <div class="spacer"></div>
              <AppButton size="md" :disabled="pickSaving" @click="ambiguousOpen = false">{{ t('modals.close') }}</AppButton>
            </template>
            <template v-else>
              <span class="ambig-foot-count">{{ t('installed.ambigPending', { n: ambiguousList.length }) }}</span>
              <div class="spacer"></div>
              <AppButton size="md" variant="primary" @click="ambiguousOpen = false">{{ t('modals.close') }}</AppButton>
            </template>
          </template>
        </AppDialog>
        <!-- 手动填写 / 修改 N 网编号。必须排在待挑弹窗后面：两层都 Teleport 到 body、z-index 相同，
             DOM 更靠后的这一层才能盖在「挑一个正确的模组」上面（以前它是旧 .modal-mask，被压在了后面） -->
        <AppDialog
          :open="Boolean(linkEditFor)"
          :title="t('modals.linkTitle')"
          :sub="linkEditSub"
          :busy="linkBusy"
          @close="closeLinkEdit"
        >
          <div class="setting-hint">
            {{ t('modals.linkDesc') }}
          </div>
          <n-input
            v-model:value="linkInput"
            size="small"
            style="margin-top: 10px"
            :placeholder="t('modals.linkPlaceholder')"
            @keyup.enter="saveModLink"
          />
          <div v-if="linkError" class="notice warn link-notice">{{ linkError }}</div>
          <div class="setting-hint link-help">
            {{ t('modals.forgotId') }}
            <AppButton @click="searchNexusForName(linkEditFor)">{{ t('modals.searchNexusFor', { name: nameOfFolder(linkEditFor) }) }}</AppButton>
          </div>
          <template #footer>
            <template v-if="linkConfirmClear">
              <span class="log-warn">{{ t('modals.unlinkWarn') }}</span>
              <div class="spacer"></div>
              <AppButton size="md" :disabled="linkBusy" @click="linkConfirmClear = false">{{ t('modals.cancel') }}</AppButton>
              <AppButton size="md" variant="danger" :disabled="linkBusy" @click="clearModLink">{{ t('modals.confirmUnlink') }}</AppButton>
            </template>
            <template v-else>
              <AppButton size="md" :disabled="linkBusy" @click="closeLinkEdit">{{ t('modals.cancel') }}</AppButton>
              <div class="spacer"></div>
              <AppButton
                v-if="linkEditLinked"
                size="md"
                variant="danger"
                :disabled="linkBusy"
                @click="linkConfirmClear = true"
              >
                {{ t('modals.unlink') }}
              </AppButton>
              <AppButton size="md" variant="primary" :disabled="linkBusy" @click="saveModLink">
                {{ linkBusy ? t('modals.saving') : t('modals.save') }}
              </AppButton>
            </template>
          </template>
        </AppDialog>
        <!-- 分类管理：先建好、再往上贴。右键菜单与批量条都从这里取名字 -->
        <div v-if="tagPanelOpen" class="modal-mask" @click.self="closeTagPanel">
          <div class="modal tag-modal">
            <div class="modal-head">
              <div>
                <div class="modal-title">{{ t('modals.tagTitle') }}</div>
                <div class="modal-sub">{{ t('modals.tagDesc') }}</div>
              </div>
              <div class="spacer"></div>
              <AppButton :disabled="tagPanelBusy" @click="closeTagPanel">{{ t('modals.close') }}</AppButton>
            </div>
            <div class="modal-body tag-body">
              <div class="tag-create">
                <n-input
                  v-model:value="tagNewDraft"
                  size="small"
                  maxlength="20"
                  :placeholder="t('modals.tagNewPh')"
                  :disabled="tagPanelBusy"
                  @keyup.enter="createTagGroup"
                />
                <AppButton
                  size="sm"
                  variant="primary"
                  :disabled="tagPanelBusy || !tagNewDraft.trim()"
                  @click="createTagGroup"
                >
                  {{ t('modals.tagNew') }}
                </AppButton>
              </div>
              <div v-if="allTags.length === 0" class="tag-empty">
                {{ t('modals.tagEmpty') }}
              </div>
              <div v-else class="tag-list">
                <div v-for="tg in allTags" :key="tg.name" class="tag-item">
                  <template v-if="tagRenaming === tg.name">
                    <n-input
                      v-model:value="tagRenameDraft"
                      size="tiny"
                      maxlength="20"
                      :disabled="tagPanelBusy"
                      @keyup.enter="commitRenameTag"
                      @keyup.esc="cancelRenameTag"
                    />
                    <AppButton variant="primary" :disabled="tagPanelBusy" @click="commitRenameTag">{{ t('modals.save') }}</AppButton>
                    <AppButton variant="ghost" :disabled="tagPanelBusy" @click="cancelRenameTag">{{ t('modals.cancel') }}</AppButton>
                  </template>
                  <template v-else>
                    <button class="tag-name" :title="t('modals.onlyTagged', { name: tg.name })" @click="filterByTag(tg.name)">
                      {{ tg.name }}
                    </button>
                    <span class="tag-count">{{ t('modals.tagCount', { n: tg.count }) }}</span>
                    <div class="spacer"></div>
                    <AppButton variant="ghost" :disabled="tagPanelBusy" @click="beginRenameTag(tg.name)">{{ t('modals.rename') }}</AppButton>
                    <AppButton
                      :variant="tagDeleteFor === tg.name ? 'danger' : 'ghost'"
                      :disabled="tagPanelBusy"
                      :title="tg.count > 0 ? t('modals.deleteWith', { n: tg.count }) : t('modals.deleteUnused')"
                      @click="deleteTagGroup(tg.name)"
                    >
                      {{ tagDeleteFor === tg.name ? t('modals.confirmDelete') : t('modals.delete') }}
                    </AppButton>
                  </template>
                </div>
              </div>
            </div>
          </div>
        </div>
        <!-- 本机显示信息：名称 / 版本 / 作者 / 简介 / N 网关联 / 分类 一屏改完，
             右侧是只读的本机状态（目录、大小、顺序、依赖），不用来回翻侧栏 -->
        <AppDialog
          :open="Boolean(editFor && editTarget)"
          :title="t('modals.editTitle')"
          width="xl"
          :busy="editBusy"
          @close="closeEdit"
        >
          <template #sub>
            <div v-if="editFor && editTarget" class="ef-head-sub">
              <span class="ef-path mono">mods/{{ editFor }}</span>
              <span class="ef-head-desc">{{ t('modals.editSub') }}</span>
            </div>
          </template>
          <div v-if="editFor && editTarget" class="ef-wrap">
            <div class="ef-intro">
              <Icon name="edit" :size="14" class="ef-intro-icon" />
              <div class="ef-intro-text">
                <p>{{ t('modals.editNote') }}</p>
                <p class="ef-intro-sub">{{ t('modals.editHint') }}</p>
              </div>
            </div>
            <div class="ef-cols">
              <div class="ef-form">
                <!-- 只用来看的三项：换了名字，模组本身还是原来那个 -->
                <section class="ef-sec">
                  <h3 class="ef-sec-title">{{ t('modals.groupDisplay') }}</h3>
                  <div class="ef-grid-2">
                    <div class="ef-field">
                      <div class="ef-label-row">
                        <span class="ef-label">{{ t('modals.fName') }}</span>
                        <button
                          v-if="overrideActive('name')"
                          type="button"
                          class="ef-reset"
                          :title="t('modals.resetTip')"
                          :disabled="editBusy"
                          @click="resetOverride('name')"
                        >
                          <Icon name="undo" :size="12" />{{ t('modals.reset') }}
                        </button>
                      </div>
                      <n-input
                        v-model:value="editForm.name"
                        size="small"
                        :placeholder="overrideRawOf('name') || t('modals.fNamePh')"
                      />
                      <div v-if="overrideActive('name')" class="ef-origin">
                        {{ t('modals.originLabel') }}：{{ overrideRawOf('name') || '—' }}
                      </div>
                    </div>
                    <div class="ef-field">
                      <div class="ef-label-row">
                        <span class="ef-label">{{ t('modals.fAuthor') }}</span>
                        <button
                          v-if="overrideActive('author')"
                          type="button"
                          class="ef-reset"
                          :title="t('modals.resetTip')"
                          :disabled="editBusy"
                          @click="resetOverride('author')"
                        >
                          <Icon name="undo" :size="12" />{{ t('modals.reset') }}
                        </button>
                      </div>
                      <n-input
                        v-model:value="editForm.author"
                        size="small"
                        :placeholder="overrideRawOf('author') || t('modals.fAuthorPh')"
                      />
                      <div v-if="overrideActive('author')" class="ef-origin">
                        {{ t('modals.originLabel') }}：{{ overrideRawOf('author') || '—' }}
                      </div>
                    </div>
                  </div>
                  <div class="ef-field">
                    <div class="ef-label-row">
                      <span class="ef-label">{{ t('modals.fDesc') }}</span>
                      <button
                        v-if="overrideActive('description')"
                        type="button"
                        class="ef-reset"
                        :title="t('modals.resetTip')"
                        :disabled="editBusy"
                        @click="resetOverride('description')"
                      >
                        <Icon name="undo" :size="12" />{{ t('modals.reset') }}
                      </button>
                    </div>
                    <n-input
                      v-model:value="editForm.description"
                      type="textarea"
                      size="small"
                      :autosize="{ minRows: 4, maxRows: 8 }"
                      :placeholder="overrideRawOf('description') || t('modals.fDescPh')"
                    />
                    <div v-if="overrideActive('description')" class="ef-origin">
                      {{ t('modals.originLabel') }}：{{ overrideRawOf('description') || '—' }}
                    </div>
                  </div>
                </section>
                <!-- 剩下三项是有实际作用的：版本参与检查更新，链接决定去哪查，分类只在本机 -->
                <section class="ef-sec">
                  <h3 class="ef-sec-title">{{ t('modals.groupMeta') }}</h3>
                  <div class="ef-grid-2">
                    <div class="ef-field">
                      <div class="ef-label-row">
                        <span class="ef-label">{{ t('modals.fVersion') }}</span>
                        <button
                          v-if="overrideActive('version')"
                          type="button"
                          class="ef-reset"
                          :title="t('modals.resetTip')"
                          :disabled="editBusy"
                          @click="resetOverride('version')"
                        >
                          <Icon name="undo" :size="12" />{{ t('modals.reset') }}
                        </button>
                      </div>
                      <n-input
                        v-model:value="editForm.version"
                        size="small"
                        :placeholder="overrideRawOf('version') || t('modals.fVersionPh')"
                      />
                      <div v-if="overrideActive('version')" class="ef-origin">
                        {{ t('modals.originLabel') }}：{{ overrideRawOf('version') || '—' }}
                      </div>
                    </div>
                    <div class="ef-field">
                      <div class="ef-label-row">
                        <span class="ef-label">{{ t('modals.fLink') }}</span>
                      </div>
                      <n-input
                        v-model:value="editForm.link"
                        size="small"
                        :placeholder="t('modals.fLinkPh')"
                      />
                    </div>
                  </div>
                  <div class="ef-origin ef-version-hint">{{ t('modals.versionHint') }}</div>
                  <div class="ef-field">
                    <div class="ef-label-row">
                      <span class="ef-label">{{ t('modals.fTags') }}</span>
                    </div>
                    <div class="tag-row">
                      <span v-for="tag in editForm.tags" :key="tag" class="tag-pill">
                        {{ tag }}
                        <button class="tag-x" :title="t('modals.removeTagTip', { name: tag })" :aria-label="t('modals.removeTagTip', { name: tag })" @click="editTagRemove(tag)">×</button>
                      </span>
                      <span v-if="editForm.tags.length === 0" class="dim">{{ t('modals.noTagYet') }}</span>
                    </div>
                    <div class="tag-add">
                      <n-input
                        v-model:value="editTagDraft"
                        size="small"
                        :placeholder="t('modals.tagAddPh')"
                        @keyup.enter="editTagAdd"
                      />
                      <AppButton size="sm" :disabled="!editTagDraft.trim()" @click="editTagAdd">{{ t('modals.add') }}</AppButton>
                    </div>
                    <div class="tag-suggest">
                      <button
                        v-for="tg in quickTagNames"
                        :key="tg"
                        class="tag-chip"
                        :class="{ on: editForm.tags.includes(tg) }"
                        :disabled="editForm.tags.includes(tg)"
                        @click="editTagQuick(tg)"
                      >
                        ＋{{ tg }}
                      </button>
                      <span v-if="quickTagNames.length === 0" class="dim">
                        {{ t('modals.quickHint') }}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
              <aside class="ef-meta">
                <div class="ef-meta-head">
                  <Icon name="file" :size="12" />
                  <span>{{ t('modals.readOnly') }}</span>
                </div>
                <div class="ef-kv"><span>{{ t('modals.kDir') }}</span><span class="mono">mods/{{ editTarget.folder }}</span></div>
                <div class="ef-kv">
                  <span>{{ t('modals.kState') }}</span>
                  <span class="ef-state" :class="{ off: !editTarget.enabled }">
                    <i></i>{{ editTarget.enabled ? t('modals.stateOn') : t('modals.stateOff') }}
                  </span>
                </div>
                <div class="ef-kv"><span>{{ t('modals.kOrder') }}</span><span>{{ editTarget.orderIndex ?? t('modals.unregistered') }}</span></div>
                <div class="ef-kv"><span>{{ t('modals.kFiles') }}</span><span>{{ editTarget.fileCount }}</span></div>
                <div class="ef-kv"><span>{{ t('modals.kBytes') }}</span><span>{{ fmtBytes(editTarget.bytes) }}</span></div>
                <div class="ef-kv">
                  <span>{{ t('modals.kNexusId') }}</span>
                  <span class="mono">{{ effectiveModId(editTarget) ? `#${effectiveModId(editTarget)}` : t('modals.unlinked') }}</span>
                </div>
                <div class="ef-kv">
                  <span>{{ t('modals.kOverridden') }}</span>
                  <span :class="{ 'ef-local': localRecordFields(editTarget).length > 0 }">{{ localRecordFields(editTarget).length ? localRecordFields(editTarget).map((f) => t(OVERRIDE_LABELS[f])).join(' / ') : t('modals.none') }}</span>
                </div>
                <div class="ef-kv" v-if="editTarget.requires.length > 0">
                  <span>{{ t('modals.kRequires') }}</span><span class="mono">{{ editTarget.requires.join(' / ') }}</span>
                </div>
                <div class="ef-kv" v-if="editTarget.loadAfter.length > 0">
                  <span>{{ t('modals.kAfter') }}</span><span class="mono">{{ editTarget.loadAfter.join(' / ') }}</span>
                </div>
              </aside>
            </div>
            <div v-if="editError" class="notice warn ef-error">{{ editError }}</div>
          </div>
          <template #footer>
            <template v-if="editFor && editTarget">
              <span class="ef-status" :class="{ on: editDirtyCount > 0 }">
                <i class="ef-status-dot"></i>
                {{ editDirtyCount > 0 ? t('modals.dirty', { n: editDirtyCount }) : t('modals.clean') }}
              </span>
              <span class="spacer"></span>
              <AppButton size="md" :disabled="editBusy" @click="closeEdit">{{ t('modals.cancel') }}</AppButton>
              <AppButton size="md" variant="primary" :disabled="editBusy || editDirtyCount === 0" @click="saveEdit">
                {{ editBusy ? t('modals.saving') : t('modals.save') }}
              </AppButton>
            </template>
          </template>
        </AppDialog>
                <!-- 自动排序预览：动文件之前先让用户看到谁要挪到哪。风险确认弹窗不给点外部关闭 -->
        <AppDialog
          v-if="sortPlan"
          :open="true"
          :title="t('modals.sortTitle')"
          :sub="t('modals.sortDesc')"
          :mask-closable="false"
          :busy="sortBusy"
          @close="sortPlan = null"
        >
          <div class="sort-head">
            <AppBadge tone="warn">{{ t('modals.sortMoves', { n: sortPlan.moves.length }) }}</AppBadge>
          </div>
          <div class="sort-list">
            <div v-for="move in sortPlan.moves" :key="move.name" class="sort-row">
              <span class="n" :title="zhNameOf(move.name) ? t('browse.originalName', { name: move.name }) : move.name">
                {{ zhNameOf(move.name) || move.name }}
              </span>
              <span class="mono dim">{{ t('modals.sortPos', { from: move.from, to: move.to }) }}</span>
            </div>
          </div>
          <div v-if="sortPlan.missing.length > 0" class="setting-hint">
            {{ t('modals.sortMissing', { list: sortPlan.missing.join(' / ') }) }}
          </div>
          <div v-if="(sortPlan.ruleConstraints ?? 0) > 0" class="setting-hint">
            {{ t('modals.sortRuleCount', { n: sortPlan.ruleConstraints }) }}
          </div>
          <div v-if="(sortPlan.pinned ?? []).length > 0" class="setting-hint">
            {{ t('modals.sortPinned', { list: (sortPlan.pinned ?? []).join(' / ') }) }}
          </div>
          <div class="setting-hint">{{ t('modals.sortBackup') }}</div>
          <template #footer>
            <AppButton :disabled="sortBusy" @click="sortPlan = null">{{ t('modals.cancel') }}</AppButton>
            <AppButton variant="primary" :disabled="sortBusy" @click="confirmAutoSort">
              {{ sortBusy ? t('modals.applying') : t('modals.applyOrder') }}
            </AppButton>
          </template>
        </AppDialog>
        <!-- 导出整合包：范围、是否带文件本体，落盘交给主进程 -->
        <AppDialog
          :open="exportPackOpen"
          :title="t('installed.exportPackTitle')"
          :sub="t('installed.exportPackDesc', { n: exportModsOf(exportPackScope).length, size: exportSizeText(exportBytesOf(exportPackScope)) })"
          :busy="exportBusy"
          @close="exportPackOpen = false"
        >
          <div class="export-field">
            <div class="export-label">{{ t('installed.exportScopeLabel') }}</div>
            <n-radio-group v-model:value="exportPackScope" size="small" class="export-range">
              <n-radio value="all">{{ exportScopeLabel('all') }}</n-radio>
              <n-radio value="enabled">{{ exportScopeLabel('enabled') }}</n-radio>
              <n-radio value="picked" :disabled="pickedValid.length === 0">
                {{ exportScopeLabel('picked') }}
              </n-radio>
            </n-radio-group>
          </div>
          <div class="export-field export-switch-row">
            <div class="export-switch-text">
              <div class="export-label">{{ t('installed.exportFiles') }}</div>
              <div class="export-hint">{{ t('installed.exportFilesHint') }}</div>
            </div>
            <AppSwitch :value="exportPackFiles" :disabled="exportBusy" @update:value="(v: boolean) => (exportPackFiles = v)" />
          </div>
          <div class="export-warn">
            <Icon name="alert" :size="13" />
            <span>{{ t('installed.exportWarn') }}</span>
          </div>
          <template #footer>
            <AppButton :disabled="exportBusy" @click="exportPackOpen = false">{{ t('modals.cancel') }}</AppButton>
            <AppButton
              variant="primary"
              :disabled="exportBusy || exportModsOf(exportPackScope).length === 0"
              @click="runExportPack"
            >
              {{ exportBusy ? t('installed.exportBusy') : t('installed.exportRun') }}
            </AppButton>
          </template>
        </AppDialog>
        <!-- 导出表格：CSV，Excel 双击就能打开，列固定、不做自定义 -->
        <AppDialog
          :open="exportTableOpen"
          :title="t('installed.exportTableTitle')"
          :sub="t('installed.exportTableDesc', { n: exportModsOf(exportTableScope).length })"
          :busy="exportBusy"
          @close="exportTableOpen = false"
        >
          <div class="export-field">
            <div class="export-label">{{ t('installed.exportScopeLabel') }}</div>
            <n-radio-group v-model:value="exportTableScope" size="small" class="export-range">
              <n-radio value="all">{{ exportScopeLabel('all') }}</n-radio>
              <n-radio value="enabled">{{ exportScopeLabel('enabled') }}</n-radio>
              <n-radio value="picked" :disabled="pickedValid.length === 0">
                {{ exportScopeLabel('picked') }}
              </n-radio>
            </n-radio-group>
          </div>
          <div class="export-hint export-columns">
            {{ t('installed.exportTableColumns', { list: exportTableHeaders().join(' · ') }) }}
          </div>
          <template #footer>
            <AppButton :disabled="exportBusy" @click="exportTableOpen = false">{{ t('modals.cancel') }}</AppButton>
            <AppButton
              variant="primary"
              :disabled="exportBusy || exportModsOf(exportTableScope).length === 0"
              @click="runExportTable"
            >
              {{ exportBusy ? t('installed.exportBusy') : t('installed.exportRun') }}
            </AppButton>
          </template>
        </AppDialog>
        <!-- 游戏目录不像暗潮的安装目录：确认一次，别等后面打补丁才报错 -->
        <AppDialog
          :open="Boolean(suspectGameDir)"
          :title="t('modals.badGameDirTitle')"
          :sub="t('modals.badGameDirSub')"
          @close="suspectGameDir = null"
        >
          <div class="setting-hint mono">{{ suspectGameDir }}</div>
          <div class="setting-hint">{{ t('modals.badGameDirBody') }}</div>
          <template #footer>
            <AppButton @click="retryPickGameDir">{{ t('modals.badGameDirRetry') }}</AppButton>
            <AppButton variant="primary" @click="confirmSuspectGameDir">
              {{ t('modals.badGameDirAnyway') }}
            </AppButton>
          </template>
        </AppDialog>
        <div v-if="modalOpen" class="modal-mask" @click.self="closeModal">
          <div class="modal wide">
            <div class="modal-head">
              <div>
                <div class="modal-title">{{ t('modals.installTitle') }}</div>
                <div class="modal-sub mono">
                  <template v-if="planning">{{ t('modals.readingArchive') }}</template>
                  <template v-else-if="pending.length === 1">{{ pending[0].archiveName }}</template>
                  <template v-else>{{ t('modals.selectedArchives', { n: pending.length }) }}</template>
                </div>
              </div>
              <div class="spacer"></div>
              <AppButton @click="closeModal">{{ t('modals.close') }}</AppButton>
            </div>
            <div class="modal-body">
              <div v-if="planning" class="empty" style="height: 150px">
                <div class="hint">{{ t('modals.parsing') }}</div>
              </div>
              <!-- 待确认列表（结果现在走右下角通知，不再占弹窗） -->
              <template v-else>
                <div v-if="rejectedFiles.length > 0" class="notice warn">
                  <div v-for="r in rejectedFiles" :key="r.path">· {{ r.reason }}（{{ r.path }}）</div>
                </div>
                <div class="batch">
                  <div
                    v-for="item in pending"
                    :key="item.archivePath"
                    class="batch-row"
                    :class="{ off: !item.chosen && item.kind !== 'modLoader' }"
                  >
                    <n-checkbox
                      v-if="item.kind !== 'modLoader'"
                      size="small"
                      :checked="item.chosen"
                      :disabled="!item.canInstall"
                      @update:checked="(v: boolean) => (item.chosen = v)"
                    />
                    <span v-else class="loader-ic"><Icon name="settings" :size="13" /></span>
                    <div class="grow" style="min-width: 0">
                      <div class="brow-name">
                        <span>{{ item.archiveName }}</span>
                        <span v-if="item.kind === 'folder'" class="folder-chip">{{ t('modals.fromFolder') }}</span>
                        <span v-else-if="item.kind === 'modLoader'" class="folder-chip">{{ t('modals.loaderChip') }}</span>
                      </div>
                      <template v-if="item.kind === 'modLoader'">
                        <div class="dim">{{ t('modals.loaderHint') }}</div>
                        <div v-if="loaderResult?.ok" class="dim">
                          {{ t('modals.loaderDone', { n: loaderResult.written ?? 0, replaced: loaderResult.replaced ?? 0 }) }}
                          <template v-if="loaderResult.keptOrderFile"> · {{ t('modals.loaderKeptOrder') }}</template>
                        </div>
                        <div v-else-if="loaderResult && !loaderResult.ok" class="dim">{{ loaderResult.error }}</div>
                      </template>
                      <template v-else>
                        <div class="f">
                          {{ t('modals.filesLine', { root: item.modRoot, n: item.fileCount, size: fmtBytes(item.totalBytes ?? 0) }) }}
                        </div>
                        <div v-if="!item.hasModFile" class="dim">{{ t('modals.noModFile') }}</div>
                        <div v-else-if="(item.warnings ?? []).length > 0" class="dim">{{ item.warnings?.[0] }}</div>
                      </template>
                    </div>
                    <div v-if="item.kind === 'modLoader'" class="loader-act">
                      <AppButton variant="primary" :loading="loaderBusy" @click="installModLoader(item)">
                        {{ loaderResult?.ok ? t('modals.loaderReinstall') : t('modals.loaderInstall') }}
                      </AppButton>
                      <AppButton v-if="loaderResult?.ok && !modsOn" @click="setModsEnabled(true)">
                        {{ t('modals.loaderPatch') }}
                      </AppButton>
                    </div>
                    <AppBadge :tone="badgeClass(item)" v-else>{{ badgeText(item) }}</AppBadge>
                  </div>
                </div>
                <!-- 只有一个包时把结构摊开看，多个包时列表就够用了 -->
                <template v-if="pending.length === 1">
                  <div class="dlabel" style="margin-top: 14px">{{ t('modals.packStructure') }}</div>
                  <div class="filelist">
                    <div v-for="f in pending[0].sampleFiles" :key="f" class="mono">{{ f }}</div>
                    <div v-if="(pending[0].moreFiles ?? 0) > 0" class="dim">
                      {{ t('modals.moreFiles', { n: pending[0].moreFiles }) }}
                    </div>
                  </div>
                </template>
              </template>
            </div>
            <div class="modal-foot">
              <label v-if="pending.length > 1" class="check">
                <n-checkbox size="small" :checked="allChosen" @update:checked="toggleAll" /> {{ t('modals.selectAll') }}
              </label>
              <label v-if="pending.some((p) => p.kind !== 'modLoader')" class="check"><n-checkbox v-model:checked="addToOrder" size="small" /> {{ t('modals.addToOrder') }}</label>
              <div class="spacer"></div>
              <AppButton size="md" @click="closeModal">{{ t('modals.cancel') }}</AppButton>
              <AppButton size="md" variant="primary" :disabled="chosenCount === 0 || installing" @click="confirmInstall">
                {{ installing ? t('modals.installing') : t('modals.installCount', { n: chosenCount }) }}
              </AppButton>
            </div>
          </div>
        </div>
        <!-- 右下角通知栈：不挡详情面板的操作区（操作已收进「⋯」下拉与右键），也不互相顶掉 -->
        <div class="toasts" :class="[{ 'avoid-detail': view === 'installed' && selectedMod }, 'pos-' + currentToastPos]">
          <div
            v-for="tt in toasts"
            :key="tt.id"
            class="toast"
            :class="tt.type"
            @mouseenter="pauseToast(tt.id)"
            @mouseleave="resumeToast(tt.id)"
          >
            <!-- 状态图标由 CSS 按类型画（勾 / 叹号 / 叉 / i），跟提示色一起表达成功或失败 -->
            <span class="toast-ic" aria-hidden="true"></span>
            <span class="toast-text">
              <template v-for="(seg, si) in toastParts(tt.text)" :key="si">
                <mark v-if="seg.hit" class="toast-hit">{{ seg.text }}</mark>
                <template v-else>{{ seg.text }}</template>
              </template>
            </span>
            <button class="toast-x" :title="t('modals.closeToast')" :aria-label="t('modals.closeToast')" @click="dropToast(tt.id)">×</button>
            <!-- 消失进度条：走完这条就没了，悬停时暂停 -->
            <i class="toast-bar" :style="{ animationDuration: tt.life + 'ms' }" aria-hidden="true"></i>
          </div>
        </div>
        <!-- 行右键菜单：把「打开文件夹 / 打开 N 网 / 复制目录名 / 挪位置 / 卸载」这些
             一次性的动作收进右键，列表右侧那一排按钮就只留最常用的开关。
             带 ▸ 的项按 Windows 习惯「悬停向右弹出」二级菜单：主菜单留在原地，
             子菜单是独立浮层，鼠标斜穿过去那道 2px 的缝不会被判定为离开。 -->
        <div v-if="ctxMenu" class="ctx-mask" @click="closeCtxMenu()" @contextmenu.prevent="closeCtxMenu()">
          <div
            ref="ctxMenuEl"
            class="ctx-menu"
            :style="{ left: ctxMenu.x + 'px', top: ctxMenu.y + 'px' }"
            @click.stop
            @mouseover="onCtxMainHover"
            @mouseleave="scheduleCtxSubClose"
          >
            <div class="ctx-title">{{ displayNameOf(ctxMenu.mod) }}</div>
            <button class="ctx-item" @click="ctxEditMod">{{ t('ctx.edit') }}</button>
            <button class="ctx-item" @click="ctxToggle">
              {{ ctxMenu.mod.enabled ? t('ctx.disable') : t('ctx.enable') }}
            </button>
            <div class="ctx-sep"></div>
            <button
              class="ctx-item has-sub"
              :class="{ active: ctxSub?.kind === 'tag' }"
              data-sub="tag"
              @click.stop="onCtxSubClick('tag', $event)"
            >
              {{ t('ctx.addTag') }} <span class="ctx-more"><Icon name="chevron-right" :size="10" /></span>
            </button>
            <button
              class="ctx-item has-sub"
              :class="{ active: ctxSub?.kind === 'untag' }"
              data-sub="untag"
              :disabled="tagOptionsOf(ctxTargets()).length === 0"
              @click.stop="onCtxSubClick('untag', $event)"
            >
              {{ t('ctx.removeTag') }} <span class="ctx-more"><Icon name="chevron-right" :size="10" /></span>
            </button>
            <div class="ctx-sep"></div>
            <button class="ctx-item" @click="ctxOpenFolder">{{ t('ctx.openFolder') }}</button>
            <button class="ctx-item" :disabled="!modPageId(ctxMenu.mod)" @click="ctxOpenPage">{{ t('ctx.openNexus') }}</button>
            <button class="ctx-item" @click="ctxCopyFolder">{{ t('ctx.copyFolder') }}</button>
            <div class="ctx-sep"></div>
            <button class="ctx-item" @click="ctxMoveTop">{{ t('ctx.moveTop') }}</button>
            <button
              class="ctx-item"
              :disabled="isReservedFolder(ctxMenu.mod.folder)"
              :title="isReservedFolder(ctxMenu.mod.folder) ? t('ctx.reservedTip') : ''"
              @click="ctxMoveBottom"
            >
              {{ t('ctx.moveBottom') }}
            </button>
            <div class="ctx-sep"></div>
            <button class="ctx-item danger" @click="ctxUninstall">{{ t('ctx.uninstall') }}</button>
          </div>
          <!-- 二级菜单：贴触发项右边缘，右边放不下自动翻到左侧；高度超屏时内部滚动 -->
          <div
            v-if="ctxSub"
            class="ctx-menu ctx-sub"
            :style="{
              left: ctxSub.left + 'px',
              top: ctxSub.top + 'px',
              maxHeight: 'calc(100vh - ' + ctxSub.top + 'px - 12px)',
            }"
            @click.stop
            @mouseover="keepCtxSubOpen"
            @mouseleave="scheduleCtxSubClose"
          >
            <template v-if="ctxSub.kind === 'tag'">
              <div class="ctx-title">{{ t('ctx.tagTitle', { n: ctxTargets().length }) }}</div>
              <div class="ctx-scroll">
                <button
                  v-for="tg in allTags"
                  :key="tg.name"
                  class="ctx-item"
                  :disabled="ctxTargets().every((f) => (modTags[f] ?? []).some((x) => x.toLowerCase() === tg.name.toLowerCase()))"
                  @click="ctxApplyTag(tg.name)"
                >
                  {{ tg.name }} <span class="ctx-dim">{{ tg.count }}</span>
                </button>
                <div v-if="allTags.length === 0" class="ctx-tip">{{ t('ctx.emptyTags') }}</div>
              </div>
              <div class="ctx-sep"></div>
              <div v-if="ctxNewTagEditing" class="ctx-newtag">
                <input
                  ref="ctxNewTagInput"
                  v-model="ctxNewTagDraft"
                  class="ctx-newtag-input"
                  :placeholder="t('ctx.newTagPh')"
                  @keydown.enter.prevent="commitCtxNewTag"
                  @keydown.esc.prevent="cancelCtxNewTag"
                />
              </div>
              <button v-else class="ctx-item" @click="beginCtxNewTag">{{ t('ctx.newTag') }}</button>
              <button class="ctx-item" @click="ctxNewTag">{{ t('ctx.manageTags') }}</button>
            </template>
            <template v-else>
              <div class="ctx-title">{{ t('ctx.untagTitle', { n: ctxTargets().length }) }}</div>
              <div class="ctx-scroll">
                <button v-for="tg in ctxTagOptions" :key="tg.value" class="ctx-item" @click="ctxRemoveTag(tg.value)">
                  {{ tg.label }}
                </button>
                <div v-if="ctxTagOptions.length === 0" class="ctx-tip">{{ t('ctx.noTags') }}</div>
              </div>
              <div class="ctx-sep"></div>
              <button class="ctx-item danger" :disabled="ctxTagOptions.length === 0" @click="ctxClearTags">
                {{ t('ctx.clearTags') }}
              </button>
            </template>
          </div>
        </div>
        <!-- 拖拽提示：pointer-events 必须关掉，否则 drop 事件落在遮罩上而不是窗口 -->
        <div v-if="dragging" class="drop-mask">
          <div class="drop-box">
            <div class="drop-ic"><Icon name="package" :size="30" /></div>
            <div class="drop-title">{{ t('drop.title') }}</div>
            <div class="drop-sub">{{ t('drop.sub') }}</div>
          </div>
        </div>
        <!-- 封面大图：点图切换适应/原尺寸，Esc 或点背景关闭。
             Teleport 到 body 并压在弹窗（z-index 2000）之上，候选弹窗里点图标放大时才不会被弹窗盖住 -->
        <Teleport to="body">
          <Transition name="lightbox">
            <div v-if="lightboxSrc" class="lightbox" @click.self="closeLightbox">
              <img
                ref="lightboxImgEl"
                :src="lightboxSrc"
                :class="{ fit: lightboxFit }"
                alt=""
                @click="lightboxFit = !lightboxFit"
              />
            <div class="lightbox-bar">
                <span class="lb-name">{{ lightboxLabel || (selectedMod ? displayNameOf(selectedMod) : '') }}</span>
                <span class="lb-hint">{{ lightboxFit ? t('lightbox.zoomIn') : t('lightbox.zoomOut') }} · {{ t('lightbox.esc') }}</span>
                <AppButton @click="closeLightbox">{{ t('modals.close') }}</AppButton>
              </div>
            </div>
          </Transition>
        </Teleport>
      </div>
    </div>
  </div>
  </n-config-provider>
</template>
