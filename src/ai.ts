// AI 能力封装：统一走 OpenAI 兼容的 /chat/completions 接口
// 兼容 DeepSeek / OpenAI / 通义 / 智谱 / 本地 Ollama 等任何 OpenAI 格式服务

import { AIConfig, ParsedTransaction, Transaction, Budget } from './types';
import { getCategories } from './storage';

interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

interface ChatResponse {
  choices?: { message?: { content?: string } }[];
  error?: { message?: string };
}

function normalizeUrl(baseUrl: string): string {
  let u = baseUrl.trim().replace(/\/+$/, '');
  if (!/\/chat\/completions$/.test(u)) {
    u = `${u}/chat/completions`;
  }
  return u;
}

/** 调用 OpenAI 兼容的 chat 接口，返回文本；model 缺省用 config.model */
export async function chat(config: AIConfig, system: string, user: string, model?: string): Promise<string> {
  if (!config.enabled || !config.apiKey) {
    throw new Error('请先在「设置」中启用 AI 并填写 API Key');
  }
  const useModel = model || config.model;
  const resp = await fetch(normalizeUrl(config.baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: useModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ] as ChatMessage[],
      temperature: 0.2,
      stream: false,
    }),
  });
  const data = (await resp.json()) as ChatResponse;
  if (!resp.ok || data.error) {
    throw new Error(data.error?.message || `API 请求失败 HTTP ${resp.status}`);
  }
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI 未返回内容');
  return content;
}

/** 从 AI 回复中提取 JSON（容忍 markdown 代码块包裹） */
export function extractJson(text: string): any {
  let s = text.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.search(/[\[{]/);
  if (start < 0) throw new Error('AI 回复中没有 JSON');
  const openChar = s[start];
  const closeChar = openChar === '[' ? ']' : '}';
  const end = s.lastIndexOf(closeChar);
  if (end < start) throw new Error('AI 回复 JSON 不完整');
  return JSON.parse(s.slice(start, end + 1));
}

/** 一句话记多笔：把自然语言拆成多笔收支 */
export async function parseMultiTransactions(
  text: string, config: AIConfig,
): Promise<ParsedTransaction[]> {
  const categories = await getCategories();
  const catList = categories.map(c => `${c.name}(${c.type === 'expense' ? '支出' : '收入'})`).join('、');
  const system = [
    '你是记账助手。把用户一句话里的每一笔收支拆成结构化 JSON 数组。',
    `可用分类：${catList}。分类必须从中选择，优先匹配语义最接近的。`,
    '每笔输出：{"type":"expense或income","amount":数字,"category":"分类名","note":"简短备注"}',
    '只输出 JSON 数组，不要任何解释文字。金额原样保留数字。',
    '示例：用户说"午餐30打车15发工资5000" → [{"type":"expense","amount":30,"category":"餐饮","note":"午餐"},{"type":"expense","amount":15,"category":"交通","note":"打车"},{"type":"income","amount":5000,"category":"工资","note":"工资"}]',
  ].join('\n');
  const raw = await chat(config, system, text);
  const parsed = extractJson(raw);
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr.map((item: any): ParsedTransaction => ({
    type: item.type === 'income' ? 'income' : 'expense',
    amount: Math.abs(Number(item.amount) || 0),
    category: String(item.category || '其他'),
    note: item.note ? String(item.note) : undefined,
  })).filter((t: ParsedTransaction) => t.amount > 0);
}

/** 自动分类单笔交易的备注 */
export async function autoCategorize(
  note: string, config: AIConfig,
): Promise<{ category: string; type: 'expense' | 'income' }> {
  const categories = await getCategories();
  const catList = categories.map(c => c.name).join('、');
  const system = `你是记账分类助手。从分类列表 [${catList}] 中为消费内容选一个最合适的分类。只输出 JSON：{"category":"分类名","type":"expense或income"}`;
  const raw = await chat(config, system, note || '未命名消费');
  const parsed = extractJson(raw);
  return {
    category: String(parsed.category || '其他'),
    type: parsed.type === 'income' ? 'income' : 'expense',
  };
}

/** AI 分析消费，生成中文理财建议 */
export async function analyzeSpending(
  transactions: Transaction[], budget: Budget | undefined, config: AIConfig,
): Promise<string> {
  const recent = transactions.filter(t => t.type !== 'transfer').slice(0, 50).map(t =>
    `${new Date(t.createdAt).toLocaleDateString('zh-CN')} ${t.type === 'expense' ? '支出' : '收入'} ${t.amount}元 ${t.category} ${t.note || ''}`,
  ).join('\n');
  const totalBudget = budget ? `本月总预算 ${budget.total} 元。` : '未设置本月预算。';
  const system = [
    '你是个人理财助手，用亲切、简洁、鼓励的中文口吻分析消费。',
    '基于用户最近的账单数据，给出：1)消费结构特点 2)可节省的地方 3)具体可执行的省钱建议。',
    '控制在 250 字以内，分点清晰，不要使用 markdown 标题符号，可用 emoji。',
    totalBudget,
  ].join('\n');
  return chat(config, system, recent || '最近还没有账单记录');
}

/** AI 推荐月度预算 */
export async function recommendBudget(
  transactions: Transaction[], config: AIConfig,
): Promise<{ total: number; byCategory: Record<string, number> }> {
  const recent = transactions.filter(t => t.type !== 'transfer').slice(0, 100).map(t =>
    `${t.type} ${t.amount} ${t.category}`,
  ).join('\n');
  const system = [
    '你是预算规划助手。根据用户历史消费，推荐下月的合理总预算和各分类预算。',
    '输出 JSON：{"total":数字,"byCategory":{"分类名":数字}}',
    '预算应略低于历史平均支出以鼓励节约，但不要低于 70%。只输出 JSON。',
  ].join('\n');
  const raw = await chat(config, system, recent || '没有历史数据，给出新手合理预算');
  const parsed = extractJson(raw);
  return {
    total: Number(parsed.total) || 3000,
    byCategory: parsed.byCategory && typeof parsed.byCategory === 'object' ? parsed.byCategory : {},
  };
}

/**
 * OCR 文字之后的轻量判断：用「小模型」判断这段商户/支付文字属于哪个消费类别。
 * 会优先用 config.smallModel（超小中文模型，省费用），未配置时退回 config.model。
 * 返回命中的类别名；未命中返回 undefined，调用方可回退到本地关键词规则。
 */
export async function classifyBySmallModel(text: string, config: AIConfig): Promise<string | undefined> {
  const categories = (await getCategories()).filter(c => c.type === 'expense');
  const catList = categories.map(c => c.name).join('、');
  const system = `你是消费分类助手。根据商户或支付文字，从类别 [${catList}] 中选一个最合适的。只输出类别名，不要解释。`;
  const raw = await chat(config, system, `文字：${text.slice(0, 300)}`, config.smallModel?.trim() || config.model);
  const out = (raw || '').trim();
  const hit = categories.find(c => out.includes(c.name) || out === c.name);
  return hit ? hit.name : undefined;
}
