/**
 * 用真实的上游规则表跑一遍 parseRules，确认「用户自己导入」这条路能走通。
 *
 * 用法：node --experimental-strip-types scripts/probe-rules.mjs <规则表.json>
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { parseRules, ruleFindings, mandatoryHead, orderPairs } = await import(
  pathToFileURL(join(root, 'src/core/modRules.ts')).href
);

const file = process.argv[2];
const raw = JSON.parse(readFileSync(file, 'utf8'));
const parsed = parseRules(raw);
if (!parsed.ok) {
  console.log('解析失败：', parsed.message);
  process.exit(1);
}

const r = parsed.rules;
console.log('version       ', r.version);
console.log('obsolete_mods ', r.obsolete_mods.length);
console.log('mandatory     ', r.mandatory_order.length);
console.log('load_order    ', r.load_order.length);
console.log('incompatible  ', r.incompatible_pairs.length);
console.log('dependencies  ', r.dependencies.length);
console.log('mandatoryHead ', mandatoryHead(r, r.mandatory_order).length);
console.log('orderPairs    ', orderPairs(r).length);

// 真实场景抽查：装上几个有名有姓的模组，看有没有被规则表点到
const sample = ['dmf', 'Tertium', 'YetAnotherScoreboard', 'Healthbars', 'ChatBlock'];
const found = ruleFindings(r, sample, sample, sample);
console.log('sample obsolete     ', found.obsolete);
console.log('sample conflicts    ', found.conflicts.length);
console.log('sample missingReq   ', found.missingRequired.length);