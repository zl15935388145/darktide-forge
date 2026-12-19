import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES_FEEDBACK_ISSUE_URL, buildRuleFeedbackUrl } from '../core/ruleFeedback.ts';

test('纠错链接：预填标题、版本、摘要与环境，中文模板', () => {
  const url = buildRuleFeedbackUrl({
    rulesVersion: '4.3.0',
    appVersion: '0.4.0',
    summary: '过时：old_mod\n冲突：A ↔ B',
    lang: 'zh',
    now: Date.UTC(2026, 11, 19),
  });
  assert.ok(url.startsWith(`${RULES_FEEDBACK_ISSUE_URL}?`));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), '[规则纠错] 社区规则表 v4.3.0');
  const body = parsed.searchParams.get('body') ?? '';
  assert.match(body, /想纠正哪条规则/);
  assert.match(body, /过时：old_mod/);
  assert.match(body, /规则表版本：v4\.3\.0/);
  assert.match(body, /darktide-forge 版本：v0\.4\.0/);
  assert.match(body, /2026-12-19/);
});

test('纠错链接：英文模板与空摘要兜底', () => {
  const url = buildRuleFeedbackUrl({
    rulesVersion: '4.3.0',
    appVersion: '0.4.0',
    lang: 'en',
    now: Date.UTC(2026, 11, 19),
  });
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), '[Rules correction] Community rules v4.3.0');
  const body = parsed.searchParams.get('body') ?? '';
  assert.match(body, /Which rule should be corrected/);
  assert.match(body, /no rules check result available/);
});

test('纠错链接：超长摘要截断，不把 URL 撑爆', () => {
  const url = buildRuleFeedbackUrl({
    rulesVersion: '4.3.0',
    appVersion: '0.4.0',
    summary: 'x'.repeat(5000),
    lang: 'zh',
  });
  assert.ok(url.length < 6000, `url length ${url.length}`);
  const parsed = new URL(url);
  assert.ok((parsed.searchParams.get('body') ?? '').length < 1600);
});