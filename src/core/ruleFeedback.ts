/**
 * 「提交规则纠错」入口：把当前规则版本、软件版本和诊断摘要拼成 GitHub Issue 预填链接。
 *
 * 只在用户点击按钮后交给系统浏览器打开；不会自动上传任何数据。
 * 规则表本身来自上游 Servo-Modquisitor（GPL-3.0），纠错先收集到本程序的 issue，
 * 由维护者审核后再决定是否向上游提 PR，避免未审核规则直接影响其他用户的启动。
 */
export const RULES_FEEDBACK_ISSUE_URL = 'https://github.com/zl15935388145/darktide-forge/issues/new';

export interface RuleFeedbackInput {
  rulesVersion: string;
  appVersion: string;
  summary?: string;
  lang?: 'zh' | 'en';
  now?: number;
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\r\n/g, '\n').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export function buildRuleFeedbackUrl(input: RuleFeedbackInput): string {
  const zh = input.lang !== 'en';
  const version = clip(input.rulesVersion || '未知', 40);
  const appVersion = clip(input.appVersion || '未知', 40);
  const summary = clip(input.summary ?? '', 900);
  const date = new Date(input.now ?? Date.now()).toISOString().slice(0, 10);

  const title = zh ? `[规则纠错] 社区规则表 v${version}` : `[Rules correction] Community rules v${version}`;
  const body = zh
    ? [
        '### 想纠正哪条规则？',
        '（请勾选 / 填写）',
        '- [ ] 模组被误标为过时',
        '- [ ] 模组已过时但规则里没标',
        '- [ ] 互斥 / 前置 / 排序规则有误',
        '',
        '### 涉及模组（填 mods 下的目录名）',
        '例如：`some_mod_folder`',
        '',
        '### 现象与依据',
        '（例如：N 网已发布新版；游戏更新后该模组仍可用；某条冲突已修复）',
        '',
        '### 当前规则检查摘要',
        summary || '（当前没有可用的规则检查结果）',
        '',
        '### 环境',
        `- 规则表版本：v${version}`,
        `- darktide-forge 版本：v${appVersion}`,
        `- 日期：${date}`,
      ].join('\n')
    : [
        '### Which rule should be corrected?',
        '(tick / fill in)',
        '- [ ] Mod is wrongly marked obsolete',
        '- [ ] Mod is obsolete but missing from the rules',
        '- [ ] Conflict / dependency / load-order rule is wrong',
        '',
        '### Mod folder(s)',
        'e.g. `some_mod_folder`',
        '',
        '### What is wrong and how do you know?',
        '(e.g. a new Nexus release, the mod still works after a game update, a conflict was fixed)',
        '',
        '### Current rules check summary',
        summary || '(no rules check result available)',
        '',
        '### Environment',
        `- Rules table: v${version}`,
        `- darktide-forge: v${appVersion}`,
        `- Date: ${date}`,
      ].join('\n');

  const params = new URLSearchParams({ title, body });
  return `${RULES_FEEDBACK_ISSUE_URL}?${params.toString()}`;
}