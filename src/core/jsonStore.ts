/**
 * 轻量级带内存缓存的 JSON 文件存储封装。
 *
 * 复用 writeFileAtomic（自带按路径串行写锁 + .bak + fsync + rename），
 * 并在 store 内按调用顺序串行化 load / save，避免「旧 load 晚返回把新 save 的缓存盖回去」。
 */
import { readTextFile, writeFileAtomic } from './loadOrder.ts';

export interface JsonStoreOptions<T> {
  /** 返回文件路径（惰性求值，兼容 app.getPath('userData') 在 ready 后才可用） */
  file: () => string;
  /** 文件缺失或解析失败时的默认值工厂（返回新实例，避免浅拷贝污染） */
  fallback: () => T;
  /** 从 JSON.parse 结果做校验/迁移；返回 undefined 则回退 fallback() */
  parse?: (raw: unknown) => T | undefined;
  /** 是否在写入前生成 .bak 备份（默认 true） */
  backup?: boolean;
  /** 序列化缩进空格数（默认 2） */
  space?: number;
  /**
   * 是否缓存读盘结果（默认 true）。
   * 设为 false 时每次 load 都从磁盘读（只串行化并发读写），
   * 适合会频繁读、且不希望在运行期间漏掉外部改动的文件。
   */
  cache?: boolean;
}

export interface JsonStore<T> {
  load(): Promise<T>;
  save(next: T): Promise<void>;
  invalidate(): void;
}

export function createJsonStore<T>(options: JsonStoreOptions<T>): JsonStore<T> {
  const useCache = options.cache !== false;
  let cache: T | null = null;
  /** 每次 invalidate 递增；进行中的读写发现版本变了就不回填缓存 */
  let epoch = 0;
  /** store 级操作队列：load / save 按调用顺序执行，避免读写互相越过 */
  let chain: Promise<void> = Promise.resolve();

  function enqueue<R>(task: () => Promise<R>): Promise<R> {
    const run = chain.then(task, task);
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function readFresh(): Promise<T> {
    const startedEpoch = epoch;
    const raw = await readTextFile(options.file());
    let value: T;
    if (!raw) {
      value = options.fallback();
    } else {
      try {
        const parsed = JSON.parse(raw) as unknown;
        const checked = options.parse ? options.parse(parsed) : (parsed as T);
        value = checked === undefined ? options.fallback() : checked;
      } catch {
        value = options.fallback();
      }
    }
    if (useCache && epoch === startedEpoch) cache = value;
    return value;
  }

  return {
    load(): Promise<T> {
      return enqueue(async () => {
        if (useCache && cache !== null) return cache;
        return readFresh();
      });
    },

    save(next: T): Promise<void> {
      return enqueue(async () => {
        const startedEpoch = epoch;
        await writeFileAtomic(options.file(), JSON.stringify(next, null, options.space ?? 2), {
          backup: options.backup ?? true,
        });
        if (useCache && epoch === startedEpoch) cache = next;
      });
    },

    invalidate(): void {
      cache = null;
      epoch += 1;
    },
  };
}