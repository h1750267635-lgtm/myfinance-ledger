// 金额 / 百分比 格式化与输入校验单测（P0-5 / P2-1）
import { money, percent, sanitizeAmountInput, parseAmount } from '../src/format';

describe('money：统一两位小数（到分）', () => {
  it('3196.5 → 3196.50；0.01 保留；负数正常', () => {
    expect(money(3196.5)).toBe('3196.50');
    expect(money(0.01)).toBe('0.01');
    expect(money(-12.5)).toBe('-12.50');
    expect(money(0)).toBe('0.00');
  });
  it('四舍五入到分', () => {
    expect(money(12.345)).toBe('12.35');
    expect(money(196.49999999999997)).toBe('196.50');
  });
  it('非法输入回退 0.00', () => {
    expect(money(NaN)).toBe('0.00');
  });
});

describe('percent：小于 1% 显示 <1%', () => {
  it('0.48% → <1%（不显示 0%）', () => {
    expect(percent(0.48, 100)).toBe('<1%');
    expect(percent(15, 3116)).toBe('<1%');
  });
  it('0 → 0%；整百 → 整数百分比；其余保留 1 位', () => {
    expect(percent(0, 100)).toBe('0%');
    expect(percent(100, 100)).toBe('100%');
    expect(percent(50, 100)).toBe('50%');
    expect(percent(1, 3)).toBe('33.3%');
  });
  it('总量 <= 0 → 0%', () => {
    expect(percent(10, 0)).toBe('0%');
  });
});

describe('金额输入清洗：最多两位小数', () => {
  it('12.345 → 12.34（输入阶段截断，不再静默四舍五入）', () => {
    expect(sanitizeAmountInput('12.345')).toBe('12.34');
  });
  it('过滤非数字字符与多余小数点', () => {
    expect(sanitizeAmountInput('abc12.3x')).toBe('12.3');
    expect(sanitizeAmountInput('1.2.3')).toBe('1.23');
    expect(sanitizeAmountInput('12.')).toBe('12.');
  });
  it('空串保持空', () => {
    expect(sanitizeAmountInput('')).toBe('');
    expect(sanitizeAmountInput('...')).toBe('.');
  });
});

describe('parseAmount：保存前校验', () => {
  it('合法金额', () => {
    expect(parseAmount('12.50')).toBe(12.5);
    expect(parseAmount('12')).toBe(12);
    expect(parseAmount('0.01')).toBe(0.01);
  });
  it('非法：空 / 0 / 负数 / 超过两位小数 / 非数字 → null', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
  });
});
