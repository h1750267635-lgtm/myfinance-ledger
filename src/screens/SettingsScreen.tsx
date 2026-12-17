// 设置页：AI 功能与语音转写（面向普通用户，技术参数收进「高级设置」）
import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet,
  Switch, Linking,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { theme, THEME_OPTIONS } from '../theme';
import { useThemedStyles, useAppearance, ICON_STYLE_OPTIONS } from '../appearance';
import { showDialog } from '../components/AppDialog';
import { showToast } from '../components/AppToast';
import { ScreenKeyboardAvoid } from '../components/KeyboardAvoid';
import { CategoryIcon } from '../components/AppIcon';
import { showIslandAnalyzing, showIslandSuccess, hideIsland } from '../components/DynamicIsland';
import { AppSettings } from '../types';
import { getSettings, saveSettings, DEFAULT_SETTINGS } from '../storage';
import { isSeamlessEnabled, setSeamlessEnabled, seamlessListenerSupported } from '../seamless';
import { getSeamlessGuide } from '../seamlessGuide';

export default function SettingsScreen() {
  const styles = useThemedStyles(makeStyles);
  const { themeKey, setThemeKey, iconStyle, setIconStyle } = useAppearance();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [testing, setTesting] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [seamlessOn, setSeamlessOn] = useState(false);
  // 自动识别平台/系统版本/机型 → 对应的无感记账引导（iOS 与 Android 文案不同）
  const guide = useMemo(() => getSeamlessGuide(), []);

  useFocusEffect(useCallback(() => {
    getSettings().then(setSettings);
    isSeamlessEnabled().then(setSeamlessOn);
  }, []));

  async function toggleSeamless(v: boolean) {
    const res = await setSeamlessEnabled(v);
    if (!res.ok) {
      showDialog('无法切换无感记账', res.reason || '请稍后重试');
      return;
    }
    setSeamlessOn(v);
    showToast(v ? '已开启无感记账：在支付页截屏即可自动入账' : '已关闭无感记账');
  }

  function updateAI(patch: Partial<AppSettings['ai']>) {
    setSettings(s => ({ ...s, ai: { ...s.ai, ...patch } }));
  }
  function updateSpeech(patch: Partial<AppSettings['speech']>) {
    setSettings(s => ({ ...s, speech: { ...s.speech, ...patch } }));
  }

  async function save() {
    await saveSettings(settings);
    showToast('设置已保存');
  }

  async function testConnection() {
    if (!settings.ai.apiKey) { showDialog('还没有填写 API Key', '请先在「高级设置」里填入 API Key，再测试连接。'); return; }
    setTesting(true);
    try {
      const url = settings.ai.baseUrl.replace(/\/+$/, '').replace(/\/chat\/completions$/, '') + '/chat/completions';
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.ai.apiKey}`,
        },
        body: JSON.stringify({
          model: settings.ai.model,
          messages: [{ role: 'user', content: '回复"OK"两个字即可' }],
          // deepseek-flash 会先消耗 reasoning tokens，10 太小会导致 content 为空；给足预算
          max_tokens: 128,
        }),
      });
      const data = await resp.json() as any;
      if (resp.ok) {
        updateAI({ enabled: true });
        await saveSettings({ ...settings, ai: { ...settings.ai, enabled: true } });
        showToast(`连接成功，模型回复：${data.choices?.[0]?.message?.content || '(空)'}`);
      } else {
        showDialog('连接失败', data.error?.message || `HTTP ${resp.status}`);
      }
    } catch (e) {
      showDialog('连接失败', String(e));
    } finally { setTesting(false); }
  }

  const presets = [
    { name: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-flash' },
    { name: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { name: '智谱 GLM', url: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    { name: '本地 Ollama', url: 'http://10.0.2.2:11434/v1', model: 'qwen2.5' },
  ];

  function applyPreset(p: typeof presets[0]) {
    updateAI({ baseUrl: p.url, model: p.model });
    showToast(`${p.name} 的接入参数已填入，请补充 API Key`);
  }

  return (
    <View style={styles.root}>
      <ScreenKeyboardAvoid>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
        {/* 配色方案 */}
        <Text style={styles.sectionTitle}>🎨 配色方案</Text>
        <Text style={styles.sectionDesc}>点击切换，立即生效并记住你的选择。当前：{THEME_OPTIONS.find(t => t.key === themeKey)?.name || '曜黑金'}</Text>
        <View style={styles.themeGrid}>
          {THEME_OPTIONS.map(t => {
            const active = t.key === themeKey;
            return (
              <TouchableOpacity key={t.key} style={[styles.themeCard, active && styles.optActive]} onPress={() => setThemeKey(t.key)}>
                <View style={styles.themeSwatchRow}>
                  {t.swatch.map(c => <View key={c} style={[styles.themeSwatch, { backgroundColor: c }]} />)}
                </View>
                <Text style={[styles.themeName, active && styles.optNameActive]}>{t.name}</Text>
                <Text style={styles.themeDesc}>{t.desc}</Text>
                {active ? <Ionicons name="checkmark-circle" size={16} color={theme.primary} style={styles.themeCheck} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 图标风格 */}
        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>🧩 图标风格</Text>
        <Text style={styles.sectionDesc}>分类与账户图标的样式；底栏图标也会跟随「线性 / 实心」切换。</Text>
        <View style={styles.iconGrid}>
          {ICON_STYLE_OPTIONS.map(o => {
            const active = o.key === iconStyle;
            return (
              <TouchableOpacity key={o.key} style={[styles.iconCard, active && styles.optActive]} onPress={() => setIconStyle(o.key)}>
                <View style={styles.iconPreviewRow}>
                  <CategoryIcon name="餐饮" emoji="🍜" size={22} forceStyle={o.key} />
                  <CategoryIcon name="购物" emoji="🛍️" size={22} forceStyle={o.key} />
                  <CategoryIcon name="工资" emoji="💰" size={22} forceStyle={o.key} />
                </View>
                <Text style={[styles.themeName, active && styles.optNameActive]}>{o.name}</Text>
                <Text style={styles.themeDesc}>{o.desc}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 灵动岛状态预览 */}
        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>🏝️ 灵动岛状态预览</Text>
        <Text style={styles.sectionDesc}>「截图记账」识别时会显示「分析中…」；记账成功后显示「记账成功」卡（含金额、商户/地点、支付卡片）。</Text>
        <View style={styles.islandPreviewRow}>
          <TouchableOpacity style={styles.previewBtn} onPress={() => { showIslandAnalyzing(); setTimeout(() => hideIsland(), 4000); }}>
            <Text style={styles.previewBtnText}>预览：分析中…</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.previewBtn} onPress={() => showIslandSuccess({ amount: 19.8, merchant: '荣星家悦超市', category: '购物', accountLabel: '工商银行储蓄卡尾号7599', count: 2, totalExpense: 39.6 })}>
            <Text style={styles.previewBtnText}>预览：记账成功</Text>
          </TouchableOpacity>
        </View>

        {/* 无感记账 */}
        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>🪄 无感记账（自动识别截屏）</Text>
        <Text style={styles.sectionDesc}>{guide.summary}</Text>

        {guide.platform === 'android' ? (
          <View style={styles.card}>
            <View style={[styles.switchRow, { marginBottom: 0 }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={styles.label}>后台监听新截屏并自动记账</Text>
                <Text style={styles.switchHint}>
                  {seamlessListenerSupported
                    ? (seamlessOn ? '已开启（会常驻一条低优先级「无感记账已开启」通知）' : '未开启')
                    : '当前安装包不包含后台监听模块'}
                </Text>
              </View>
              <Switch
                value={seamlessOn}
                disabled={!seamlessListenerSupported}
                onValueChange={toggleSeamless}
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor={seamlessOn ? theme.onPrimary : theme.textSub}
              />
            </View>
          </View>
        ) : null}

        {/* 使用引导：按自动识别到的平台 / 系统版本 / 机型显示对应步骤（Android 与 iOS 两套） */}
        <View style={styles.card}>
          <View style={styles.guideHead}>
            <Text style={styles.label}>使用引导</Text>
            <Text style={styles.guideDetected} numberOfLines={1}>已识别：{guide.detectedLabel || '未知设备'}</Text>
          </View>
          {!guide.supported && guide.unsupportedText ? (
            <Text style={[styles.switchHint, { marginTop: 8 }]}>{guide.unsupportedText}</Text>
          ) : null}
          {guide.steps.map((s, i) => (
            <View key={i} style={styles.guideStep}>
              <View style={styles.guideStepNum}><Text style={styles.guideStepNumText}>{i + 1}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.guideStepTitle}>{s.title}</Text>
                <Text style={styles.guideStepText}>{s.detail}</Text>
              </View>
            </View>
          ))}
          {guide.permissionNote ? (
            <Text style={styles.guidePermission}>⚠️ {guide.permissionNote}</Text>
          ) : null}
          {guide.notes.length > 0 ? <View style={styles.guideDivider} /> : null}
          {guide.notes.map((n, i) => (
            <Text key={i} style={styles.guideNote}>· {n}</Text>
          ))}
        </View>

        {/* AI 功能 */}
        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>🤖 AI 功能</Text>
        <Text style={styles.sectionDesc}>
          用于「一句话记多笔」「AI 指令」「自动分类」「智能预算推荐」「AI 理财分析」。开启后由你配置的 AI 服务处理文字。
        </Text>

        <View style={styles.card}>
          <View style={[styles.switchRow, { marginBottom: 0 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.label}>启用 AI 功能</Text>
              <Text style={styles.switchHint}>
                {settings.ai.apiKey ? '已配置密钥 · 模型 ' + (settings.ai.model || '—') : '尚未配置：展开下方「高级设置」填入 API Key 与模型'}
              </Text>
            </View>
            <Switch
              value={settings.ai.enabled}
              onValueChange={v => updateAI({ enabled: v })}
              trackColor={{ false: theme.border, true: theme.primary }}
              thumbColor={settings.ai.enabled ? theme.onPrimary : theme.textSub}
            />
          </View>

          {/* 高级设置（默认折叠） */}
          <TouchableOpacity style={styles.advToggle} onPress={() => setShowAdvanced(v => !v)}>
            <Text style={styles.advToggleText}>高级设置（API 地址 / 密钥 / 模型）</Text>
            <Ionicons name={showAdvanced ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSub} />
          </TouchableOpacity>

          {showAdvanced && (
            <View>
              <Text style={styles.fieldLabel}>服务商预设</Text>
              <View style={styles.presetRow}>
                {presets.map(p => (
                  <TouchableOpacity key={p.name} style={styles.presetBtn} onPress={() => applyPreset(p)}>
                    <Text style={styles.presetText}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>API 地址 (Base URL)</Text>
              <TextInput
                style={styles.input}
                value={settings.ai.baseUrl}
                onChangeText={v => updateAI({ baseUrl: v })}
                placeholder="https://api.deepseek.com/v1"
                placeholderTextColor={theme.textSub}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={styles.fieldLabel}>API Key</Text>
              <TextInput
                style={styles.input}
                value={settings.ai.apiKey}
                onChangeText={v => updateAI({ apiKey: v })}
                placeholder="sk-..."
                placeholderTextColor={theme.textSub}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />

              <Text style={styles.fieldLabel}>模型名称</Text>
              <TextInput
                style={styles.input}
                value={settings.ai.model}
                onChangeText={v => updateAI({ model: v })}
                placeholder="deepseek-flash"
                placeholderTextColor={theme.textSub}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={styles.fieldLabel}>视觉模型（截图识别用，留空则用上面模型）</Text>
              <TextInput
                style={styles.input}
                value={settings.ai.visionModel || ''}
                onChangeText={v => updateAI({ visionModel: v })}
                placeholder="如 qwen-vl-max / gpt-4o（需支持图片输入）"
                placeholderTextColor={theme.textSub}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={styles.fieldLabel}>轻量判断小模型（OCR 后分类用，留空用上面模型）</Text>
              <TextInput
                style={styles.input}
                value={settings.ai.smallModel || ''}
                onChangeText={v => updateAI({ smallModel: v })}
                placeholder="如 glm-4-flash / qwen-turbo / deepseek-flash"
                placeholderTextColor={theme.textSub}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <TouchableOpacity style={styles.testBtn} onPress={testConnection} disabled={testing}>
                <Text style={styles.testBtnText}>{testing ? '测试中…' : '🔌 测试连接'}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* 语音配置 */}
        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>🎤 语音录入金额</Text>
        <Text style={styles.sectionDesc}>在记账页点「语音录金额」，说完自动填入金额字段。需要支持 /audio/transcriptions 的语音转写服务。</Text>
        <View style={styles.card}>
          <View style={[styles.switchRow, { marginBottom: 0 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.label}>启用语音转写</Text>
              <Text style={styles.switchHint}>
                {settings.speech.enabled && settings.speech.apiKey ? '已开启' : '未开启（未开启时首页语音按钮会引导你去设置）'}
              </Text>
            </View>
            <Switch value={!!settings.speech.enabled} onValueChange={v => updateSpeech({ enabled: v })}
              trackColor={{ false: theme.border, true: theme.primary }} thumbColor={settings.speech.enabled ? theme.onPrimary : theme.textSub} />
          </View>
          {showAdvanced && (
            <View>
              <Text style={styles.fieldLabel}>API 地址</Text>
              <TextInput style={styles.input} value={settings.speech.baseUrl} onChangeText={v => updateSpeech({ baseUrl: v })} autoCapitalize="none" autoCorrect={false} />
              <Text style={styles.fieldLabel}>API Key</Text>
              <TextInput style={styles.input} value={settings.speech.apiKey} onChangeText={v => updateSpeech({ apiKey: v })} autoCapitalize="none" autoCorrect={false} secureTextEntry />
              <Text style={styles.fieldLabel}>模型</Text>
              <TextInput style={styles.input} value={settings.speech.model} onChangeText={v => updateSpeech({ model: v })} autoCapitalize="none" autoCorrect={false} />
            </View>
          )}
        </View>

        <TouchableOpacity style={styles.saveBtn} onPress={save}>
          <Text style={styles.saveBtnText}>保存设置</Text>
        </TouchableOpacity>

        <View style={styles.aboutBox}>
          <Text style={styles.aboutTitle}>我的记账 v1.0</Text>
          <Text style={styles.aboutText}>数据只保存在这台设备上；AI 与语音的密钥也仅保存在本机，只用于你配置的服务。</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://platform.openai.com/docs/api-reference')}>
            <Text style={styles.aboutLink}>OpenAI 兼容接口文档 ›</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      </ScreenKeyboardAvoid>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: theme.text, marginBottom: 6 },
  sectionDesc: { fontSize: 12, color: theme.textSub, lineHeight: 18, marginBottom: 12 },
  card: { backgroundColor: theme.card, borderRadius: 14, padding: 16, marginBottom: 8 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  switchHint: { color: theme.textSub, fontSize: 11, marginTop: 4, lineHeight: 16 },
  label: { fontSize: 14, fontWeight: '600', color: theme.text },
  fieldLabel: { fontSize: 12, color: theme.textSub, marginBottom: 6, marginTop: 10 },
  input: { borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 12, color: theme.text, fontSize: 13, backgroundColor: theme.bg },
  advToggle: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border,
  },
  advToggleText: { color: theme.primary, fontSize: 13, fontWeight: '700' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  presetBtn: { backgroundColor: theme.primaryLight, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  presetText: { color: theme.primary, fontSize: 12, fontWeight: '600' },
  testBtn: { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.primary, borderRadius: 10, padding: 13, alignItems: 'center', marginTop: 16 },
  testBtnText: { color: theme.primary, fontWeight: '700', fontSize: 14 },
  saveBtn: { backgroundColor: theme.primary, borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 12 },
  saveBtnText: { color: theme.onPrimary, fontSize: 16, fontWeight: '700' },
  aboutBox: { marginTop: 24, alignItems: 'center', padding: 10 },
  aboutTitle: { fontSize: 13, fontWeight: '700', color: theme.textSub },
  aboutText: { fontSize: 11, color: theme.textSub, textAlign: 'center', lineHeight: 18, marginTop: 6 },
  aboutLink: { fontSize: 12, color: theme.primary, marginTop: 8 },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  themeCard: {
    width: '48.5%', backgroundColor: theme.card, borderRadius: 14, padding: 12, marginBottom: 10,
    borderWidth: 1.5, borderColor: 'transparent', position: 'relative',
  },
  optActive: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
  themeSwatchRow: { flexDirection: 'row', gap: 5, marginBottom: 8 },
  themeSwatch: { width: 22, height: 22, borderRadius: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  themeName: { color: theme.text, fontSize: 14, fontWeight: '700' },
  optNameActive: { color: theme.primary },
  themeDesc: { color: theme.textSub, fontSize: 11, marginTop: 3, lineHeight: 15 },
  themeCheck: { position: 'absolute', top: 8, right: 8 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  iconCard: {
    width: '48.5%', backgroundColor: theme.card, borderRadius: 14, padding: 12, marginBottom: 10,
    borderWidth: 1.5, borderColor: 'transparent',
  },
  iconPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, marginBottom: 6 },
  islandPreviewRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  previewBtn: {
    flex: 1, backgroundColor: theme.card, borderRadius: 12, paddingVertical: 12, alignItems: 'center',
    borderWidth: 1, borderColor: theme.border,
  },
  previewBtnText: { color: theme.primary, fontSize: 13, fontWeight: '700' },
  // 无感记账「使用引导」卡片
  guideHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  guideDetected: { flexShrink: 1, color: theme.textSub, fontSize: 11, textAlign: 'right' },
  guideStep: { flexDirection: 'row', gap: 10, marginTop: 12 },
  guideStepNum: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: theme.primaryLight,
    alignItems: 'center', justifyContent: 'center', marginTop: 1,
  },
  guideStepNumText: { color: theme.primary, fontSize: 11, fontWeight: '800' },
  guideStepTitle: { color: theme.text, fontSize: 13, fontWeight: '700' },
  guideStepText: { color: theme.textSub, fontSize: 12, lineHeight: 18, marginTop: 2 },
  guidePermission: { color: theme.primary, fontSize: 12, marginTop: 12, lineHeight: 18 },
  guideDivider: { height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginTop: 14, marginBottom: 8 },
  guideNote: { color: theme.textSub, fontSize: 11, lineHeight: 17, marginTop: 4 },
});
