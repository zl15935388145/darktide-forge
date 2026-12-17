import assert from 'node:assert/strict';
import test from 'node:test';
import { describeNxmExpiry, nxmRemainingSeconds, parseNxmUrl } from '../core/nxm.ts';
import { buildModSearchQuery, classifyHttpError, fileCategoryLabel, nexusGraphql, nexusRequest, nexusSetTracked, nexusUrl, parseFileList, parseMod, parseModList, parseModSearch, parseTrackedList, parseUser, sortFileList, totalCountOf } from '../core/nexus.ts';

test('nxm：正常链接解析出模组、文件、key 与有效期', () => {
  const result = parseNxmUrl('nxm://warhammer40kdarktide/mods/1268/files/51234?key=abc123&expires=1765500000&user_id=99');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.request.game, 'warhammer40kdarktide');
  assert.equal(result.request.modId, 1268);
  assert.equal(result.request.fileId, 51234);
  assert.equal(result.request.key, 'abc123');
  assert.equal(result.request.expires, 1765500000);
  assert.equal(result.request.userId, '99');
});

test('nxm：没有 /files/ 段时 fileId 为空，不算错误', () => {
  const result = parseNxmUrl('nxm://warhammer40kdarktide/mods/19?key=k&expires=1765500000');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.request.modId, 19);
  assert.equal(result.request.fileId, null);
});

test('nxm：别的游戏直接拒绝，理由说清是哪个游戏', () => {
  const result = parseNxmUrl('nxm://skyrimspecialedition/mods/1/files/2?key=k&expires=1');
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /skyrimspecialedition/);
  assert.match(result.error, /暗潮/);
});

test('nxm：非 nxm 协议、缺模组号、纯文本都给出具体原因', () => {
  const http = parseNxmUrl('https://www.nexusmods.com/warhammer40kdarktide/mods/1');
  assert.equal(http.ok, false);
  assert.match(http.ok === false ? http.error : '', /协议不对/);

  const noId = parseNxmUrl('nxm://warhammer40kdarktide/mods/abc');
  assert.equal(noId.ok, false);

  const junk = parseNxmUrl('hello world');
  assert.equal(junk.ok, false);
  assert.match(junk.ok === false ? junk.error : '', /URL/);
});

test('nxm：有效期换算与文案', () => {
  const now = 1_000_000_000_000;
  assert.equal(nxmRemainingSeconds({ expires: 1_000_000_300 }, now), 300);
  assert.equal(nxmRemainingSeconds({ expires: null }, now), null);
  assert.match(describeNxmExpiry(300), /5 分钟/);
  assert.match(describeNxmExpiry(7200), /2 小时/);
  assert.match(describeNxmExpiry(-1), /已过期/);
  assert.match(describeNxmExpiry(null), /未带有效期/);
});

test('nexus：URL 拼接带上参数', () => {
  assert.equal(
    nexusUrl('/games/warhammer40kdarktide/mods/trending.json', { period: '1w' }),
    'https://api.nexusmods.com/v1/games/warhammer40kdarktide/mods/trending.json?period=1w',
  );
});

test('nexus：状态码翻译成能直接展示的中文', () => {
  assert.match(classifyHttpError(401, ''), /API Key 无效/);
  assert.match(classifyHttpError(403, ''), /高级会员/);
  assert.match(classifyHttpError(429, ''), /限流/);
  assert.match(classifyHttpError(503, 'busy'), /服务端出错/);
});

test('nexus：用户信息与字段缺失的容错', () => {
  const user = parseUser({ user_id: 7, name: 'Wobin', is_premium: true, is_supporter: false });
  assert.deepEqual(user, { userId: 7, name: 'Wobin', isPremium: true, isSupporter: false });
  assert.equal(parseUser({ user_id: 7 }), null, '没有名字就当没登录成功');
});

