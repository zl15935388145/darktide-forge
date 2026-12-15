/**
 * electron-builder afterPack 钩子：把图标与版本资源打进 exe，并顺手做打包加固。
 *
 * 为什么需要 rcedit 这一手：electron-builder.yml 里设了 signAndEditExecutable: false，
 * 因为本机打包没有管理员权限时，它解压 winCodeSign 里的 mac 符号链接必失败
 * （Cannot create symbolic link）。代价是它同时跳过了 rcedit —— exe 里既没有
 * 图标也没有版本信息，装完的桌面/任务栏图标就还是 Electron 默认的原子图标。
 *
 * 加固部分（@electron/fuses，只改 exe 里那根 fuse wire，不动业务代码）：
 *   - EnableEmbeddedAsarIntegrityValidation：启动时校验 app.asar 的头部哈希，
 *     electron-builder 已经把哈希写进 exe 的 INTEGRITY/ELECTRONASAR 资源（见下）。
 *     解开 asar 改完再塞回去，header 一变就对不上，程序直接起不来。
 *   - OnlyLoadAppFromAsar：只认 app.asar，别拿一个 unpacked 目录冒充整个应用。
 *   - EnableNodeOptionsEnvironmentVariable / EnableNodeCliInspectArguments 关掉：
 *     不让外部用 NODE_OPTIONS 或 --inspect 挂进主进程翻内存里的 N 网密钥。
 *   - RunAsNode 关掉：exe 不能当 node 解释器用（Electron 常见的一类滥用）。
 *   - EnableCookieEncryption：Cookie 落盘加密，账户态不至于明文躺着。
 *
 * 顺序有讲究，都在这个钩子里按「rcedit → fuses」走：
 *   1. electron-builder 在 copyAppFiles 之后、afterPack 之前就已经把 asar 的
 *      INTEGRITY 资源写进 exe 了（platformPackager.doPack → beforeCopyExtraFiles）；
 *   2. 我们先跑 rcedit 补图标/版本（它走 Win32 资源 API，会保留已有的自定义资源），
 *      再翻 fuses —— 反过来做的话，rcedit 重排资源段可能让 fuse wire 的偏移对不上。
 */

const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { rcedit } = require('rcedit');
const { flipFuses, getCurrentFuseWire, FuseState, FuseVersion, FuseV1Options } = require('@electron/fuses');

/** INTEGRITY 资源名在 PE 资源目录里是 UTF-16LE 存的，直接在字节流里找它 */
const INTEGRITY_RESOURCE_MARK = Buffer.from('ELECTRONASAR', 'utf16le');

/**
 * 翻 fuses，然后读回来核对 + 确认 asar 完整性资源真的嵌在 exe 里。
 * 任何一步不对就直接抛错让打包失败 —— 宁愿打不出包，也别打出一个启动即崩的包。
 */
async function hardenExecutable(exePath) {
  await flipFuses(exePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  // 期望值：和上面 flip 的一致，读回来比对，防止 Electron 升版后 fuse 语义变了
  const expected = {
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  };

  const wire = await getCurrentFuseWire(exePath);
  const wrong = Object.entries(expected).filter(([key, want]) => {
    // 读回来的是 fuse wire 里的字节：49 = ENABLE，48 = DISABLE（不是 true/false）
    const got = wire[Number(key)];
    return got !== (want ? FuseState.ENABLE : FuseState.DISABLE);
  });
  if (wrong.length > 0) {
    throw new Error(`fuses 没写进去：${wrong.map(([k]) => `#${k}`).join(', ')}`);
  }

  // asar 完整性打开了但 exe 里没有 INTEGRITY 资源 → 一定起不来，早失败早发现
  const exeBytes = await readFile(exePath);
  if (exeBytes.indexOf(INTEGRITY_RESOURCE_MARK) === -1) {
    throw new Error(
      'exe 里没有 ELECTRONASAR 完整性资源：确认 electron-builder 的 asar 没被关掉（computeAsarOptions 返回 null 就不会写这个资源）',
    );
  }

  console.log('  • fuses hardened                 asar-integrity / no-inspect / no-run-as-node');
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const appInfo = context.packager.appInfo;
  const exePath = path.join(context.appOutDir, `${appInfo.productFilename}.exe`);
  const iconPath = path.join(context.packager.projectDir, 'build', 'icon.ico');

  await rcedit(exePath, {
    icon: iconPath,
    'file-version': appInfo.version,
    'product-version': appInfo.version,
    'version-string': {
      CompanyName: appInfo.companyName || 'Darktide Forge',
      FileDescription: appInfo.description || 'Warhammer 40,000: Darktide 模组管理器',
      ProductName: appInfo.productName,
      LegalCopyright: `Copyright © 2026 ${appInfo.companyName || 'Darktide Forge contributors'}`,
      OriginalFilename: `${appInfo.productFilename}.exe`,
    },
  });

  console.log(`  • embedded icon & version info  ${path.basename(exePath)}`);

  await hardenExecutable(exePath);
};