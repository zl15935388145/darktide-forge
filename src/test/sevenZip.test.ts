/**
 * 7z 解包这条路的真机测试：造一个 .7z，再用内置 7za 解回来。
 *
 * 只测「能不能真解开、条目名对不对」，不测 7za 本身的压缩算法 —— 那是它的事。
 * 机器上连内置 7za 都没有时（比如只拷了 src 的干净环境）直接跳过，不制造红。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configureSevenZip, findSevenZip, readEntriesVia7z } from '../core/sevenZip.ts';

const vendorDir = join(process.cwd(), 'vendor', '7z');
const hasVendor = existsSync(join(vendorDir, '7za.exe'));

function packTo7z(exe: string, srcDir: string, outFile: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // a = 添加；-t7z 明确格式；-bd 不显示进度条
    execFile(exe, ['a', '-t7z', '-bd', outFile, join(srcDir, '*')], { windowsHide: true }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function packTo(exe: string, type: string, src: string, outFile: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(exe, ['a', `-t${type}`, '-bd', outFile, src], { windowsHide: true }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

test('7z：内置 7za 能被找到（找不到就跳过）', { skip: !hasVendor }, () => {
  configureSevenZip(vendorDir);
  const tool = findSevenZip('7z');
  assert.ok(tool);
  assert.equal(tool?.origin, 'vendor');
});

test('7z：真打一个包再解回来，条目名与内容都对得上', { skip: !hasVendor }, async () => {
  configureSevenZip(vendorDir);
  const stage = await mkdtemp(join(tmpdir(), 'forge-7ztest-'));
  try {
    const src = join(stage, 'FakeMod');
    await mkdir(join(src, 'scripts'), { recursive: true });
    await writeFile(join(src, 'FakeMod.mod'), 'return { name = "FakeMod" }', 'utf8');
    await writeFile(join(src, 'scripts', 'a.lua'), '-- hello', 'utf8');

    const archive = join(stage, 'FakeMod.7z');
    await packTo7z(join(vendorDir, '7za.exe'), src, archive);

    const read = await readEntriesVia7z(archive, '7z');
    assert.equal(read.ok, true);
    if (!read.ok) return;

    const names = Object.keys(read.entries).sort();
    assert.deepEqual(names, ['FakeMod.mod', 'scripts/a.lua']);
    assert.match(new TextDecoder().decode(read.entries['FakeMod.mod']!), /FakeMod/);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
});

test('7z：rar 不交给内置 7za（standalone 版没有 rar 解码器）', { skip: !hasVendor }, () => {
  configureSevenZip(vendorDir);
  const tool = findSevenZip('rar');
  // 本机装了 7-Zip / WinRAR 时会返回系统工具，那也算对；这里只断言「不是内置 7za」
  assert.notEqual(tool?.origin, 'vendor');
});

test('tar / tar.gz：和 7z 走同一条路，也能真解开', { skip: !hasVendor }, async () => {
  configureSevenZip(vendorDir);
  const stage = await mkdtemp(join(tmpdir(), 'forge-tartest-'));
  try {
    const src = join(stage, 'src');
    await mkdir(src, { recursive: true });
    await writeFile(join(src, 'TarMod.mod'), 'return {}', 'utf8');
    await writeFile(join(src, 'readme.txt'), 'hi', 'utf8');

    const exe = join(vendorDir, '7za.exe');
    const tarFile = join(stage, 'TarMod.tar');
    await packTo(exe, 'tar', join(src, '*'), tarFile);

    const asTar = await readEntriesVia7z(tarFile, 'tar');
    assert.equal(asTar.ok, true);
    if (asTar.ok) assert.deepEqual(Object.keys(asTar.entries).sort(), ['TarMod.mod', 'readme.txt']);

    // tar.gz 是「单文件 gzip」，7za 一步解到底，不需要先解 gz 再解 tar
    const gzFile = join(stage, 'TarMod.tar.gz');
    await packTo(exe, 'gzip', tarFile, gzFile);
    const asGz = await readEntriesVia7z(gzFile, 'tar');
    assert.equal(asGz.ok, true);
    if (asGz.ok) assert.deepEqual(Object.keys(asGz.entries).sort(), ['TarMod.mod', 'readme.txt']);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
});