/**
 * 离线翻译：常量与译文后处理。
 *
 * 为什么要有离线方案：有道按次计费、必须联网，而这里要翻的东西就是一堆英文短句
 * （模组名、简介、更新说明）。用 transformers.js 在本机 CPU 上跑一个英文→中文的
 * 神经翻译模型，首次把模型下到本地（约 114 MB）之后完全离线，不花钱也不上传任何东西。
 *
 * 代价是质量不如云端：长句会冒出「健康棒」这类直译，所以译文要过一道后处理。
 * 本文件刻意只放纯函数与常量，不碰 electron / 文件系统，好在测试里直接引用。
 */

/** 模型：Marian 英中翻译，ONNX 量化版（q8），体积约为原版的四分之一 */
export const OFFLINE_MODEL_ID = 'Xenova/opus-mt-en-zh';

/**
 * 下载源。国内直连 huggingface.co 基本拿不到权重，所以先走镜像；
 * 镜像也失败时才回官方，官方能通的话通常是挂了代理。
 */
export const OFFLINE_REMOTE_HOSTS = ['https://hf-mirror.com', 'https://huggingface.co'];

/** 参考体积：界面上告诉用户「要下多大」，实际大小随 tokenizer 版本略有出入 */
export const OFFLINE_MODEL_BYTES = 114 * 1024 * 1024;

/**
 * 目录里 onnx 文件超过这个大小就当模型下载完整。
 * 用体积而不是文件存在性判断：下载中断会留下几 MB 的残缺文件，那种不能算就绪。
 */
export const OFFLINE_READY_MIN_BYTES = 20 * 1024 * 1024;

export type OfflineState = 'missing' | 'downloading' | 'ready' | 'error';

export interface OfflineStatus {
  state: OfflineState;
  /** 0–100；未知时 -1，界面据此决定显示进度条还是「正在准备」 */
  progress: number;
  /** 模型目录当前占用字节数 */
  bytes: number;
  /** 给人看的一句话（失败原因 / 正在做什么） */
  message: string;
  /** 模型目录绝对路径，「打开目录」用 */
  dir: string;
}

/**
 * 固定术语替换。只收「模型必然翻错、且错得一眼能看出来」的几条，
 * 不做逐词润色 —— 那件事该交给模型，硬改只会让句子更别扭。
 */
const TERM_RULES: Array<[string, string]> = [
  ['健康棒', '血条'],
  ['健康栏', '血条'],
  ['血量棒', '血条'],
  ['生命棒', '血条'],
  ['模组管理器', '模组管理器'],
];

/** 中英混排时，模型习惯用半角标点，中文字符旁边看着很挤 */
const HALF_TO_FULL: Record<string, string> = {
  ',': '，',
  ';': '；',
  ':': '：',
  '!': '！',
  '?': '？',
};

/**
 * 修正离线模型的输出。
 *
 * 只做三件确定的事：
 * 1. 「health bar」被直译成「健康棒」这类，换成玩家看得懂的说法；
 * 2. 原文说的是 mod（模组）时，模型常把「这个模组」写成「这个模式」，改回来。
 *    原文里同时出现 mode（游戏模式）就不动，那种情况下「模式」是对的；
 * 3. 中文句子中间的半角标点换全角，句末的半角句点换句号。
 *
 * 不做的：调词序、改措辞、纠正语义 —— 那些改错了更糟。
 */
export function tidyOfflineTranslation(text: string, source = ''): string {
  let out = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!out) return '';

  for (const [from, to] of TERM_RULES) {
    if (from !== to) out = out.split(from).join(to);
  }

  const src = (source ?? '').toLowerCase();
  if (/\bmods?\b/.test(src) && !/\bmode\b/.test(src)) {
    out = out.replace(/模式/g, '模组');
  }

  // 模型爱在中文中间与标点旁边加空格：「重新 连接」「模组 。」「。 每」都不该有。
  // 分两条是因为方向不同：一条管「汉字 空格 X」，一条管「中文标点 空格 汉字」。
  out = out.replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff。，、；：！？])/g, '$1$2');
  out = out.replace(/([。，、；：！？])\s+(?=[\u4e00-\u9fff])/g, '$1');

  // 半角标点前面常带一个空格（"敌人, 标记"），先去空格再换全角，否则会留下「敌人 ，」
  out = out.replace(/\s+([,;:!?])/g, '$1');
  // 标点后面也常跟一个空格，换全角时一起吞掉（「敌人, 标记」→「敌人，标记」）
  out = out.replace(/([,;:!?])\s*(?=[\u4e00-\u9fff])/g, (_m, p: string) => HALF_TO_FULL[p] ?? p);
  // 句末句点：后面是中文（中间允许空格）或已经到结尾才算，避免把 1.5 / v2.0 里的点换掉
  out = out.replace(/\.\s*(?=[\u4e00-\u9fff]|$)/g, (m, offset: number) => {
    const before = out[offset - 1] ?? '';
    return /\d/.test(before) ? m : '。';
  });

  return out.trim();
}

/** 给界面用的一句话状态 */
export function offlineStateText(status: OfflineStatus): string {
  switch (status.state) {
    case 'ready':
      return `已就绪 · ${formatMb(status.bytes)} · 本机 CPU 翻译`;
    case 'downloading':
      return status.progress >= 0 ? `正在下载 ${status.progress}%` : '正在准备模型…';
    case 'error':
      return status.message || '模型加载失败';
    default:
      return `还没下载 · 约 ${formatMb(OFFLINE_MODEL_BYTES)}`;
  }
}

/** 字节数转 MB，保留一位小数（1.2 MB / 114 MB） */
export function formatMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 100 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}