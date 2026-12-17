// 语音录入金额：录音 → OpenAI 兼容 /audio/transcriptions 转写 → 提取金额
// 语音权限与转写接口配置：录音权限由 react-native-audio-recorder-player 申请（Android RECORD_AUDIO / iOS NSMicrophoneUsageDescription 见原生配置）；
// 转写接口复用设置页 SpeechConfig（Base URL / Key / 模型），兼容 OpenAI whisper-1 及同类服务。（待补充：专有语音服务的鉴权方式）

import AudioRecorderPlayer from 'react-native-audio-recorder-player';
import { SpeechConfig } from './types';

// 3.6.0 默认导出为类，需要实例化（不依赖 Nitro 新架构，兼容本项目）
const recorder = new AudioRecorderPlayer();

function normalizeTranscribeUrl(baseUrl: string): string {
  let u = baseUrl.trim().replace(/\/+$/, '');
  if (!/\/audio\/transcriptions$/.test(u)) u = `${u}/audio/transcriptions`;
  return u;
}

/** 开始录音，返回文件路径 */
export async function startRecording(): Promise<string> {
  const path = await recorder.startRecorder();
  await recorder.addRecordBackListener(() => {});
  return path;
}

/** 停止录音并返回文件路径 */
export async function stopRecording(): Promise<string> {
  await recorder.removeRecordBackListener();
  const path = await recorder.stopRecorder();
  return path;
}

/** 把录音文件转成文字（multipart/form-data） */
export async function transcribe(filePath: string, config: SpeechConfig): Promise<string> {
  const apiKey = config.apiKey?.trim();
  if (!apiKey) throw new Error('请先在「设置」页填写语音转写的 API Key');
  const uri = filePath.startsWith('file://') ? filePath : `file://${filePath}`;
  const form = new FormData();
  form.append('file', { uri, name: 'voice.m4a', type: 'audio/m4a' } as any);
  form.append('model', config.model || 'whisper-1');
  form.append('language', 'zh');
  const resp = await fetch(normalizeTranscribeUrl(config.baseUrl), {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  const data = await resp.json() as any;
  if (!resp.ok || data.error) throw new Error(data.error?.message || `转写失败 HTTP ${resp.status}`);
  return String(data.text || '').trim();
}

/** 从中文语音文本里提取金额：支持「十八元」「18块」「十八块五」「18.5」等 */
export function extractAmount(text: string): number | null {
  if (!text) return null;
  // 阿拉伯数字（含小数）
  const arabic = text.match(/(\d+(?:\.\d+)?)\s*(?:元|块|块钱)?/);
  if (arabic) {
    const n = parseFloat(arabic[1]);
    if (!isNaN(n) && n > 0) return Math.round(n * 100) / 100;
  }
  // 中文数字（简易支持 零~九十九，含「块五」）
  const map: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const cn = text.match(/([零一二三四五六七八九十两]+)(?:块|元)?(五)?/);
  if (cn) {
    const s = cn[1];
    let total = 0;
    if (s.includes('十')) {
      const [a, b] = s.split('十');
      total = (a ? (map[a] ?? 1) : 1) * 10 + (b ? (map[b] ?? 0) : 0);
    } else {
      for (const ch of s) total = total * 10 + (map[ch] ?? 0);
    }
    if (cn[2] === '五') total += 0.5;
    if (total > 0) return Math.round(total * 100) / 100;
  }
  return null;
}
