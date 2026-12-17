// 多套配色 / 主题切换的纯逻辑单测（不涉及渲染）
import { applyTheme, isThemeKey, THEME_OPTIONS, theme, categoryColors } from '../src/theme';

afterEach(() => { applyTheme('black-gold'); });

describe('多套配色方案', () => {
  it('至少包含黑金、蓝白、橙白三套', () => {
    const keys = THEME_OPTIONS.map(t => t.key);
    expect(keys).toEqual(expect.arrayContaining(['black-gold', 'blue-white', 'orange-white']));
    expect(keys.length).toBeGreaterThanOrEqual(3);
  });

  it('applyTheme 就地更新同一个 theme 对象（保证 import { theme } 的模块同步生效）', () => {
    const ref = theme;
    applyTheme('blue-white');
    expect(theme).toBe(ref);
    expect(theme.primary).toBe('#1F7AF0');
    expect(theme.bg).toBe('#EEF3FA');
    applyTheme('orange-white');
    expect(theme.primary).toBe('#F26A1B');
    expect(theme.bg).toBe('#FFF6EE');
  });

  it('切换主题时 categoryColors 同步更新（同一数组引用）', () => {
    const arr = categoryColors;
    applyTheme('blue-white');
    expect(categoryColors).toBe(arr);
    expect(categoryColors[0]).toBe('#1F7AF0');
    applyTheme('black-gold');
    expect(categoryColors[0]).toBe('#E6C15C');
  });

  it('主题名可读（曜黑金 / 晴空蓝白 / 暖橙奶白 …）', () => {
    const names = THEME_OPTIONS.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining(['曜黑金', '晴空蓝白', '暖橙奶白']));
  });

  it('非法/未知 key 回退黑金；isThemeKey 判定', () => {
    applyTheme('no-such-theme' as any);
    expect(theme.bg).toBe('#0B0B0D');
    expect(isThemeKey('blue-white')).toBe(true);
    expect(isThemeKey('no-such-theme')).toBe(false);
  });

  it('浅色主题的强对比：主色按钮文字 onPrimary 与其底色不同；headerAmount 与 headerBg 不同', () => {
    for (const t of THEME_OPTIONS) {
      applyTheme(t.key);
      expect(theme.onPrimary.toLowerCase()).not.toBe(theme.primary.toLowerCase());
      expect(theme.headerAmount.toLowerCase()).not.toBe(theme.headerBg.toLowerCase());
      expect(theme.text.toLowerCase()).not.toBe(theme.bg.toLowerCase());
    }
  });
});
