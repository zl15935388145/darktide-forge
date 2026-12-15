/**
 * 模组「名称」翻译的前置处理与结果清理。
 *
 * 名字大多是专有名词（Reconnect / True Level），也有一半是标识符写法
 * （kill_tracker / guarantee_weapon_swap / NumericUI）。直接把这些标识符丢给翻译接口，
 * 有道会原样返回，等于白花一次额度。所以先拆词还原成正常英文再翻：
 *   kill_tracker                 → kill tracker
 *   guarantee_weapon_swap        → guarantee weapon swap
 *   NumericUI                    → Numeric UI
 *   LetMePlayHavoc               → Let Me Play Havoc
 */

/** 中日韩统一表意文字：已经含中文的名字不用再翻 */
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
/** 超过 60 字符的多半是作者把一句话塞进了 name，那种交给简介去翻 */
const MAX_NAME_CHARS = 60;
/** 少于 3 个字符（A、UI、v2）翻不出有意义的东西，反而会花一次额度 */
const MIN_NAME_CHARS = 3;
/** 纯大写短缩写（DMF、DML、AML、UI）：翻译接口只会原样返回 */
const ACRONYM_LIKE = /^[A-Z0-9]{2,5}$/;

/**
 * 把标识符还原成正常英文，作为真正发给翻译接口的文本。
 *
 * 三步都是必要的：
 * 1. 下划线、连字符是作者用来分词的分隔符，换成空格；
 * 2. 小写/数字接大写（aB）拆开，覆盖 NumericUI、GlobalStore 这类驼峰；
 * 3. 连续大写后接小写（UIThing）也要拆，否则会粘成 UIThing 一个词。
 * 注意顺序：先拆驼峰再压缩空白，不然 2、3 步会产生连续空格。
 */
export function toQueryName(name: string | null | undefined): string {
  return (name ?? '')
    .replace(/[_\-]+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 内置词表：机翻明确翻错、或接口根本翻不出来的名字，在这里直接给定译文。
 *
 * 为什么需要它：接口对 "Healthbars"、"dmf" 这类词会原样返回（拼写不标准、
 * 纯缩写），对 "Curio"、"Auto Mark" 则会翻成离谱的意思（古玩、汽车标志）。
 * 这些名字一旦成了列表主标题，错得比英文还难认，所以宁可用人工给定的译文。
 * 键统一是 toQueryName 之后的小写形式，查表在请求之前，命中就不花额度。
 */
const NAME_GLOSSARY = new Map<string, string>([
  // 接口翻不出来，只能原样返回的
  ['dmf', 'DMF 框架'],
  ['dml', 'DML 加载器'],
  ['healthbars', '生命条'],
  // 机翻明确错的
  ['auto mark', '自动标记'],
  ['curio', '奇物'],
  ['curios', '奇物'],
  ['havoc', '浩劫'],
  ['true level', '真实等级'],
  ['global store', '全局商店'],
  ['kill tracker', '击杀追踪器'],
  ['guarantee weapon swap', '武器快速切换'],
  ['guarantee ability activation', '技能快速激活'],
  ['guarantee special action', '特殊动作快速触发'],
  ['instant character change', '即时角色切换'],
  ['let me play havoc', '让我来玩浩劫'],
  ['numeric ui', '数值界面'],
  ['item sorting', '物品排序'],
  ['a la mode', '武器状态配色'],
  // 逐条对照实际模组名修正的（括号里是机翻给的原结果）
  ['accurate curio names', '准确的奇物名称'], // 准确的古玩名称
  ['share talents', '共享天赋'], // 分享才能
  ['specials tracker', '特殊敌人追踪'], // 特价追踪
  ['havoc headcount', '浩劫人数'], // 破坏员工
  ['talent ui', '天赋界面'], // 人才洋葱
  ['markers improved all in one', '标记增强合集'], // 所有的标记都提高了
  ['red weapons at home', '替代版红色武器'], // 国内的红色武器
  ['modular menu buttons', '模组化菜单按钮'], // 模块化菜单按钮
  ['clear smoke', '清除烟雾'], // 清晰的烟
  ['quick look card', '快速查看卡片'], // 快速浏览卡
  ['ui throttle', '界面节流'], // UI节流
  ['ime enable', '启用输入法'], // 输入法设置启用
  ['toggle alt fire', '切换备用开火'], // 机翻会变成「ctrl + Alt + Fire」，退化成快捷键
  ['filter trash', '过滤垃圾'],
  ['modding tools', '改装工具'],
  ['multi bind', '多键绑定'],
]);

/** 查内置词表，命中返回给定译文，否则 null（交给翻译接口） */
export function glossaryName(name: string | null | undefined): string | null {
  return NAME_GLOSSARY.get(toQueryName(name).toLowerCase()) ?? null;
}

/**
 * 这个名字值不值得花一次翻译额度。
 * 判据基于原名（不基于拆分后的文本），因为拆分会把 DMF 这种缩写也变长，
 * 而缩写本来就翻不出东西。
 */
export function shouldTranslateName(name: string | null | undefined): boolean {
  const text = (name ?? '').trim();
  if (text.length < MIN_NAME_CHARS || text.length > MAX_NAME_CHARS) return false;
  if (CJK.test(text)) return false; // 作者本来就写了中文
  if (!/[A-Za-z]/.test(text)) return false; // 纯数字、纯符号
  if (ACRONYM_LIKE.test(text)) return false; // DMF / DML / UI 这类缩写，翻也是原样返回
  // 只剩标点和单字母（如 "v2.1"）也没必要翻
  if (!/[A-Za-z]{2,}/.test(text)) return false;
  return true;
}

/**
 * 清理有道返回的译文，不能用就返回 null（界面回退到英文原名）。
 *
 * 见到的脏数据有三类：把查询原样返回、外面套了引号或加了句号、
 * 把专有名词当句子解释出一长串。这三类都当失败处理。
 */
export function tidyNameTranslation(
  original: string | null | undefined,
  translated: string | null | undefined,
): string | null {
  const src = (original ?? '').trim();
  let out = (translated ?? '').trim();
  if (!src || !out) return null;

  // 去掉包裹用的引号、书名号和结尾的句读 —— 名字后面挂个「。」很难看。
  // 要反复剥：`“重新连接”。` 这种是「引号 + 句号」两层，剥一轮只会掉句号，引号还留着。
  let prev = '';
  while (out && out !== prev) {
    prev = out;
    out = out
      .replace(/^[「『“"'《【\[（(]+/, '')
      .replace(/[」』”"'》】\]）)]+$/, '')
      .replace(/[。.、,，;；:：!！?？]+$/, '')
      .trim();
  }
  if (!out) return null;

  // 原样返回 = 没翻出来
  if (out.toLowerCase() === src.toLowerCase()) return null;

  // 译文里一个汉字都没有，说明只是换了个拉丁写法（人名音译那种），对中文读者没用
  if (!CJK.test(out)) return null;

  // 长度失控 = 模型把名字当句子解释了，这种宁可不显示
  if (out.length > Math.max(20, src.length * 4)) return null;

  return out;
}