test('nexus：榜单字段不统一也能解析，缺的字段给默认值', () => {
  const list = parseModList([
    { mod_id: 8, name: 'Darktide Mod Framework', author: 'Aussiemon', picture_url: '/img/x.png', endorsement_count: 12 },
    { mod_id: 19, name: 'DML', uploaded_by: 'Grimalackt', mod_downloads: 500, picture_url: null },
    { name: '没有编号的会被丢掉' },
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].pictureUrl, 'https://www.nexusmods.com/img/x.png');
  assert.equal(list[0].endorsements, 12);
  assert.equal(list[0].downloads, 0);
  assert.equal(list[1].author, 'Grimalackt');
  assert.equal(list[1].downloads, 500);
  assert.equal(list[1].pageUrl, 'https://www.nexusmods.com/warhammer40kdarktide/mods/19');
});

test('nexus：文件列表解析', () => {
  const files = parseFileList({
    files: [
      { file_id: 730, name: 'DMF 26.10', version: '26.10.22', category_name: 'MAIN', file_name: 'dmf.zip', size_kb: 1024 },
      { name: '缺 file_id' },
    ],
  });
  assert.equal(files.length, 1);
  assert.equal(files[0].fileId, 730);
  assert.equal(files[0].sizeKb, 1024);
});

test('nexus：上传时间把秒级时间戳换成 ISO，坏值给 null', () => {
  const files = parseFileList({
    files: [
      { file_id: 1, name: 'A', uploaded_timestamp: 1683414803 },
      { file_id: 2, name: 'B', uploaded_timestamp: 0 },
      { file_id: 3, name: 'C' },
    ],
  });
  assert.equal(files[0].uploadedAt, new Date(1683414803 * 1000).toISOString());
  assert.equal(files[1].uploadedAt, null);
  assert.equal(files[2].uploadedAt, null);
});

test('nexus：版本排序主文件在前，同类按上传时间倒序', () => {
  const files = parseFileList({
    files: [
      { file_id: 1, name: 'old', category_name: 'OLD_VERSION', uploaded_timestamp: 1000 },
      { file_id: 2, name: 'main-old', category_name: 'MAIN', uploaded_timestamp: 1000 },
      { file_id: 3, name: 'main-new', category_name: 'MAIN', uploaded_timestamp: 2000 },
      { file_id: 4, name: 'optional', category_name: 'OPTIONAL', uploaded_timestamp: 3000 },
      { file_id: 5, name: 'archived', category_name: 'ARCHIVED', uploaded_timestamp: 4000 },
    ],
  });
  const sorted = sortFileList(files);
  assert.deepEqual(sorted.map((f) => f.fileId), [3, 2, 4, 1, 5]);
  // 原数组不动，界面里可能还要按原顺序渲染
  assert.equal(files[0].fileId, 1);
});

test('nexus：分类标签翻成中文，未知分类不炸', () => {
  assert.equal(fileCategoryLabel('MAIN'), '主文件');
  assert.equal(fileCategoryLabel('optional'), '可选');
  assert.equal(fileCategoryLabel('OLD_VERSION'), '旧版');
  assert.equal(fileCategoryLabel('ARCHIVED'), '归档');
  assert.equal(fileCategoryLabel(null), '文件');
  assert.equal(fileCategoryLabel('WHATEVER'), '文件');
});

test('nexus：429 与超时都译成中文，请求头带上 apikey', async () => {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), headers: init.headers as Record<string, string> });
    return new Response('{"message":"Too many requests"}', { status: 429 });
  }) as unknown as typeof fetch;

  const result = await nexusRequest('/users/validate.json', 'KEY', { fetchImpl: fakeFetch });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /限流/);
  assert.equal(calls[0].headers['apikey'], 'KEY');
  assert.match(calls[0].url, /^https:\/\/api\.nexusmods\.com\/v1\/users\/validate\.json/);
});
test('榜单解析：转义实体与标签被还原成可读文本', () => {
  const list = parseModList([
    {
      mod_id: 864,
      name: 'Alf`s DMF Extensions',
      author: 'Alfthebigheaded',
      summary: 'QoL &amp; Upgrades<br />to the DMF settings menu &#8212; works &quot;out of the box&quot;.',
      version: '3.1.1',
      picture_url: 'https://staticdelivery.nexusmods.com/mods/4943/images/864/x.png',
    },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].summary, 'QoL & Upgrades to the DMF settings menu — works "out of the box".');
});

