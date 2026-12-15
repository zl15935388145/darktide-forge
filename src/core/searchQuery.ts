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