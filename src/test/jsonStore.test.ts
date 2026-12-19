import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJsonStore } from '../core/jsonStore.ts';
import { writeFileAtomic } from '../core/loadOrder.ts';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'forge-jsonstore-'));
}

test('jsonStore：缺失回退、缓存命中、失效后重新读盘', async () => {
  const dir = await tempDir();
  try {
    const file = join(dir, 'data.json');
    const store = createJsonStore<string[]>({ file: () => file, fallback: () => [] });

    assert.deepEqual(await store.load(), [], '文件不存在时返回 fallback');
    await writeFile(file, JSON.stringify(['外部修改']), 'utf8');
    assert.deepEqual(await store.load(), [], '未失效时读缓存');

    store.invalidate();
    assert.deepEqual(await store.load(), ['外部修改'], 'invalidate 后必须重新读盘');

    await writeFile(file, '{ 坏 JSON', 'utf8');
    store.invalidate();
    assert.deepEqual(await store.load(), [], '解析失败回退 fallback');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('jsonStore：parse 返回 undefined 也回退 fallback', async () => {
  const dir = await tempDir();
  try {
    const file = join(dir, 'flag.json');
    await writeFile(file, JSON.stringify({ enabled: false }), 'utf8');
    const store = createJsonStore<{ enabled: boolean }>({
      file: () => file,
      fallback: () => ({ enabled: false }),
      parse: (raw) => {
        const obj = raw as { enabled?: unknown } | null;
        return obj && obj.enabled === true ? { enabled: true } : undefined;
      },
    });
    assert.deepEqual(await store.load(), { enabled: false });

    await writeFile(file, JSON.stringify({ enabled: true }), 'utf8');
    store.invalidate();
    assert.deepEqual(await store.load(), { enabled: true });

    await writeFile(file, JSON.stringify({ enabled: 'yes' }), 'utf8');
    store.invalidate();
    assert.deepEqual(await store.load(), { enabled: false });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('jsonStore：cache=false 时每次 load 都读盘，但 save 正常落盘', async () => {
  const dir = await tempDir();
  try {
    const file = join(dir, 'pending.json');
    const store = createJsonStore<number[]>({ file: () => file, fallback: () => [], cache: false });

    await writeFile(file, '[1]', 'utf8');
    assert.deepEqual(await store.load(), [1]);

    await writeFile(file, '[2]', 'utf8');
    assert.deepEqual(await store.load(), [2], 'cache=false 不能读到旧缓存');

    await store.save([3]);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), [3]);

    await writeFile(file, '[4]', 'utf8');
    assert.deepEqual(await store.load(), [4]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('jsonStore：load 与 save 并发时按调用顺序串行，不会被旧读取覆盖新缓存', async () => {
  const dir = await tempDir();
  try {
    const file = join(dir, 'race.json');
    await writeFile(file, JSON.stringify({ v: 1 }), 'utf8');
    const store = createJsonStore<{ v: number }>({ file: () => file, fallback: () => ({ v: 0 }) });

    const loadBefore = store.load();
    const saveNext = store.save({ v: 2 });
    const loadAfter = store.load();
    const [before, , after] = await Promise.all([loadBefore, saveNext, loadAfter]);

    assert.deepEqual(before, { v: 1 }, 'save 之前的 load 拿到旧快照');
    assert.deepEqual(after, { v: 2 }, 'save 之后的 load 拿到新值');
    assert.deepEqual(await store.load(), { v: 2 }, '最终缓存不能被旧 load 覆盖');
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { v: 2 });

    // 缓存已有值时，save 之后发起的 load 也必须等保存完成，不能直接返回旧缓存
    await store.save({ v: 3 });
    const saveFour = store.save({ v: 4 });
    const loadDuringSave = store.load();
    const [, during] = await Promise.all([saveFour, loadDuringSave]);
    assert.deepEqual(during, { v: 4 }, '缓存命中也不能越过尚未完成的保存');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('jsonStore / writeFileAtomic：同一路径并发写按顺序串行，不留临时文件', async () => {
  const dir = await tempDir();
  try {
    const file = join(dir, 'target.json');
    const writes = Array.from({ length: 12 }, (_, i) => ({ i }));
    await Promise.all(writes.map((value) => writeFileAtomic(file, JSON.stringify(value))));

    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { i: 11 }, '最后一次写入应是最终内容');
    const names = await readdir(dir);
    assert.ok(!names.some((name) => name.endsWith('.tmp')), '不应留下 .tmp 临时文件');
    assert.ok(names.includes('target.json.bak'), '写入前应生成 .bak 备份');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});