test('榜单解析：二次编码不会被解成标签', () => {
  const list = parseModList([{ mod_id: 1, name: '&amp;lt;b&amp;gt;', summary: null }]);
  assert.equal(list[0].name, '&lt;b&gt;');
});

test('榜单解析：只有图片相对路径时补全站点前缀', () => {
  const list = parseModList([{ mod_id: 2, name: 'X', picture_url: '/images/2/x.png' }]);
  assert.equal(list[0].pictureUrl, 'https://www.nexusmods.com/images/2/x.png');
});

test('分页查询：把 offset/count/关键词/排序拼进 GraphQL', () => {
  const q = buildModSearchQuery({ keyword: 'numeric', sort: 'endorsements', offset: 48, count: 24 });
  assert.match(q, /count: 24, offset: 48/);
  assert.match(q, /name: \{ value: "numeric", op: WILDCARD \}/);
  assert.match(q, /sort: \[\{ endorsements: \{ direction: DESC \} \}\]/);
  assert.match(q, /gameDomainName: \{ value: "warhammer40kdarktide", op: EQUALS \}/);
});

test('分页查询：没有关键词就不带 name 条件', () => {
  const q = buildModSearchQuery({ offset: 0 });
  assert.ok(!q.includes('name:'));
});

test('分页查询：引号与反斜杠被转义，拼不坏查询', () => {
  const q = buildModSearchQuery({ keyword: 'say "hi"\\' });
  assert.ok(q.includes('value: "say \\"hi\\"\\\\", op: WILDCARD'));
});

test('分页查询：count 夹在 1..50，offset 负数归零', () => {
  assert.match(buildModSearchQuery({ count: 999 }), /count: 50/);
  assert.match(buildModSearchQuery({ count: 0 }), /count: 1/);
  assert.match(buildModSearchQuery({ offset: -10 }), /offset: 0/);
});

test('GraphQL 结果：从 nodes 里取模组，并读出 totalCount', () => {
  const payload = {
    data: {
      mods: {
        totalCount: 1378,
        nodes: [
          {
            modId: 19,
            name: 'Darktide Mod Loader',
            author: 'Darktide Modders',
            summary: 'A basic tool',
            version: '26.06.24',
            pictureUrl: 'https://staticdelivery.nexusmods.com/mods/4943/images/19/x.png',
            downloads: 896658,
            endorsements: 10432,
            updatedAt: '2026-06-24T06:07:18Z',
          },
        ],
      },
    },
  };
  const mods = parseModSearch(payload);
  assert.equal(mods.length, 1);
  assert.equal(mods[0].id, 19);
  assert.equal(mods[0].downloads, 896658);
  assert.equal(mods[0].pageUrl, 'https://www.nexusmods.com/warhammer40kdarktide/mods/19');
  assert.equal(totalCountOf(payload), 1378);
});

test('GraphQL 错误：200 但带 errors 时取出第一条并提示', async () => {
  const fakeFetch = (async () =>
    new Response(JSON.stringify({ errors: [{ message: 'Unknown field "foo"' }] }), { status: 200 })) as unknown as typeof fetch;
  const result = await nexusGraphql('query { foo }', 'k', { fetchImpl: fakeFetch });
  assert.equal(result.ok, false);
  assert.match((result as { error: string }).error, /Unknown field/);
});

test('403 时把原始响应体带回来，好判定是不是会员专享', async () => {
  const premiumBody = JSON.stringify({
    code: 403,
    message: "You don't have permission to get download links from the API without visting nexusmods.com - this is for premium users only.",
  });
  const fakeFetch = (async () => new Response(premiumBody, { status: 403 })) as unknown as typeof fetch;
  const result = await nexusRequest('/games/x/mods/1/files/2/download_link.json', 'k', { fetchImpl: fakeFetch });
  assert.equal(result.ok, false);
  const failed = result as { status?: number; body?: string; error: string };
  assert.equal(failed.status, 403);
  assert.match(failed.body ?? '', /premium/i);
  // 中文提示里没有 premium 字样，所以必须靠 body 判断
  assert.ok(!/premium/i.test(failed.error));
});

