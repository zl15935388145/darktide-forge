/**
 * 加载顺序的唯一移动算法。
 *
 * 为什么单独拎出来：拖拽、行内 ↑↓、菜单里的置顶/置底、移动到某个模组上下方，
 * 四个入口以前各算各的（有的是「插到谁前面」，有的是「插到第几号位」），
 * 多选搬一组的时候经常差一位，或者把组内相对顺序打乱。
 *
 * 这里的约定：
 * 1. ID 就是模组目录名（等于顺序文件里那一行的名字），大小写按 Windows 习惯忽略，
 *    但输出一律用列表里原本的写法 —— 写回文件不能改用户的大小写。
 * 2. 移动组永远按「原列表里的先后」排列，非连续选中也一样。
 * 3. 不碰任何索引：调用方给的是目标 ID，位置由这里算。
 * 4. 返回全新数组，校验过长度和元素集合，不合格就不返回新顺序。
 */

export type MovePosition = 'before' | 'after' | 'start' | 'end';

export const MOVE_POSITIONS: readonly MovePosition[] = ['before', 'after', 'start', 'end'];

export function isMovePosition(value: unknown): value is MovePosition {
  return typeof value === 'string' && (MOVE_POSITIONS as readonly string[]).includes(value);
}

export interface MoveModsResult {
  /** 新顺序；没有变化时等于原数组的拷贝 */
  order: string[];
  /** 真正被搬动的条目（用列表里的写法，按新顺序里的先后） */
  moved: string[];
  changed: boolean;
  /** 没动的原因，给界面直接显示 */
  reason?: string;
}

function sameOrder(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** 元素集合（含重复计数）一致：防止「插进去两次」或「弄丢一行」这种低级但致命的错 */
function sameMultiset(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const count = new Map<string, number>();
  for (const item of a) count.set(item.toLowerCase(), (count.get(item.toLowerCase()) ?? 0) + 1);
  for (const item of b) {
    const key = item.toLowerCase();
    const left = count.get(key) ?? 0;
    if (left <= 0) return false;
    count.set(key, left - 1);
  }
  return true;
}

/**
 * 把 movingIds 这一组挪到 targetId 的上方 / 下方 / 列表最前 / 最后。
 *
 * 边界情况都返回 changed:false 加一句 reason，调用方不用自己猜：
 * 空列表、空选择、目标不存在、目标在移动组里、整份列表都在移动组里、本来就在那个位置。
 */
export function moveMods(
  current: string[],
  movingIds: string[],
  targetId: string | null,
  position: MovePosition,
): MoveModsResult {
  const base = Array.isArray(current) ? [...current] : [];
  if (base.length === 0) return { order: base, moved: [], changed: false, reason: '加载顺序是空的' };
  if (!Array.isArray(movingIds) || movingIds.length === 0) {
    return { order: base, moved: [], changed: false, reason: '没有要移动的模组' };
  }

  const wanted = new Set(
    movingIds.filter((id): id is string => typeof id === 'string' && id.trim() !== '').map((id) => id.toLowerCase()),
  );
  if (wanted.size === 0) return { order: base, moved: [], changed: false, reason: '没有要移动的模组' };

  // 移动组按原列表顺序取（第 3 步）：非连续选中项的相对顺序因此天然保持不变
  const moving = base.filter((name) => wanted.has(name.toLowerCase()));
  if (moving.length === 0) {
    return { order: base, moved: [], changed: false, reason: '要移动的模组不在加载顺序里' };
  }
  if (moving.length === base.length) {
    return { order: base, moved: moving, changed: false, reason: '整份加载顺序都在移动组里，没有可插入的位置' };
  }

  const rest = base.filter((name) => !wanted.has(name.toLowerCase()));

  let insertAt: number;
  if (position === 'start') {
    insertAt = 0;
  } else if (position === 'end') {
    insertAt = rest.length;
  } else {
    if (!targetId || typeof targetId !== 'string') {
      return { order: base, moved: moving, changed: false, reason: '没有指定要插到哪个模组旁边' };
    }
    const key = targetId.toLowerCase();
    if (wanted.has(key)) {
      // 插到自己人身上等于原地不动，但界面上是一次「失败」，需要明确说出来
      return { order: base, moved: moving, changed: false, reason: '目标是移动组里的模组，不能插到自己的组里' };
    }
    const at = rest.findIndex((name) => name.toLowerCase() === key);
    if (at < 0) {
      return { order: base, moved: moving, changed: false, reason: `目标模组 ${targetId} 不在加载顺序里` };
    }
    insertAt = position === 'after' ? at + 1 : at;
  }

  const next = [...rest.slice(0, insertAt), ...moving, ...rest.slice(insertAt)];

  // 第 7 步：校验。数量或元素集合对不上就整单作废，宁可不动也不能写坏顺序文件
  if (!sameMultiset(base, next)) {
    return { order: base, moved: moving, changed: false, reason: '排序结果和原列表对不上，已放弃这次移动' };
  }
  if (sameOrder(base, next)) {
    return { order: base, moved: moving, changed: false, reason: '已经在这个位置了' };
  }
  return { order: next, moved: moving, changed: true };
}

/**
 * 拖拽落点 → moveMods 的参数。
 *
 * 界面上「落在某行上半边」是 before，「下半边」是 after，落到底部空白是 end。
 * 单独写一个是因为这两个值经常要一起传，散在各处容易写反。
 */
export function dropToMove(
  current: string[],
  movingIds: string[],
  dropRowId: string | null,
  side: 'top' | 'bottom',
): MoveModsResult {
  if (!dropRowId) return moveMods(current, movingIds, null, 'end');
  return moveMods(current, movingIds, dropRowId, side === 'top' ? 'before' : 'after');
}