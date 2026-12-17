/**
 * 领域模型：这里的字段是所有页面共用的口径。
 * 改动前先确认扫盘、顺序文件、Nexus 元数据三处能同时对上，否则界面会出现「有版本号但没安装时间」这类半截数据。
 */

/** 作者在 .mod 里声明的依赖关系（AML 约定，DML 自己不读） */
export interface ModDependency {
  /** 硬依赖：缺失或被禁用时，AML 会跳过这个模组 */
  requires: string[];
  /** 排序要求：希望排在这些人后面 */
  loadAfter: string[];
  /** 排序要求：希望排在这些人前面 */
  loadBefore: string[];
}

/** mods/ 目录里真实存在的一个模组目录 */
export interface InstalledMod {
  /** 目录名，等于 mod_load_order.txt 里写的那一串 */
  folder: string;
  path: string;
  /** 展示名：优先取 info.json 的 name，其次 .mod 里声明的 name，都没有就用目录名 */
  name: string;
  /**
   * name 是从哪来的。界面本身不用它，但「用 N 网信息补全」要靠它判断：
   * folder 说明作者压根没写名字（拿目录名顶的），这时候 N 网的名字才算更准。
   */
  nameSource?: 'info' | 'mod' | 'folder';
  version: string | null;
  author: string | null;
  /** info.json 里的简介；作者没写就是 null，界面显示占位而不是空白 */
  description: string | null;
  /** info.json 里的主页，多半是 N 网的 mod 页；只收 http/https，别的协议当没有 */
  homepage: string | null;
  /** 目录下 .mod 文件是否存在，缺它基本等于这个目录不是合法模组 */
  hasModFile: boolean;
  fileCount: number;
  bytes: number;
  /** 是否登记在 mod_load_order.txt 且未被 -- 注释 */
  enabled: boolean;
  /** 在顺序文件里的位次，从 1 开始；未登记为 null */
  orderIndex: number | null;
  /** .mod 里声明的依赖；没写就是三个空数组 */
  requires: string[];
  loadAfter: string[];
  loadBefore: string[];
  /**
   * 哪些字段是用户手填的（name / version / author / description）。
   * 界面据此在版本后面标「手填」，避免把用户填的当成作者写的。
   */
  overridden?: string[];
  /**
   * 被手填盖住的那几个字段的原值（作者 info.json / .mod 里写的）。
   * 编辑弹窗要摆「原名：xxx」给用户对照，否则改完就再也看不到原来叫什么了。
   */
  origin?: { name?: string | null; version?: string | null; author?: string | null; description?: string | null };
  /**
   * 哪些字段是拿 N 网（用户在详情里最后填的那个链接）的详情补上来的。
   * 只在本地缺这一项时才会出现，界面标个「N 网」让用户知道出处，不冒充作者原文。
   */
  fromNet?: string[];
}

export type OrderLineKind = 'blank' | 'comment' | 'mod';

/** 顺序文件的一行，raw 保留原始文本，写回时未改动的行必须逐字节不变 */
export interface OrderEntry {
  line: number;
  raw: string;
  kind: OrderLineKind;
  /** 仅 kind === 'mod' 时有意义；去掉 -- 前缀后的目录名 */
  name: string;
  enabled: boolean;
  /**
   * 原行 `--` 与名字之间的空白。Servo 把这批禁用行写成 `-- Healthbars`（带空格），
   * 写回时必须照原样复现，否则用户看到的是自己的文件被别人重排过。
   */
  pad?: string;
}

export type IssueLevel = 'error' | 'warn';

export interface OrderIssue {
  level: IssueLevel;
  /** 机器可读的类别，界面按它决定图标与修复动作 */
  code:
    | 'duplicate'
    | 'missing-folder'
    | 'unlisted-folder'
    | 'reserved-folder'
    | 'order-violation';
  message: string;
  /** 涉及的模组目录名，界面用它定位到具体行 */
  name: string;
  line?: number;
  /** duplicate 时那条重复项最早出现的行号，界面按语言重拼文案用 */
  firstLine?: number;
  /** order-violation 时指向那个该排在前面的依赖，界面的「上移依赖」按钮要用它 */
  dep?: string;
}

/** 依赖体检的一条结果。mod 是「谁的问题」，dep 是涉及的依赖 */
export interface DepProblem {
  level: IssueLevel;
  code:
    | 'missing-require'
    | 'disabled-require'
    | 'order-violation'
    | 'load-after-missing'
    | 'require-cycle';
  mod: string;
  dep: string;
  message: string;
}