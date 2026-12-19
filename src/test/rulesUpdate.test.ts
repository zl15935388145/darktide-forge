import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_RULES_UPDATE_STATE,
  RULES_AUTO_CHECK_INTERVAL_MS,
  RULES_UPSTREAM_RAW_URL,
  fetchUpstreamRules,
  gameStampOf,
  isNewerRulesVersion,
  isRulesUpdateDue,
  parseRulesUpdateState,
  readTextWithLimit,
  usableRulesCount,
  type RulesUpdateState,
} from '../core/rulesUpdate.ts';

const SAMPLE = {
  version: '4.4.0',
  obsolete_mods: ['old_mod'],
  mandatory_order: ['Reconnect'],
  load_order: [{ before: 'A', after: ['B'] }],
  incompatible_pairs: [{ mod1: 'X', mod2: 'Y' }],
  dependencies: [{ required: 'base_dep', dependents: ['UserMod'] }],
};

function mockResponse(status: number, body = '', headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: async () => body,
  } as unknown as Response;
}

function stateOf(patch: Partial<RulesUpdateState>): RulesUpdateState {
  return { ...EMPTY_RULES_UPDATE_STATE, ...patch };
}

test('版本比较：按数字段比较，没导入或本地 version=0 视为需要更新', () => {
  assert.equal(isNewerRulesVersion('4.3.0', ''), true);
  assert.equal(isNewerRulesVersion('4.3.0', '0'), true);
  assert.equal(isNewerRulesVersion('4.3.0', '4.3.0'), false);
  assert.equal(isNewerRulesVersion('4.3.1', '4.3.0'), true);
  assert.equal(isNewerRulesVersion('4.4.0', '4.3.9'), true);
  assert.equal(isNewerRulesVersion('5.0', '4.99.99'), true);
  assert.equal(isNewerRulesVersion('4.3.0', '4.3.1'), false);
  assert.equal(isNewerRulesVersion('v4.10.0', '4.9.0'), true);
  assert.equal(isNewerRulesVersion('', '4.3.0'), false);
  // 非数字版本不崩，仍能比较
  assert.equal(isNewerRulesVersion('2026.12', '2026.11'), true);
});

test('游戏指纹：mtime+size；拿不到 exe 时为空串', () => {
  assert.equal(gameStampOf(null), '');
  assert.equal(gameStampOf({}), '');
  assert.equal(gameStampOf({ mtimeMs: 1700000000123.4, size: 123 }), '1700000000123:123');
  assert.equal(gameStampOf({ mtimeMs: 1700000000123.4 }), '1700000000123:0');
});

test('自动检查时机：首次、满 24h、游戏 exe 变化会触发；手动 force 不受节流', () => {
  const now = 1_800_000_000_000;
  const stamp = '1000:200';

  assert.equal(isRulesUpdateDue(EMPTY_RULES_UPDATE_STATE, stamp, now), true);

  const fresh = stateOf({ lastCheckedAt: now - 1000, gameStamp: stamp });
  assert.equal(isRulesUpdateDue(fresh, stamp, now), false);
  assert.equal(isRulesUpdateDue(fresh, stamp, now, { force: true }), true);

  assert.equal(
    isRulesUpdateDue(fresh, stamp, now - 1000 + RULES_AUTO_CHECK_INTERVAL_MS),
    true,
  );
  assert.equal(
    isRulesUpdateDue(fresh, stamp, now - 1000 + RULES_AUTO_CHECK_INTERVAL_MS - 1),
    false,
  );

  // 游戏 exe 时间戳或大小变了：即使刚检查过也要查
  assert.equal(isRulesUpdateDue(fresh, '2000:200', now), true);
  // 刚设游戏目录（之前没有指纹）也算变化
  assert.equal(isRulesUpdateDue(stateOf({ lastCheckedAt: now - 1000, gameStamp: '' }), stamp, now), true);
  // 两边都没有游戏目录时按 24h，不反复触发
  assert.equal(isRulesUpdateDue(stateOf({ lastCheckedAt: now - 1000, gameStamp: '' }), '', now), false);
});

test('状态文件解析：坏字段回默认值，不抛错', () => {
  assert.deepEqual(parseRulesUpdateState(null), EMPTY_RULES_UPDATE_STATE);
  assert.deepEqual(parseRulesUpdateState([]), EMPTY_RULES_UPDATE_STATE);
  const parsed = parseRulesUpdateState({
    lastCheckedAt: 123,
    etag: 'W/"x"',
    lastModified: 'Sat',
    latestVersion: '4.3.0',
    gameStamp: '1:2',
  });
  assert.deepEqual(parsed, {
    lastCheckedAt: 123,
    etag: 'W/"x"',
    lastModified: 'Sat',
    latestVersion: '4.3.0',
    gameStamp: '1:2',
  });
  const bad = parseRulesUpdateState({ lastCheckedAt: -5, etag: 1, latestVersion: null });
  assert.equal(bad.lastCheckedAt, 0);
  assert.equal(bad.etag, '');
  assert.equal(bad.latestVersion, '');
});

