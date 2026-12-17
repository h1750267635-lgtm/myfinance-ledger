// 外观（主题 + 图标风格）状态：持久化、切换与订阅。
// - 配色方案：黑金 / 蓝白 / 橙白 / 森绿白 / 暮紫白
// - 图标风格：经典 Emoji / 线性 / 实心 / 圆角徽章
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyTheme, isThemeKey, ThemeKey } from './theme';

export type IconStyleKey = 'classic' | 'line' | 'solid' | 'badge' | 'dot';

export const ICON_STYLE_OPTIONS: { key: IconStyleKey; name: string; desc: string }[] = [
  { key: 'classic', name: '经典 Emoji', desc: '分类与账户用彩色表情' },
  { key: 'line', name: '线性图标', desc: '细线单色，规整统一' },
  { key: 'solid', name: '实心图标', desc: '纯色填充，清晰直接' },
  { key: 'badge', name: '圆角徽章', desc: '浅色圆角底 + 单色图标，最规整' },
  { key: 'dot', name: '点阵图标', desc: '7×7 点阵，端正醒目' },
];

const THEME_STORAGE = '@mf/theme';
const ICON_STORAGE = '@mf/iconStyle';

function isIconStyleKey(k: string): k is IconStyleKey {
  return k === 'classic' || k === 'line' || k === 'solid' || k === 'badge' || k === 'dot';
}

export interface Appearance {
  themeKey: ThemeKey;
  iconStyle: IconStyleKey;
  setThemeKey: (k: ThemeKey) => void;
  setIconStyle: (k: IconStyleKey) => void;
}

const Ctx = createContext<Appearance | null>(null);

export async function loadAppearance(): Promise<{ themeKey: ThemeKey; iconStyle: IconStyleKey }> {
  let themeKey: ThemeKey = 'black-gold';
  let iconStyle: IconStyleKey = 'classic';
  try {
    const t = await AsyncStorage.getItem(THEME_STORAGE);
    if (t && isThemeKey(t)) themeKey = t;
    const i = await AsyncStorage.getItem(ICON_STORAGE);
    if (i && isIconStyleKey(i)) iconStyle = i;
  } catch { /* 读取失败用默认 */ }
  return { themeKey, iconStyle };
}

export function AppearanceProvider({
  initialThemeKey, initialIconStyle, children,
}: { initialThemeKey: ThemeKey; initialIconStyle: IconStyleKey; children: React.ReactNode }) {
  const [themeKey, setThemeKeyState] = useState<ThemeKey>(initialThemeKey);
  const [iconStyle, setIconStyleState] = useState<IconStyleKey>(initialIconStyle);

  const setThemeKey = useCallback((k: ThemeKey) => {
    applyTheme(k);                       // 先改当前 theme（同步），再触发重渲染
    setThemeKeyState(k);
    AsyncStorage.setItem(THEME_STORAGE, k).catch(() => {});
  }, []);
  const setIconStyle = useCallback((k: IconStyleKey) => {
    setIconStyleState(k);
    AsyncStorage.setItem(ICON_STORAGE, k).catch(() => {});
  }, []);

  const value = useMemo(() => ({ themeKey, iconStyle, setThemeKey, setIconStyle }),
    [themeKey, iconStyle, setThemeKey, setIconStyle]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppearance(): Appearance {
  const v = useContext(Ctx);
  if (v) return v;
  return { themeKey: 'black-gold', iconStyle: 'classic', setThemeKey: () => {}, setIconStyle: () => {} };
}

/** 用当前主题的 StyleSheet 工厂；主题切换时自动重算 */
export function useThemedStyles<T>(make: () => T): T {
  const { themeKey } = useAppearance();
  // 主题切换（themeKey 变）→ 重算样式；make 读的是全局可变 theme
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(make, [themeKey]);
}
