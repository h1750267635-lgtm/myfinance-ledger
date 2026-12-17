// 全局主题：多套配色（黑金 / 蓝白 / 橙白 / 森绿白 / 暮紫白）
// 说明：
//  - `theme` 是「当前生效主题」的可变对象（保持同一引用，直接 import { theme } 的模块无需改）；
//  - 运行时切换由 appearance.tsx 的 AppearanceProvider 调用 applyTheme(key) 并触发重渲染；
//  - 各屏的 StyleSheet 已改为 makeStyles() 工厂，在渲染时读取当前 theme，因此切换后全局生效。

export type ThemeKey = 'black-gold' | 'blue-white' | 'orange-white' | 'mint-white' | 'violet-white';

export interface Theme {
  /** 强调色：主按钮 / 选中态 / 链接 / 激活图标 */
  primary: string;
  primaryDark: string;
  /** 浅强调底：胶囊标签 / 选中行 / 开关轨道 */
  primaryLight: string;
  /** 次要强调（如银行账户文字、转账金额） */
  goldSoft: string;
  /** 强调色上的文字 */
  onPrimary: string;
  income: string;
  expense: string;
  bg: string;
  card: string;
  surface2: string;
  border: string;
  shadow: string;
  text: string;
  textSub: string;
  headerBg: string;
  headerBorder: string;
  headerLabel: string;
  headerAmount: string;
  headerSub: string;
}

const BLACK_GOLD: Theme = {
  primary: '#D4AF37', primaryDark: '#B8952B', primaryLight: '#2E2716', goldSoft: '#F0D98A', onPrimary: '#1A1408',
  income: '#3DDC97', expense: '#FF6B6B',
  bg: '#0B0B0D', card: '#15161A', surface2: '#1F2026', border: '#2B2D34', shadow: '#00000080',
  text: '#F3EFE6', textSub: '#A6A29A',
  headerBg: '#15130E', headerBorder: '#3A2F14', headerLabel: '#C8B37A', headerAmount: '#F2D37A', headerSub: '#A89F8C',
};

// 蓝白：参考截图 6（白底 + 蓝字 + 浅蓝灰底）
const BLUE_WHITE: Theme = {
  primary: '#1F7AF0', primaryDark: '#1663C7', primaryLight: '#DFEBFF', goldSoft: '#2F6FD0', onPrimary: '#FFFFFF',
  income: '#0E9F6E', expense: '#E5484D',
  bg: '#EEF3FA', card: '#FFFFFF', surface2: '#E7EEF8', border: '#D9E3F0', shadow: '#0B1F3A14',
  text: '#16202E', textSub: '#5F6D80',
  headerBg: '#FFFFFF', headerBorder: '#D9E3F0', headerLabel: '#5C6B80', headerAmount: '#1B2A3D', headerSub: '#8492A6',
};

// 橙白：暖橙强调 + 奶白底
const ORANGE_WHITE: Theme = {
  primary: '#F26A1B', primaryDark: '#D4570C', primaryLight: '#FCE7D6', goldSoft: '#C2681F', onPrimary: '#FFFFFF',
  income: '#0E9F6E', expense: '#DE3F46',
  bg: '#FFF6EE', card: '#FFFFFF', surface2: '#F6EADF', border: '#F0DFCF', shadow: '#3A1C0614',
  text: '#2A2018', textSub: '#836F5E',
  headerBg: '#FFFFFF', headerBorder: '#F0DFCF', headerLabel: '#96755A', headerAmount: '#2A2018', headerSub: '#A28B77',
};

// 森绿白
const MINT_WHITE: Theme = {
  primary: '#12876A', primaryDark: '#0C6E55', primaryLight: '#DDF3EB', goldSoft: '#0F7A5E', onPrimary: '#FFFFFF',
  income: '#0E9F6E', expense: '#DC4C4C',
  bg: '#F1F8F4', card: '#FFFFFF', surface2: '#E6F1EA', border: '#D5E7DB', shadow: '#0B3A2814',
  text: '#152620', textSub: '#5C7268',
  headerBg: '#FFFFFF', headerBorder: '#D5E7DB', headerLabel: '#4F6F60', headerAmount: '#123024', headerSub: '#7E958A',
};

