// 图标风格：根据「图标风格」设置渲染分类 / 账户图标。
// 五种风格：classic（Emoji）/ line（线性）/ solid（实心）/ badge（圆角徽章）/ dot（点阵）
// - line/solid/badge 用 Ionicons（已随 react-native-vector-icons 打包），单色、端正规整；
// - dot 用 7×7 点阵字符画（dotMasks.ts）经 react-native-svg 画圆点，颜色跟随主题；
// - 所有风格外层统一包一个 fixed 图标槽（宽高 = size * 1.6，居中），保证不同风格占用同一尺寸/视觉中心：
//   图标与文字各自居中（emoji 用 textAlign center + includeFontPadding:false + lineHeight size*1.15）。
import React from 'react';
import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { useAppearance, IconStyleKey } from '../appearance';
import { theme } from '../theme';
import { categoryDotMask, accountDotMask } from './dotMasks';

const CATEGORY_ICONS: Record<string, { line: string; solid: string }> = {
  餐饮: { line: 'restaurant-outline', solid: 'restaurant' },
  交通: { line: 'car-outline', solid: 'car' },
  购物: { line: 'cart-outline', solid: 'cart' },
  居家: { line: 'home-outline', solid: 'home' },
  娱乐: { line: 'game-controller-outline', solid: 'game-controller' },
  医疗: { line: 'medkit-outline', solid: 'medkit' },
  学习: { line: 'book-outline', solid: 'book' },
  其他: { line: 'cube-outline', solid: 'cube' },
  工资: { line: 'cash-outline', solid: 'cash' },
  奖金: { line: 'gift-outline', solid: 'gift' },
  理财: { line: 'trending-up-outline', solid: 'trending-up' },
  其他收入: { line: 'cash-outline', solid: 'cash' },
  转账: { line: 'swap-horizontal-outline', solid: 'swap-horizontal' },
};
const FALLBACK_CAT = { line: 'pricetag-outline', solid: 'pricetag' };

/** 取分类的 Ionicons 名称（line 用 outline；solid/badge 用 filled） */
export function categoryIconName(category: string, iconStyle: IconStyleKey): string {
  const def = CATEGORY_ICONS[category] || FALLBACK_CAT;
  return iconStyle === 'line' ? def.line : def.solid;
}

/** 统一图标槽：宽高 = round(size * 1.6)，内容居中（四种既有风格 + 点阵共用） */
function IconSlot({ size, children }: { size: number; children: React.ReactNode }) {
  const slot = Math.round(size * 1.6);
  return <View style={{ width: slot, height: slot, alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}

/** 点阵图案：7×7 字符画 → 圆点（每格中心一个点，半径 ≈ 0.34 格） */
function DotGlyph({ mask, size, color }: { mask: string[]; size: number; color: string }) {
  const n = mask.length || 7;
  const pitch = size / n;
  const r = Math.max(0.8, pitch * 0.34);
  const dots: React.ReactNode[] = [];
  mask.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '#') {
        dots.push(<Circle key={`${x}-${y}`} cx={(x + 0.5) * pitch} cy={(y + 0.5) * pitch} r={r} fill={color} />);
      }
    }
  });
  return <Svg width={size} height={size}>{dots}</Svg>;
}

/** 徽章（badge）的浅色圆角底 + 单色图标 */
function Badge({ size, tint, iconName }: { size: number; tint: string; iconName: string }) {
  const box = Math.round(size * 1.55);
  return (
    <View style={{
      width: box, height: box, borderRadius: Math.round(box * 0.3),
      backgroundColor: theme.primaryLight, alignItems: 'center', justifyContent: 'center',
    }}>
      <Ionicons name={iconName} size={Math.round(size * 0.86)} color={tint} />
    </View>
  );
}

export function CategoryIcon({ name, emoji, size = 24, color, forceStyle, style }: {
  name: string; emoji?: string; size?: number; color?: string; forceStyle?: IconStyleKey; style?: StyleProp<ViewStyle>;
}) {
  const { iconStyle: ctxStyle } = useAppearance();
  const iconStyle = forceStyle || ctxStyle;
  const tint = color || theme.primary;

  let glyph: React.ReactNode;
  if (iconStyle === 'classic') {
    glyph = (
      <Text style={{
        fontSize: size, lineHeight: Math.round(size * 1.15), textAlign: 'center',
        includeFontPadding: false, color: tint,
      }}>
        {emoji || '🏷️'}
      </Text>
    );
  } else if (iconStyle === 'dot') {
    glyph = <DotGlyph mask={categoryDotMask(name)} size={Math.round(size * 1.15)} color={tint} />;
  } else if (iconStyle === 'badge') {
    glyph = <Badge size={size} tint={tint} iconName={categoryIconName(name, iconStyle)} />;
  } else {
    glyph = <Ionicons name={categoryIconName(name, iconStyle)} size={size} color={tint} />;
  }

  return <View style={[{ alignItems: 'center', justifyContent: 'center' }, style]}><IconSlot size={size}>{glyph}</IconSlot></View>;
}

const ACCOUNT_BANK = { line: 'card-outline', solid: 'card' };
const ACCOUNT_CASH = { line: 'cash-outline', solid: 'cash' };
const ACCOUNT_WALLET = { line: 'wallet-outline', solid: 'wallet' };

function accountIconName(kind: string | undefined, name: string, iconStyle: IconStyleKey): string {
  let def = ACCOUNT_WALLET;
  if (kind === 'bank' || name.includes('银行') || name.includes('信用卡')) def = ACCOUNT_BANK;
  else if (kind === 'cash' || name.includes('现金')) def = ACCOUNT_CASH;
  return iconStyle === 'line' ? def.line : def.solid;
}

export function AccountIcon({ account, size = 24, color, forceStyle, style }: {
  account: { kind?: string; name: string; icon?: string }; size?: number; color?: string; forceStyle?: IconStyleKey; style?: StyleProp<ViewStyle>;
}) {
  const { iconStyle: ctxStyle } = useAppearance();
  const iconStyle = forceStyle || ctxStyle;
  const tint = color || theme.primary;

  let glyph: React.ReactNode;
  if (iconStyle === 'classic') {
    glyph = (
      <Text style={{
        fontSize: size, lineHeight: Math.round(size * 1.15), textAlign: 'center',
        includeFontPadding: false, color: tint,
      }}>
        {account.icon || '💳'}
      </Text>
    );
  } else if (iconStyle === 'dot') {
    glyph = <DotGlyph mask={accountDotMask(account.kind, account.name)} size={Math.round(size * 1.15)} color={tint} />;
  } else if (iconStyle === 'badge') {
    glyph = <Badge size={size} tint={tint} iconName={accountIconName(account.kind, account.name, iconStyle)} />;
  } else {
    glyph = <Ionicons name={accountIconName(account.kind, account.name, iconStyle)} size={size} color={tint} />;
  }

  return <View style={[{ alignItems: 'center', justifyContent: 'center' }, style]}><IconSlot size={size}>{glyph}</IconSlot></View>;
}
