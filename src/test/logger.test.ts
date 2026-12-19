/**
 * 日志器与脱敏的测试。
 *
 * 这两件事出了 bug 的后果都很讨厌：脱敏漏了会把用户的 API Key 泄露到日志里，
 * 而日志写不出来意味着用户报障时你手里什么都没有。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger, redact } from '../main/logger.ts';

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'dtf-log-'));
}

test('脱敏：N 网三段式 key 整段变 ***', () => {
  // 这里只能是假 key：真 key 写进测试等于把它提交进仓库
  const key = 'dGVzdC1rZXktMDAx--bWlkZGxlLXNlZw--dGFpbC1zZWdtZW50';
  const out = redact(`请求头 apikey: ${key}`);
  assert.equal(out.includes('dGVzdC1rZXktMDAx'), false, '第一段不能留');
  assert.equal(out.includes('bWlkZGxlLXNlZw'), false, '中间段不能留');
  assert.equal(out.includes('dGFpbC1zZWdtZW50'), false, '尾段不能留');
  // 两步脱敏会叠加（三段式先变 ***key***，再被字段规则盖成 ***），只要原文不剩就行
  assert.match(out, /\*\*\*/);
});

test('脱敏：字段写法都盖掉，普通句子不动', () => {
  assert.equal(redact('{"apiKey":"abcdef123456"}').includes('abcdef123456'), false);
  assert.equal(redact('?apikey=zzzzzzzzzz').includes('zzzzzzzzzz'), false);
  assert.equal(redact('{"appSecret":"UTZOL3rrmwMBKXVr"}').includes('UTZOL3rrmw'), false);
  assert.equal(redact('token=abcdefghijkl').includes('abcdefghijkl'), false);
  // 不该误伤的：短串和普通文案
  assert.equal(redact('模组 base 加载完成'), '模组 base 加载完成');
  assert.equal(redact('版本 1.37.0'), '版本 1.37.0');
});

test('日志：写盘带 BOM、跨行折成一行、能读回来', async () => {
  const dir = await tempDir();
  try {
    const logger = new Logger(dir);
    logger.info('安装模组', { folder: 'TrueLevel', files: 12 });
    logger.warn('第一行\n第二行');
    await logger.flush();

    const raw = await readFile(logger.currentFile, 'utf8');
    assert.equal(raw.charCodeAt(0), 0xfeff, '首字节必须是 BOM，否则记事本乱码');
    assert.match(raw, /INFO +安装模组/);
    assert.match(raw, /"folder":"TrueLevel"/);
    // 换行必须被折掉，一条日志占一行，否则 grep 和按行读都会错位
    assert.equal(raw.split('\n').filter((l) => l.trim()).length, 2);
    assert.match(raw, /第一行 第二行/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('日志：recent 只留内存里最近的行，且新的在最后', async () => {
  const dir = await tempDir();
  try {
    const logger = new Logger(dir);
    for (let i = 0; i < 5; i++) logger.info(`第 ${i} 条`);
    const lines = logger.recent(3);
    assert.equal(lines.length, 3);
    assert.match(lines[2].text, /第 4 条/);
    assert.match(lines[0].text, /第 2 条/);
    // 分级要正确落到行上，界面靠它做筛选
    logger.error('炸了');
    assert.equal(logger.recent(1)[0].level, 'error');
    await logger.flush();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('日志：meta 里的 key 也打码，循环引用不炸', async () => {
  const dir = await tempDir();
  try {
    const logger = new Logger(dir);
    const loop: Record<string, unknown> = { name: 'x' };
    loop.self = loop;
    logger.info('带循环', loop);
    logger.info('带 key', { apiKey: 'dGVzdC1rZXktMDAx--bWlkZGxlLXNlZw--dGFpbC1zZWdtZW50' });
    await logger.flush();
    const raw = await readFile(logger.currentFile, 'utf8');
    assert.match(raw, /\[循环\]/);
    assert.equal(raw.includes('dGVzdC1rZXktMDAx'), false, 'meta 里的 key 绝不能落盘');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('日志：readDay 去掉 BOM、丢掉空行', async () => {
  const dir = await tempDir();
  try {
    const logger = new Logger(dir);
    logger.info('甲');
    logger.info('乙');
    await logger.flush();
    const lines = await logger.readDay();
    assert.equal(lines.length, 2);
    assert.equal(lines[0].startsWith('\uFEFF'), false);
    assert.match(lines[1], /乙/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('日志：清空全部历史、丢弃缓冲，之后可重新写入', async () => {
  const dir = await tempDir();
  try {
    const old = join(dir, 'darktide-forge-2020-01-01.log');
    await writeFile(old, '旧日志\n', 'utf8');
    const logger = new Logger(dir);
    logger.info('已落盘');
    await logger.flush();
    logger.info('缓冲里还没落盘');
    const cleared = await logger.clearAll();
    assert.equal(cleared.files, 2, '当天 + 历史两个文件都应删掉');
    assert.ok(cleared.bytes > 0);
    assert.equal((await logger.files()).length, 0);
    assert.equal(logger.recent().length, 0);
    // 清理前没落盘的那条不能随后又被定时器写回来
    logger.info('清理后的新日志');
    await logger.flush();
    const left = await logger.files();
    assert.equal(left.length, 1);
    const raw = await readFile(logger.currentFile, 'utf8');
    assert.equal(raw.charCodeAt(0), 0xfeff);
    assert.match(raw, /清理后的新日志/);
    assert.equal(raw.includes('缓冲里还没落盘'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('日志：清空当天只删当天文件，历史留着', async () => {
  const dir = await tempDir();
  try {
    const old = join(dir, 'darktide-forge-2020-01-01.log');
    await writeFile(old, '旧日志\n', 'utf8');
    const logger = new Logger(dir);
    logger.info('今天的');
    await logger.flush();
    assert.ok((await logger.totalBytes()) > 0);

    await logger.clearToday();
    assert.equal(logger.recent().length, 0, '内存也要清，否则界面上还显示着旧行');
    const left = await logger.files();
    assert.equal(left.length, 1, '只该剩下历史文件');
    assert.equal(left[0].name, 'darktide-forge-2020-01-01.log');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});