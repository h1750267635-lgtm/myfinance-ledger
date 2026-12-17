/**
 * 我的记账 (MyFinanceLedger) —— React Native 记账 App
 * 功能：手动 / 语音 / 一句话多笔记账，多账本、资产管理、智能预算、AI 理财助手、生活记录。
 * Android / iOS 共用同一份 JavaScript/TypeScript 代码。
 */
import React, { useEffect, useState } from 'react';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { ActivityIndicator, View, Text, StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableScreens } from 'react-native-screens';
import Ionicons from 'react-native-vector-icons/Ionicons';

import { initStorage } from './src/storage';
import { theme, applyTheme, ThemeKey } from './src/theme';
import { AppearanceProvider, loadAppearance, useAppearance, IconStyleKey } from './src/appearance';
import HomeScreen from './src/screens/HomeScreen';
import LedgerScreen from './src/screens/LedgerScreen';
import AnalysisScreen from './src/screens/AnalysisScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { DialogHost } from './src/components/AppDialog';
import { ToastHost } from './src/components/AppToast';
import { IslandHost } from './src/components/DynamicIsland';
import { startSeamlessBridge } from './src/seamless';

const Tab = createBottomTabNavigator();

// 关闭 react-native-screens 的原生 Screen 容器：四个 Tab 全是 JS 页面，不需要它；
// 开着时 RNSScreen 会按系统外观（深色模式）接管状态栏样式，浅色主题下首页会变成白字看不见，
// 关闭后统一由下面 <StatusBar> 按 App 自己的主题决定深/浅色。
enableScreens(false);

function Bootstrap() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { themeKey, iconStyle } = useAppearance();

  useEffect(() => {
    initStorage().then(() => setReady(true)).catch(e => setError(String(e)));
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.bg }}>
        <Text style={{ color: theme.expense }}>初始化失败：{error}</Text>
      </View>
    );
  }
  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.bg }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={{ marginTop: 12, color: theme.textSub }}>正在打开账本…</Text>
      </View>
    );
  }

  const dark = themeKey === 'black-gold';
  const navTheme = {
    ...DarkTheme,
    dark,
    colors: {
      ...DarkTheme.colors,
      primary: theme.primary,
      background: theme.bg,
      card: theme.card,
      text: theme.text,
      border: theme.border,
      notification: theme.expense,
    },
  };

  return (
    <>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <NavigationContainer theme={navTheme}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            tabBarIcon: ({ color, size }) => {
              const base: Record<string, string> = {
                记账: 'add-circle',
                账本: 'wallet',
                分析: 'bar-chart',
                设置: 'settings',
              };
              const name = base[route.name] || 'help';
              // 线性/经典/点阵 → outline；实心/徽章 → filled（底栏图标不画点阵，保持系统图标清晰）
              const useOutline = iconStyle === 'classic' || iconStyle === 'line' || iconStyle === 'dot';
              return <Ionicons name={useOutline ? `${name}-outline` : name} size={size} color={color} />;
            },
            tabBarActiveTintColor: theme.primary,
            tabBarInactiveTintColor: theme.textSub,
            tabBarStyle: { backgroundColor: theme.card, borderTopColor: theme.border, height: 60, paddingBottom: 6 },
            headerStyle: { backgroundColor: theme.card },
            headerTintColor: theme.text,
            headerTitleStyle: { fontWeight: '700' },
          })}
        >
          <Tab.Screen name="记账" component={HomeScreen} options={{ headerShown: false }} />
          <Tab.Screen name="账本" component={LedgerScreen} />
          <Tab.Screen name="分析" component={AnalysisScreen} />
          <Tab.Screen name="设置" component={SettingsScreen} />
        </Tab.Navigator>
      </NavigationContainer>
    </>
  );
}

export default function App() {
  const [boot, setBoot] = useState<{ themeKey: ThemeKey; iconStyle: IconStyleKey } | null>(null);

  useEffect(() => {
    (async () => {
      const a = await loadAppearance();
      applyTheme(a.themeKey);        // 首次渲染前先把 theme 设成已保存的配色
      setBoot(a);
    })();
  }, []);

  // 无感记账桥（在 IslandHost 挂载之后才启动，保证「后台自动入账」结果能用灵动岛提示）
  useEffect(() => {
    if (!boot) return undefined;
    return startSeamlessBridge();
  }, [boot]);

  if (!boot) {
    // 读取外观设置期间用中性深色兜底，避免闪一下黑金再变白
    return <View style={{ flex: 1, backgroundColor: '#0B0B0D' }} />;
  }

  return (
    <AppearanceProvider initialThemeKey={boot.themeKey} initialIconStyle={boot.iconStyle}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <Bootstrap />
          <DialogHost />
          <ToastHost />
          <IslandHost />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </AppearanceProvider>
  );
}
