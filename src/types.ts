// 全局数据类型定义 —— Android / iOS 共用

export type TxType = 'expense' | 'income';
/** 交易类型：收支 + 账户间转账（转账不计入收支统计，只移动余额） */
export type TransactionType = TxType | 'transfer';

/** 账户类型：现金 / 银行卡 / 电子钱包 */
export type AccountKind = 'cash' | 'bank' | 'wallet';

/** 一笔收支 */
export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;       // 正数金额
  category: string;     // 分类名，如「餐饮」
  note?: string;        // 备注/碎碎念
  merchant?: string;    // 商户/商铺名称（截图识别所得）
  accountId: string;    // 所属资产账户（转账时为转出账户）
  toAccountId?: string; // 仅 transfer：转入账户
  ledgerId: string;     // 所属账本
  createdAt: number;    // 时间戳(ms)
  source?: 'manual' | 'voice' | 'ai-split' | 'screenshot'; // 记录来源
  /**
   * 截图记账时「当时截取的那张图」：已复制到应用私有目录（Android: filesDir/receipts/，
   * iOS: Documents/receipts/）后的 file:// 路径。仅 source==='screenshot' 的记录可能有。
   * AsyncStorage 只存路径，不存图片本体。
   */
  imageUri?: string;
  /** 标签（自由文本，最多 8 个） */
  tags?: string[];
  /** 是否报销（仅标记，不参与统计） */
  reimburse?: boolean;
  /** 不计收支：首页本月结余、分析页收支/分类/趋势、预算都不统计（账户余额与账本结余仍会变动） */
  excludeFromStats?: boolean;
  /** 不计预算：分析页预算「已用/剩余/日均」不统计（仍计入收支统计） */
  excludeFromBudget?: boolean;
}

/** 资产账户（现金/银行卡/支付宝等） */
export interface Account {
  id: string;
  name: string;
  icon: string;         // emoji 图标
  balance: number;      // 当前余额
  color: string;
  kind?: AccountKind;   // 账户类型，缺省按 cash 处理
  bankName?: string;    // 银行名称，如「工商银行」
  cardType?: string;    // 卡类型，如「储蓄卡」「信用卡」
  cardTail?: string;    // 卡号后 4 位，如「7599」
}

/** 账本 */
export interface Ledger {
  id: string;
  name: string;
  icon: string;
  color: string;
  balance?: number;     // 账本结余（随记账联动）
}

/** 分类 */
export interface Category {
  id: string;
  name: string;
  icon: string;
  type: TxType;
  color: string;
}

/** 预算（按月的总预算 + 分类预算） */
export interface Budget {
  month: string;                  // YYYY-MM
  total: number;
  categoryBudgets: Record<string, number>;
}

/** 生活记录（待办/想法/心情） */
export interface LifeNote {
  id: string;
  kind: 'todo' | 'idea' | 'mood';
  content: string;
  mood?: string;        // mood 类型时的心情 emoji
  done?: boolean;       // todo 类型
  createdAt: number;
}

/** AI 服务配置（OpenAI 兼容格式） */
export interface AIConfig {
  baseUrl: string;      // 如 https://api.deepseek.com/v1
  apiKey: string;
  model: string;        // 如 deepseek-chat
  enabled: boolean;
  visionModel?: string; // 截图识别用视觉模型（可选，缺省用 model）
  smallModel?: string;  // 轻量文字判断（OCR 后分类/商户归类等）用的超小模型，省费用；缺省用 model
}

/** 语音转文字配置（OpenAI 兼容 /audio/transcriptions） */
export interface SpeechConfig {
  baseUrl: string;
  apiKey: string;
  model: string;        // 如 whisper-1
  enabled?: boolean;
}

export interface AppSettings {
  ai: AIConfig;
  speech: SpeechConfig;
  currency: string;
}

/** AI 拆分出的单笔结果（AI 指令版本额外带账户/日期/转账字段） */
export interface ParsedTransaction {
  type: TxType | 'transfer';
  amount: number;
  category: string;
  note?: string;
  /** 收支账户关键词（名称/银行/尾号），缺省用当前选中账户；transfer 用 from/to */
  account?: string;
  from?: string;
  to?: string;
  /** YYYY-MM-DD，缺省今天 */
  date?: string;
}

/** 截图识别结果（未落账前的中间结构） */
export interface ReceiptDraft {
  merchant?: string;    // 商户名
  amount?: number;      // 金额
  cardTail?: string;    // 银行卡尾号
  cardKeyword?: string; // 识别到的银行卡文字（如「工商银行储蓄卡」）
  category?: string;    // 粗判分类
  accountId?: string;   // 匹配到的账户 id（多张卡/无法匹配时为空，交用户选择）
  ledgerId: string;     // 归属账本（当前选中）
  rawText: string;      // 原始识别文本
}

/** 落账成功卡片的数据 */
export interface SuccessCardData {
  category: string;
  amount: number;
  merchant: string;
  accountLabel: string; // 如「工商银行储蓄卡尾号7599」
  ledgerName: string;
}
