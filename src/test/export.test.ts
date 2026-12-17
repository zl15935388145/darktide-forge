import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCsv,
  buildManifest,
  buildPackReadme,
  csvCell,
  manifestJson,
  packFileName,
  stampOf,
  tableFileName,
  type ExportModRow,
} from '../core/export.ts';

function row(patch: Partial<ExportModRow> = {}): ExportModRow {
  return {
    folder: 'Alpha',
    name: 'Alpha',
    version: '1.0.0',
    author: 'someone',
    enabled: true,
    orderIndex: 1,
    bytes: 2048,
    requires: [],
    loadAfter: [],
    nexus: null,
    tags: [],
    ...patch,
  };
}

test('CSV：逗号、引号、换行都要正确转义', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell(' padded '), '" padded "');
  assert.equal(csvCell(12), '12');
  assert.equal(csvCell(null), '');
});

test('CSV：公式注入会被降级成文本', () => {
  assert.equal(csvCell('=cmd|calc'), "'=cmd|calc");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-x'), "'-x");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  // 数字不受影响，负数仍是数字
  assert.equal(csvCell(-3), '-3');
});

test('CSV：带 BOM、CRLF 行尾，行数与表头正确', () => {
  const text = buildCsv(['名称', '作者'], [['Alpha', 'someone'], ['Beta', null]]);
  assert.ok(text.startsWith('\uFEFF'), '要有 BOM，Excel 才不乱码');
  assert.ok(text.includes('\r\n'));
  const lines = text.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
  assert.deepEqual(lines, ['名称,作者', 'Alpha,someone', 'Beta,']);
});

test('清单：只把启用的模组按顺序记进 order，未登记的不进', () => {
  const manifest = buildManifest(
    [
      row({ folder: 'C', orderIndex: 3 }),
      row({ folder: 'A', orderIndex: 1 }),
      row({ folder: 'Off', enabled: false, orderIndex: null }),
      row({ folder: 'NoOrder', orderIndex: null }),
    ],
    { toolVersion: '0.3.0', exportedAt: '2026-12-17T05:00:00.000Z', includeFiles: true },
  );
  assert.deepEqual(manifest.order, ['A', 'C']);
  assert.equal(manifest.modCount, 4);
  assert.equal(manifest.tool, 'darktide-forge');
  assert.equal(manifest.format, 1);
  assert.equal(manifest.includeFiles, true);
});

test('清单 JSON 可被解析回同样内容', () => {
  const manifest = buildManifest([row()], {
    toolVersion: '0.3.0',
    exportedAt: '2026-12-17T05:00:00.000Z',
    includeFiles: false,
  });
  const parsed = JSON.parse(manifestJson(manifest)) as typeof manifest;
  assert.equal(parsed.mods.length, 1);
  assert.equal(parsed.mods[0].folder, 'Alpha');
  assert.equal(parsed.includeFiles, false);
  // 清单是拿去发人的，不能带上导出者本机的游戏路径
  assert.ok(!manifestJson(manifest).includes('gamePath'));
});

test('说明文件：含文件与不含文件两种形态都说清楚', () => {
  const withFiles = buildPackReadme(
    buildManifest([row()], {
      toolVersion: '0.3.0',
      exportedAt: '2026-12-17T05:00:00.000Z',
      includeFiles: true,
    }),
  );
  assert.ok(withFiles.includes('mods/<目录>/...'));
  assert.ok(withFiles.includes('包含模组文件'));

  const noFiles = buildPackReadme(
    buildManifest([row()], {
      toolVersion: '0.3.0',
      exportedAt: '2026-12-17T05:00:00.000Z',
      includeFiles: false,
    }),
  );
  assert.ok(!noFiles.includes('mods/<目录>/...'));
  assert.ok(noFiles.includes('照着 manifest.json'));
});

test('文件名：本地时间、补零、扩展名正确', () => {
  const now = new Date(2026, 0, 5, 7, 9); // 2026-01-05 07:09 本地
  assert.equal(stampOf(now), '20260105-0709');
  assert.equal(packFileName(now), 'darktide-forge-pack-20260105-0709.zip');
  assert.equal(tableFileName(now), 'darktide-forge-mods-20260105-0709.csv');
});