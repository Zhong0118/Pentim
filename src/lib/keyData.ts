import { diffArrays } from 'diff';

export const categories = ['金额', '日期', '百分比', '单位', '数字'] as const;
export type Category = typeof categories[number];
export type DataChange = { kind: Category; before: string[]; after: string[] };

const token = /(?<!\d)(?:\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?|\d{1,2}月\d{1,2}日|\d{1,2}[/.-]\d{1,2}[/.-]\d{4})(?!\d)|(?:(?:[+−-][ \t]*)?(?:人民币|美元|欧元|港币|日元|USD|CNY|RMB|EUR|GBP|HKD|[$¥€£])\s*)?[+−-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?(?:[ \t]*(?:亿元|万元|元|块钱|美元|人民币|欧元|港元|日元|英镑|USD|CNY|RMB|EUR|GBP|HKD|%|‰|个百分点|万亿|万人|万件|公斤|千克|毫克|克|吨|公里|千米|厘米|毫米|平方米|立方米|米|毫升|升|小时|分钟|秒钟?|工作日|天|周|个月|年|月|日|件|箱|台|份|个|人|次|套|张|条|页|万|亿|°C|°F|(?:kg|mg|g|km|mm|cm|m[23]?|ml|l|t|ms|s|h|kb|mb|gb|tb|kw|kwh|w|hz|mph|ft|lb)(?![a-z])))?/giu;
const currency = /[¥$€£]|人民币|元|英镑|港币|块钱|USD|CNY|RMB|EUR|GBP|HKD/i;
const percent = /%|‰|个百分点/;

function values(text: string, hint = '') {
  const result = new Map<Category, string[]>();
  const source = text.normalize('NFKC');
  for (const match of source.matchAll(token)) {
    const label = hint || source.slice(Math.max(0, match.index - 10), match.index).replace(/[：:\s]+$/, '');
    const value = match[0].trim().replace(/[ \t]+/g, '');
    const category = /^\d{1,4}[-/.年月]\d{1,2}[-/.月日]/.test(value) ? '日期'
      : percent.test(value) ? '百分比' : currency.test(value) ? '金额'
      : /[^0-9eE+−.,-]/.test(value) ? '单位'
      : /(?:金额|单价|价款|价格|总价|费用|预算|报价|成本|余额|收入|付款|税额|[¥$])$/.test(label) ? '金额'
      : /(?:百分比|比例|利率|税率|占比|折扣|%)$/.test(label) ? '百分比'
      : '数字';
    const values = result.get(category) ?? [];
    values.push(value);
    result.set(category, values);
  }
  return result;
}

export function keyChanges(before: string, after: string, hint = ''): DataChange[] {
  const left = values(before, hint), right = values(after, hint);
  const changes: DataChange[] = [];
  for (const kind of categories) {
    const a = left.get(kind) ?? [], b = right.get(kind) ?? [];
    if (!a.length && !b.length) continue;
    const parts = diffArrays(a, b, { maxEditLength: 256 });
    const removed = parts ? parts.flatMap(p => p.removed ? p.value : []) : a;
    const added = parts ? parts.flatMap(p => p.added ? p.value : []) : b;
    if (removed.length || added.length) changes.push({ kind, before: removed, after: added });
  }
  return changes;
}
