import assert from 'node:assert/strict';
import test from 'node:test';
import {
  downloadLinkUrl,
  fileNameFromDisposition,
  isPremiumOnly,
  modFilePageUrl,
  parseNexusArchiveName,
  pickDownloadUri,
  safeArchiveName,
} from '../core/download.ts';

test('直链请求：带上 nxm 给的 key 与 expires', () => {
  const url = downloadLinkUrl(1268, 51234, 'abc', 1765600000);
  assert.equal(url, 'https://api.nexusmods.com/v1/games/warhammer40kdarktide/mods/1268/files/51234/download_link.json?key=abc&expires=1765600000');
});

test('直链请求：没有 key 时不带空参数', () => {
  const url = downloadLinkUrl(8, 730, null, null);
  assert.ok(!url.includes('key='));
  assert.ok(url.endsWith('/download_link.json'));
});

test('403 文案区分会员专享与普通无权限', () => {
  const premiumBody = JSON.stringify({ code: 403, message: "You don't have permission to get download links from the API without visting nexusmods.com - this is for premium users only." });
  assert.equal(isPremiumOnly(403, premiumBody), true);
  assert.equal(isPremiumOnly(403, '{"message":"Invalid API Key"}'), false);
  assert.equal(isPremiumOnly(401, premiumBody), false);
});

test('直链返回：数组取第一条的 URI', () => {
  const target = pickDownloadUri([{ name: 'Mod.zip', URI: 'https://supporter-files.nexus-cdn.com/1/2.zip' }]);
  assert.equal(target?.uri, 'https://supporter-files.nexus-cdn.com/1/2.zip');
  assert.equal(target?.name, 'Mod.zip');
});

test('直链返回：字段缺失或 URI 不是 http 时返回 null', () => {
  assert.equal(pickDownloadUri([]), null);
  assert.equal(pickDownloadUri(null), null);
  assert.equal(pickDownloadUri([{ URI: 'ftp://x/y.zip' }]), null);
  assert.equal(pickDownloadUri([{ URI: 'https://ok/1.zip' }])?.name, null);
});

test('文件名：优先解析 filename*=UTF-8 编码段', () => {
  const header = `attachment; filename="fallback.zip"; filename*=UTF-8''${encodeURIComponent('暗潮模组.zip')}`;
  assert.equal(fileNameFromDisposition(header), '暗潮模组.zip');
});

test('文件名：只有普通 filename 时用它', () => {
  assert.equal(fileNameFromDisposition('attachment; filename="Some Mod-1.2.zip"'), 'Some Mod-1.2.zip');
  assert.equal(fileNameFromDisposition(null), null);
});

test('落盘名：去掉路径与非法字符，缺 zip 后缀时补上', () => {
  assert.equal(safeArchiveName('../../evil.zip', 'fallback.zip'), 'evil.zip');
  assert.equal(safeArchiveName('a<b>c?.zip', 'fallback.zip'), 'a_b_c_.zip');
  assert.equal(safeArchiveName('mod', 'fallback.zip'), 'mod.zip');
  assert.equal(safeArchiveName(null, 'fallback.zip'), 'fallback.zip');
  assert.equal(safeArchiveName('   ', 'fallback.zip'), 'fallback.zip');
});

test('文件页地址：带 file_id 时能直接定位到文件页', () => {
  assert.equal(
    modFilePageUrl(1268, 51234),
    'https://www.nexusmods.com/warhammer40kdarktide/mods/1268?tab=files&file_id=51234',
  );
  assert.equal(modFilePageUrl(1268, null), 'https://www.nexusmods.com/warhammer40kdarktide/mods/1268?tab=files');
});

test('扩展接管：从 Nexus 的文件名里认出模组名、模组号、版本', () => {
  assert.deepEqual(parseNexusArchiveName('Darktide Mod Framework 8 26.10.22 2026-10-23T02-11Z FQPKZQIuu.zip'), {
    modName: 'Darktide Mod Framework',
    modId: 8,
    version: '26.10.22',
  });
  assert.deepEqual(parseNexusArchiveName('True Level 156 1.13.0 2026-12-08T03-03Z pRus3RlRB.zip'), {
    modName: 'True Level',
    modId: 156,
    version: '1.13.0',
  });
  // 版本段落缺失时只剩时间戳，不要把时间戳当版本
  assert.deepEqual(parseNexusArchiveName('NumericUI 14 2026-12-09T20-17Z 5gEeTgPXH.zip'), {
    modName: 'NumericUI',
    modId: 14,
    version: null,
  });
});

test('扩展接管：解析不出模组号的普通 zip 返回 null，不瞎猜', () => {
  assert.equal(parseNexusArchiveName('mod.zip'), null);
  assert.equal(parseNexusArchiveName(''), null);
  assert.equal(parseNexusArchiveName('只有名字.zip'), null);
});