/**
 * 把「目录名 / 依赖名」洗成能在 N 网搜到东西的关键词。
 *
 * 起因：依赖检查里常见 `guarantee_ability_activation` 这种名字 —— 它只是模组的
 * 文件夹名，N 网的搜索框并不认下划线，把整串丢进去就是零结果；名字里带
 * `'`、`+`、`#`、`&`、括号、点号的（`QIangIQ's Taunts`、`M2.0`）同样会被搜索
 * 引擎当成语法或直接吃掉，也搜不出东西。
 *
 * 所以这里做四件事，顺序不能换：
 * 1. 撇号、引号直接删掉（`QIangIQ's` → `QIangIQs`）—— 换成空格会拆出一个
 *    单独的 `s`，搜索框会把它当成一个单词。
 * 2. 下划线、连字符换成空格 —— 它们是作者用来「断词」的，换成空格正好还原成
 *    人写的标题（`guarantee_ability_activation` → `guarantee ability activation`）。
 * 3. 剩下的非字母、非数字、非空白字符一律丢成空格 —— 标点对搜索没有帮助，留着
 *    只会让引擎解析失败。
 * 4. 连续空格压成一个，首尾去掉。
 *
 * 洗完如果变空了（名字整串都是符号，比如 `+++`），退回原始文本：
 * 搜一个奇怪的关键词，总比点了按钮什么都不发生要好。
 */

/** 关键词上限：N 网搜索框塞太长也没意义，顺手防一下超长目录名 */
const MAX_KEYWORD = 80;

export interface SearchQuery {
  /** 真正拿去搜的关键词 */
  keyword: string;
  /** 原始输入（去掉首尾空白后） */
  raw: string;
  /** 是否清洗过 —— 界面据此决定要不要提示用户「这个名字我换了个搜法」 */
  changed: boolean;
}

export function toSearchQuery(input: string): SearchQuery {
  const raw = typeof input === 'string' ? input.trim().slice(0, MAX_KEYWORD) : '';
  if (!raw) return { keyword: '', raw: '', changed: false };

  const spaced = raw
    // 1. 撇号、引号直接吃掉而不是换成空格：`QIangIQ's` 要变成 `QIangIQs`，
    //    换成空格会拆成 `QIangIQ s`，搜索框会把那个 s 当成一个单词
    .replace(/['\u2018\u2019\u0060\u00b4"]/g, '')
    // 2. 断词符 → 空格。连字符放在下划线后面一起处理，`foo-bar` 与 `foo_bar` 同理
    .replace(/[_\-\u2010-\u2015]+/g, ' ')
    // 3. 其余标点 → 空格。\p{L} 是字母（含中文），\p{N} 是数字，两者都留
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    // 4. 收空格
    .replace(/\s+/g, ' ')
    .trim();

  if (!spaced) return { keyword: raw, raw, changed: false };
  return { keyword: spaced, raw, changed: spaced !== raw };
}

/**
 * 拆驼峰：`InventoryInspect` → `Inventory Inspect`，`DTKitPatch` → `DT Kit Patch`。
 *
 * 起因（issue #2）：作者给模组起名常常是驼峰（`InventoryInspect`、`ShowMeNumbers`），
 * 而 N 网的搜索是按词匹配的 —— 整串驼峰丢进去是零结果，拆成两个词才搜得到。
 * 下划线、连字符在 toSearchQuery 里已经处理，只有驼峰没拆。
 *
 * 两条规则缺一不可：
 * 1. 小写或数字后面跟大写（`yI` / `1A`）→ 中间加空格；
 * 2. 连续大写后面接「大写+小写」（`DTKit` 里 `T` 后面是 `Kit`）→ 在最后一个大写前断开，
 *    否则 `DTKitPatch` 只会拆成 `DTKit Patch`，`DTKit` 仍然是个生词。
 */
export function splitCamelWords(input: string): string {
  return input
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2');
}

/**
 * 原词搜不到时要不要再试一次的备用关键词。
 *
 * 只在「原词零结果」时才用（见 main 里的自动关联）：先按用户/作者的写法搜，
 * 搜不到再拆驼峰 —— 顺序反过来会让本来能命中的名字多绕一趟，也更容易搜出一堆同名。
 * 拆完和原来一样（没有驼峰、或者拆了还是空）就返回空串，表示没必要重试。
 */
export function camelFallbackKeyword(input: string): string {
  const base = toSearchQuery(input).keyword;
  if (!base) return '';
  const split = toSearchQuery(splitCamelWords(base)).keyword;
  return split && split !== base ? split : '';
}

/**
 * 备用关键词的「候选列表」，按优先级排。
 *
 * 拆驼峰在少数名字上有两种合理解读，光给一种会拆出一个没用的词：
 * `FXlimiter` 按「连续大写后接大写+小写」的规则会拆成 `F Xlimiter` —— 第一个词只有
 * 一个字母，N 网上基本搜不到；正确的读法是 `FX limiter`（`FX` 是缩写，不该拆开）。
 *
 * 所以这里给两个候选：先按原规则拆，再把「首词只有一个大写字母 + 次词首字母大写」
 * 那两个字母合成缩写（`F Xlimiter` → `FX limiter`）。调用方按顺序试，命中第一个非零结果就停，
 * 每个模组最多多花一次搜索。
 */
export function camelFallbackKeywords(input: string): string[] {
  const base = toSearchQuery(input).keyword;
  if (!base) return [];
  const out: string[] = [];
  const primary = toSearchQuery(splitCamelWords(base)).keyword;
  if (primary && primary !== base) out.push(primary);
  // 首词单字母 + 次词「大写开头 + 小写」：`F Xlimiter` 这种明显拆错了，换成 `FX limiter`
  const merged = primary.replace(/^(\p{Lu}) (\p{Lu})(\p{Ll})/u, '$1$2 $3');
  const alt = toSearchQuery(merged).keyword;
  if (alt && alt !== base && !out.includes(alt)) out.push(alt);
  return out;
}