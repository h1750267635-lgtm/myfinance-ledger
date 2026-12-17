// 记账核心逻辑单元测试（无需真机）
jest.mock('react-native-audio-recorder-player', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    startRecorder: jest.fn(), stopRecorder: jest.fn(),
    addRecordBackListener: jest.fn(), removeRecordBackListener: jest.fn(),
  })),
}));

import { accountLabel, isBankAccount } from '../src/storage';
import type { Account } from '../src/types';
import { guessCategory, matchBankAccount } from '../src/receipt';
import { extractAmount } from '../src/voice';

describe('银行卡尾号展示', () => {
  const bank: Account = {
    id: 'a1', name: '工商银行储蓄卡尾号7599', icon: '🏦', balance: 5000, color: '#000',
    kind: 'bank', bankName: '工商银行', cardType: '储蓄卡', cardTail: '7599',
  };
  it('显示「工商银行储蓄卡尾号7599」格式', () => {
    expect(accountLabel(bank)).toBe('工商银行储蓄卡尾号7599');
  });
  it('识别为银行卡账户', () => {
    expect(isBankAccount(bank)).toBe(true);
    expect(isBankAccount({ id: 'a2', name: '现金', icon: '💵', balance: 0, color: '#000', kind: 'cash' })).toBe(false);
  });
  it('普通账户显示原名', () => {
    expect(accountLabel({ id: 'a3', name: '支付宝', icon: '💙', balance: 0, color: '#000' })).toBe('支付宝');
  });
});

describe('商户粗判分类', () => {
  it('某某炒面 → 餐饮', () => expect(guessCategory('某某炒面')).toBe('餐饮'));
  it('兰州拉面 → 餐饮', () => expect(guessCategory('兰州拉面')).toBe('餐饮'));
  it('滴滴出行 → 交通', () => expect(guessCategory('滴滴出行')).toBe('交通'));
  it('未知商户 → 其他', () => expect(guessCategory('未知商铺')).toBe('其他'));
});

describe('银行卡匹配', () => {
  const accounts: Account[] = [
    { id: 'icbc', name: '工商银行储蓄卡尾号7599', icon: '🏦', balance: 5000, color: '#000', kind: 'bank', bankName: '工商银行', cardType: '储蓄卡', cardTail: '7599' },
    { id: 'cmb', name: '招商银行储蓄卡尾号1234', icon: '🏦', balance: 2000, color: '#000', kind: 'bank', bankName: '招商银行', cardType: '储蓄卡', cardTail: '1234' },
  ];
  it('按尾号精确匹配', () => expect(matchBankAccount('银行卡', '7599', accounts)?.id).toBe('icbc'));
  it('按银行名关键词匹配', () => expect(matchBankAccount('招商银行储蓄卡', undefined, accounts)?.id).toBe('cmb'));
  it('无法匹配返回 undefined（交用户选择）', () => expect(matchBankAccount('未知银行', undefined, accounts)).toBeUndefined());
});

describe('语音金额提取', () => {
  it('阿拉伯数字带元', () => expect(extractAmount('十八元')).toBe(18));
  it('阿拉伯数字 18.5 元', () => expect(extractAmount('18.5元')).toBe(18.5));
  it('中文数字「十八块」', () => expect(extractAmount('十八块')).toBe(18));
  it('中文数字「二十五元」', () => expect(extractAmount('二十五元')).toBe(25));
  it('无金额返回 null', () => expect(extractAmount('今天天气不错')).toBeNull());
});

// 本地 OCR 后的文本解析（mock 原生识别库，仅测规则解析）
jest.mock('@dariyd/react-native-text-recognition', () => ({
  recognizeText: jest.fn(),
  isAvailable: jest.fn().mockResolvedValue(true),
}));

import { parseAmountFromText, parseMerchantFromText, parseCardTailFromText } from '../src/localOcr';

describe('OCR 文本解析：金额', () => {
  it('优先取「实付」金额', () => expect(parseAmountFromText('商户 某某炒面\n实付 ¥18.00\n支付方式 工商银行储蓄卡(7599)')).toBe(18));
  it('取 ¥ 金额', () => expect(parseAmountFromText('合计 ￥25.5')).toBe(25.5));
  it('取「元」金额', () => expect(parseAmountFromText('共 30元')).toBe(30));
  it('无金额返回 0', () => expect(parseAmountFromText('欢迎光临')).toBe(0));
});

describe('OCR 文本解析：商户', () => {
  it('从「商户」字段提取', () => expect(parseMerchantFromText('商户：某某炒面\n实付 ¥18.00')).toBe('某某炒面'));
  it('从店铺特征词行提取', () => expect(parseMerchantFromText('支付成功\n兰州拉面\n-¥18.00')).toBe('兰州拉面'));
  it('无商户返回空串', () => expect(parseMerchantFromText('支付成功\n-¥18.00')).toBe(''));
});

describe('OCR 文本解析：银行卡尾号', () => {
  it('从 (7599) 提取', () => expect(parseCardTailFromText('工商银行储蓄卡(7599)')).toBe('7599'));
  it('从「尾号」提取', () => expect(parseCardTailFromText('招商银行储蓄卡 尾号 1234')).toBe('1234'));
  it('从 ****7599 提取', () => expect(parseCardTailFromText('工商银行 ****7599')).toBe('7599'));
  it('无尾号返回空串', () => expect(parseCardTailFromText('现金支付')).toBe(''));
});