test('收藏列表：跨游戏的大列表只留游戏域名与编号，缺字段的丢掉', () => {
  const refs = parseTrackedList([
    { mod_id: 22, domain_name: 'warhammer40kdarktide' },
    { mod_id: 1290, domain_name: 'helldivers2' },
    // 接口给的编号是数字，字符串形式不属于约定形状，直接当脏数据丢掉
    { mod_id: '7', domain_name: 'warhammer40kdarktide' },
    { mod_id: 7 },
    { domain_name: 'skyrimspecialedition' },
    'garbage',
    null,
  ]);
  assert.deepEqual(refs, [
    { modId: 22, domain: 'warhammer40kdarktide' },
    { modId: 1290, domain: 'helldivers2' },
  ]);
  assert.deepEqual(parseTrackedList(null), []);
});

test('收藏详情：v1 单条映射和列表同一套规则，相对图片路径补成绝对地址', () => {
  const mod = parseMod({ mod_id: 22, name: 'Scoreboard &amp; More', author: 'Wobin', picture_url: '/images/x.jpg', endorsement_count: 3 });
  assert.ok(mod);
  assert.equal(mod.id, 22);
  assert.equal(mod.name, 'Scoreboard & More');
  assert.equal(mod.pictureUrl, 'https://www.nexusmods.com/images/x.jpg');
  assert.equal(mod.endorsements, 3);
  assert.equal(parseMod({ name: '缺编号' }), null);
  assert.equal(parseMod('nope'), null);
});

test('加收藏：POST 表单带 mod_id 与游戏域名，201 算成功', async () => {
  const calls: { url: string; method?: string; headers: Record<string, string>; body?: string }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    calls.push({
      url: String(url),
      method: init.method,
      headers: init.headers as Record<string, string>,
      body: init.body as string | undefined,
    });
    return new Response('{"message":"User 1 is now Tracking Mod: 22"}', { status: 201 });
  }) as unknown as typeof fetch;

  const result = await nexusSetTracked('KEY', 22, true, { fetchImpl: fakeFetch });
  assert.equal(result.ok, true);
  assert.equal(calls[0].method, 'POST');
  assert.match(calls[0].url, /\/v1\/user\/tracked_mods\.json$/);
  assert.match(calls[0].headers['content-type'] ?? '', /x-www-form-urlencoded/);
  assert.match(calls[0].body ?? '', /mod_id=22/);
  assert.match(calls[0].body ?? '', /domain_name=warhammer40kdarktide/);
});

test('取消收藏：DELETE 走 query，不带 body（fetch 的 DELETE 带 body 会抛错）', async () => {
  const calls: { url: string; method?: string; body?: string }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), method: init.method, body: init.body as string | undefined });
    return new Response('{"message":"no longer tracking 22"}', { status: 200 });
  }) as unknown as typeof fetch;

  const result = await nexusSetTracked('KEY', 22, false, { fetchImpl: fakeFetch });
  assert.equal(result.ok, true);
  assert.equal(calls[0].method, 'DELETE');
  // 文档里的 /tracked_mods/22.json 实测 404，这里钉住能用的那种形状
  assert.match(calls[0].url, /\/v1\/user\/tracked_mods\.json\?mod_id=22&domain_name=warhammer40kdarktide$/);
  assert.equal(calls[0].body, undefined);
});

test('收藏失败：401 翻成中文并带状态码，不当成功', async () => {
  const fakeFetch = (async () => new Response('{"message":"Unauthorized"}', { status: 401 })) as unknown as typeof fetch;
  const result = await nexusSetTracked('BAD', 22, true, { fetchImpl: fakeFetch });
  assert.equal(result.ok, false);
  const failed = result as { status?: number; error: string };
  assert.equal(failed.status, 401);
  assert.ok(failed.error.length > 0);
  assert.ok(!/Unauthorized/.test(failed.error), '错误提示应该是中文，不直接抛英文原文');
});
