// 金额 / 百分比 / 日期 的统一格式化与校验（P0-5、P2-1）

/** 金额：统一两位小数（四舍五入到分） */
export function money(n: number): string {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return v.toFixed(2);
}

/** 百分比：0 显示 0%；(0,1%) 显示 <1%；其余保留 1 位小数（去掉 .0） */
export function percent(value: number, total: number): string {
  if (!isFinite(value) || !isFinite(total) || total <= 0) return '0%';
  const p = (value / total) * 100;
  if (p > 0 && p < 1) return '<1%';
  return `${p.toFixed(1).replace(/\.0$/, '')}%`;
}

/** 金额输入：只保留数字与一个小数点，小数最多两位；返回清洗后的串 */
export function sanitizeAmountInput(input: string): string {
  let s = (input || '').replace(/[^\d.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot >= 0) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
  }
  if (firstDot >= 0) {
    const [intPart, decPart] = s.split('.');
    s = intPart + '.' + (decPart || '').slice(0, 2);
  }
  return s;
}

/** 金额校验：能解析为数字且 > 0 */
export function parseAmount(input: string): number | null {
  const s = (input || '').trim();
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}