test('usableRulesCount 统计四类实际规则', () => {
  assert.equal(usableRulesCount(SAMPLE as never), 4);
  assert.equal(usableRulesCount({ version: '1', obsolete_mods: [], mandatory_order: [], load_order: [], incompatible_pairs: [], dependencies: [] }), 0);
});

test('拉取上游：带条件请求头，成功返回解析后的规则与 ETag', async () => {
  let seenUrl = '';
  let seenHeaders: Record<string, string> = {};
  const result = await fetchUpstreamRules({
    etag: 'W/"abc"',
    lastModified: 'Sat, 19 Dec 2026 00:00:00 GMT',
    userAgent: 'darktide-forge/0.4.0',
    fetchImpl: (async (url: string, init?: RequestInit) => {
      seenUrl = url;
      seenHeaders = (init?.headers ?? {}) as Record<string, string>;
      return mockResponse(200, JSON.stringify(SAMPLE), {
        etag: 'W/"def"',
        'last-modified': 'Sun, 20 Dec 2026 00:00:00 GMT',
      });
    }) as typeof fetch,
  });
  assert.equal(seenUrl, RULES_UPSTREAM_RAW_URL);
  assert.equal(seenHeaders['If-None-Match'], 'W/"abc"');
  assert.equal(seenHeaders['If-Modified-Since'], 'Sat, 19 Dec 2026 00:00:00 GMT');
  assert.equal(seenHeaders['User-Agent'], 'darktide-forge/0.4.0');
  assert.equal(result.ok, true);
  if (!result.ok || result.notModified) return;
  assert.equal(result.rules.version, '4.4.0');
  assert.equal(result.rules.obsolete_mods[0], 'old_mod');
  assert.equal(result.etag, 'W/"def"');
  assert.equal(result.lastModified, 'Sun, 20 Dec 2026 00:00:00 GMT');
});

test('拉取上游：304 视为成功且不改内容', async () => {
  const result = await fetchUpstreamRules({
    etag: 'W/"abc"',
    fetchImpl: (async () => mockResponse(304)) as typeof fetch,
  });
  assert.deepEqual(result, { ok: true, notModified: true });
});

test('拉取上游：不合法响应全部返回错误，不抛异常', async () => {
  const cases: Array<[string, () => Promise<Response>, RegExp]> = [
    ['网络错误', async () => { throw new Error('boom'); }, /网络请求失败/],
    ['超时', async () => { throw new DOMException('aborted', 'AbortError'); }, /超时/],
    ['HTTP 500', async () => mockResponse(500), /HTTP 500/],
    ['不是 JSON', async () => mockResponse(200, '<html>'), /合法 JSON/],
    ['缺 version', async () => mockResponse(200, JSON.stringify({ obsolete_mods: ['a'] })), /格式不对/],
    ['没有规则', async () => mockResponse(200, JSON.stringify({ version: '4.0.0' })), /没有可用的规则/],
  ];
  for (const [name, fetchImpl, pattern] of cases) {
    const result = await fetchUpstreamRules({ fetchImpl: fetchImpl as typeof fetch });
    assert.equal(result.ok, false, name);
    if (result.ok) continue;
    assert.match(result.message, pattern, name);
  }
});

test('响应体积上限：流式读写按真实字节数截断，没 Content-Length 也拦得住', async () => {
  const stream = (chunks: string[]) =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          controller.close();
        },
      }),
    );
  assert.deepEqual(await readTextWithLimit(stream(['ab', 'cd']), 4), { ok: true, text: 'abcd' });
  assert.deepEqual(await readTextWithLimit(stream(['abc', 'de']), 4), { ok: false });
  // 中文一个字 3 字节：按字符数算 2≤4 会放行，按字节数算 6>4 必须拒绝
  assert.deepEqual(await readTextWithLimit(stream(['你好']), 4), { ok: false });
  // 没有 body 流的 mock（只有 text）时走兜底，同样按 UTF-8 字节数判断
  const mock = (body: string) => ({ body: null, text: async () => body }) as unknown as Response;
  assert.deepEqual(await readTextWithLimit(mock('abcd'), 4), { ok: true, text: 'abcd' });
  assert.deepEqual(await readTextWithLimit(mock('你好'), 4), { ok: false });
});