// 暮紫白
const VIOLET_WHITE: Theme = {
  primary: '#6D4FE0', primaryDark: '#5638C4', primaryLight: '#E9E3FF', goldSoft: '#5B44B8', onPrimary: '#FFFFFF',
  income: '#0E9F6E', expense: '#DB4A5A',
  bg: '#F5F2FF', card: '#FFFFFF', surface2: '#ECE7FA', border: '#E0D8F5', shadow: '#1F124A12',
  text: '#1F1A2E', textSub: '#665E7C',
  headerBg: '#FFFFFF', headerBorder: '#E0D8F5', headerLabel: '#62577F', headerAmount: '#221A3A', headerSub: '#8B82A3',
};

const themeMap: Record<ThemeKey, Theme> = {
  'black-gold': BLACK_GOLD,
  'blue-white': BLUE_WHITE,
  'orange-white': ORANGE_WHITE,
  'mint-white': MINT_WHITE,
  'violet-white': VIOLET_WHITE,
};

const categoryMap: Record<ThemeKey, string[]> = {
  'black-gold': ['#E6C15C', '#6FA8FF', '#FF7AA2', '#B7A99A', '#A78BFA', '#4DD0C3', '#8AA0FF', '#9AA3AD', '#5ED89B', '#FFB347', '#5CC8FF', '#D68BFF'],
  'blue-white': ['#1F7AF0', '#F2994A', '#22B07D', '#8E7CF0', '#E5605E', '#2FB5C9', '#F2B233', '#7C8BA1', '#4E8AF5', '#F2855A', '#42C0A5', '#9B8BF2'],
  'orange-white': ['#F26A1B', '#EFB23F', '#19A974', '#E0563F', '#8B6AE0', '#F09A4E', '#4EA8D8', '#9C8570', '#F58A4C', '#F2C15B', '#37B58A', '#A58BE8'],
  'mint-white': ['#12876A', '#EFB23F', '#4A9FE0', '#E0563F', '#8B6AE0', '#2FB5A0', '#6FBF73', '#8A9A8F', '#37B58A', '#F0A04B', '#5BB8D6', '#A58BE8'],
  'violet-white': ['#6D4FE0', '#F2994A', '#3E8BE8', '#2FAE86', '#E5605E', '#B07CF0', '#F2B233', '#8A84A6', '#9B7BF2', '#F2855A', '#42B5C9', '#C58BF2'],
};

export const THEME_OPTIONS: { key: ThemeKey; name: string; desc: string; swatch: string[] }[] = [
  { key: 'black-gold', name: '曜黑金', desc: '黑底 + 暖金强调', swatch: ['#0B0B0D', '#15130E', '#D4AF37', '#F2D37A'] },
  { key: 'blue-white', name: '晴空蓝白', desc: '白底 + 蓝色强调', swatch: ['#EEF3FA', '#FFFFFF', '#1F7AF0', '#DFEBFF'] },
  { key: 'orange-white', name: '暖橙奶白', desc: '奶白底 + 暖橙强调', swatch: ['#FFF6EE', '#FFFFFF', '#F26A1B', '#FCE7D6'] },
  { key: 'mint-white', name: '森绿白', desc: '淡绿底 + 墨绿强调', swatch: ['#F1F8F4', '#FFFFFF', '#12876A', '#DDF3EB'] },
  { key: 'violet-white', name: '暮紫白', desc: '淡紫底 + 紫罗兰强调', swatch: ['#F5F2FF', '#FFFFFF', '#6D4FE0', '#E9E3FF'] },
];

/** 当前生效主题（可变对象；applyTheme 会就地更新） */
export const theme: Theme = { ...BLACK_GOLD };

/** 当前生效主题 key（仅用于初始读取；状态以 AppearanceProvider 为准） */
export let currentThemeKey: ThemeKey = 'black-gold';

/** 图表 / 分类用色（随主题切换，保持同一数组引用） */
export const categoryColors: string[] = [...categoryMap['black-gold']];

export function isThemeKey(k: string): k is ThemeKey {
  return Object.prototype.hasOwnProperty.call(themeMap, k);
}

/** 应用主题：更新当前 theme / categoryColors 对象（不改引用，调用方负责触发重渲染） */
export function applyTheme(key: ThemeKey): void {
  const k = isThemeKey(key) ? key : 'black-gold';
  currentThemeKey = k;
  Object.assign(theme, themeMap[k]);
  categoryColors.length = 0;
  categoryColors.push(...categoryMap[k]);
}

/** 主题里 header 卡片上的金额对比：浅色主题的 headerAmount 就是深色，可直接用 */
export const themeNames: Record<ThemeKey, string> = THEME_OPTIONS.reduce((acc, t) => {
  acc[t.key] = t.name;
  return acc;
}, {} as Record<ThemeKey, string>);
