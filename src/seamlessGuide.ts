// 读取当前设备信息 → 生成无感记账引导（react-native 依赖放这里，纯文案在 seamlessGuideText.ts）
import { Platform } from 'react-native';
import { buildSeamlessGuide, SeamlessGuide } from './seamlessGuideText';

export function getSeamlessGuide(): SeamlessGuide {
  const c: any = (Platform as any).constants || {};
  let version = 0;
  if (Platform.OS === 'ios') {
    version = parseInt(String(Platform.Version), 10) || 0;
  } else if (Platform.OS === 'android') {
    version = Number(Platform.Version) || 0;
  } else {
    const n = parseInt(String(Platform.Version), 10);
    version = isNaN(n) ? 0 : n;
  }
  return buildSeamlessGuide({
    os: Platform.OS,
    version,
    manufacturer: c.Manufacturer || c.Brand,
    model: c.Model,
  });
}
