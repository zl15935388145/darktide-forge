import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CACHE_CLEANUP_KINDS, cacheFileNames, normalizeCacheCleanupKinds } from '../core/cacheCleanup.ts';

test('缓存清理类型只接受白名单并保持固定顺序', () => {
  assert.deepEqual(normalizeCacheCleanupKinds(['logs', 'translation', 'bogus', 'translation', 3, null]), [
    'translation',
    'logs',
  ]);
  assert.deepEqual(normalizeCacheCleanupKinds('translation'), []);
  assert.deepEqual(normalizeCacheCleanupKinds(undefined), []);
  assert.deepEqual(normalizeCacheCleanupKinds([...CACHE_CLEANUP_KINDS].reverse()), [...CACHE_CLEANUP_KINDS]);
});

test('缓存文件清单只包含固定的缓存文件，不碰用户数据', () => {
  const protectedNames = new Set([
    'settings.json',
    'secrets.bin',
    'mod-links.json',
    'mod-overrides.json',
    'mod-tags.json',
    'tag-groups.json',
    'community-rules.json',
    'rules-update-state.json',
    'mod-db.json',
    'pending-nxm.json',
  ]);
  const all = CACHE_CLEANUP_KINDS.filter((kind) => kind !== 'logs').flatMap((kind) =>
    cacheFileNames(kind as Exclude<(typeof CACHE_CLEANUP_KINDS)[number], 'logs'>),
  );
  assert.ok(all.length > 0);
  for (const name of all) {
    assert.ok(!protectedNames.has(name), `${name} 是用户数据，不该被清缓存删掉`);
    assert.ok(!/[\\/]/.test(name), `${name} 不能带路径分隔符`);
    assert.ok(name.startsWith('translate-') || name.startsWith('cover-') || name.startsWith('nexus-') || name.startsWith('update-') || name.startsWith('auto-link-') || name.startsWith('pick-cover-'), `${name} 不在预期前缀里`);
  }
});