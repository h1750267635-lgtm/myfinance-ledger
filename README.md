# 我的记账（MyFinanceLedger）

> 本地优先的个人记账 App：手动 / 语音 / 一句话多笔 / 截图记账，多账本、资产管理、预算、AI 理财分析，以及「无感记账」。
> 一套 **React Native 0.89 + TypeScript** 代码，同时构建 Android 与 iOS。

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)

---

## ✨ 功能

- **多种记账方式**
  - 手动：金额、分类、账户、账本、日期（今天 / 昨天 / 自定义）
  - 语音：说一句「午饭 25」填入金额
  - 一句话多笔：AI 把「午饭 30、打车 15」拆成多笔
  - AI 指令：记账、加银行卡 / 账户 / 账本、删除（删除前确认）
  - 截图记账：本地 OCR（可选视觉模型兜底），识别完整时**免二次确认直接入账**；识别不完整时补录
- **账单详情**：金额 / 分类 / 备注 / 交易方 / 标签 / 是否报销 / 不计收支 / 不计预算 / 账单时间 / 付款账户 / 所属账本；自动保存；截图记账的账单可查看、补加、移除原始截图
- **账本与账户**：多账本、多账户（现金 / 银行卡 / 钱包）、账户间转账、余额联动
- **预算**：按月总预算、AI 推荐、清除
- **分析**：收支概览、支出构成、近 6 个月趋势、AI 消费分析
- **外观**：5 套配色（曜黑金 / 晴空蓝白 / 暖橙奶白 / 森绿白 / 暮紫白）× 5 套图标风格（经典 Emoji / 线性 / 实心 / 圆角徽章 / 点阵），即时切换并记住选择
- **灵动岛样式提示**：截图识别 / 记账成功时在应用内顶部提示（金额、商户、支付卡片）
- **无感记账**
  - Android：后台监听新截屏 → 本地 OCR → 自动入账 → 通知；只对无感记账发通知，界面手动记账不弹
  - iOS：快捷指令「截屏 → 截图识别记账」＋ 轻点背面触发 → 打开 App 自动入账（需自行配置快捷指令）
- **数据本地存储**：AsyncStorage + 应用私有目录里的截图副本；AI / 语音密钥在 App 设置里填写、仅保存于本机

## 📱 平台支持

| 平台 | 说明 |
| --- | --- |
| Android 7.0+（API 24+） | 全部功能（含后台截屏监听的无感记账） |
| iOS 15.1+ | 需 macOS + Xcode 或 GitHub Actions 构建；无感记账走快捷指令（App Intent 需 iOS 16+）；应用内灵动岛提示可用 |
| 开发环境 | Node 22.13+（RN 0.89 要求）、npm；Android：JDK 17 + Android SDK（compileSdk 36）；iOS：Xcode 26.0+ + CocoaPods |

## 🗂 项目结构

```
.
├── android/                    # Android 原生工程（Gradle）
│   └── app/src/main/java/...   # 原生模块：截图原图保存、无感记账截屏监听服务
├── ios/                        # iOS 原生工程（CocoaPods + Xcode 工程）
│   └── MyFinanceLedger/        # Swift / ObjC 原生模块、Live Activity / App Intent 源码
├── src/
│   ├── screens/                # 页面：记账首页、账本、分析、设置、账单详情
│   ├── components/             # 通用组件（对话框、Toast、灵动岛、图标、选择面板…）
│   ├── ai.ts / aiCommands.ts   # AI 分析、AI 指令解析
│   ├── localOcr.ts / receipt.ts# 本地 OCR + 视觉模型识别
│   ├── storage.ts / types.ts   # 本地存储与数据类型
│   ├── seamless.ts             # 无感记账（截屏 → 识别 → 自动入账）
│   ├── seamlessGuide*.ts       # 按平台 / 系统版本生成的引导文案
│   ├── theme.ts / appearance.tsx # 配色与图标风格
│   └── format.ts / feedbackPolicy.ts / screenshotFlow.ts
├── assets/icon/                # 应用图标母版（由 scripts/gen_icons.py 生成各尺寸）
├── patches/                    # patch-package 依赖补丁（npm install 时自动应用）
├── scripts/                    # 构建与生成脚本（图标、iOS 辅助）
├── __tests__/  __mocks__/      # Jest 单元测试（106 个用例）
├── .github/workflows/          # GitHub Actions：云 Mac 构建未签名 IPA
├── App.tsx / index.js          # 应用入口
├── package.json / package-lock.json
├── tsconfig.json / babel.config.js / metro.config.js / jest.config.js
├── Gemfile                     # CocoaPods（bundler）
├── LICENSE                     # GPL-3.0
└── README.md
```

> `android/`、`ios/`、`src/` 是 React Native 的标准并列结构：Android 与 iOS 共用同一套 JS/TS 源码，原生代码各自封装在对应平台目录。

## 🚀 快速开始

```bash
# 1) 安装 JS 依赖（postinstall 会自动执行 patch-package 应用 patches/ 里的 3 个补丁）
npm install

# 2) 类型检查 / 单元测试 / Lint
npx tsc --noEmit
npm test
npm run lint
```

### Android

```bash
# 需要：JDK 17、Android SDK（platforms;android-36、build-tools;36.0.0）
# local.properties 不入库：请设置 ANDROID_HOME，或自行创建 android/local.properties（sdk.dir=...）
cd android
./gradlew assembleRelease          # 生成 android/app/build/outputs/apk/release/app-release.apk
# 或调试安装到已连接设备：
./gradlew installDebug
```

> Release 构建目前使用 RN 模板自带的 `debug.keystore` 签名（个人自用 / 直接安装）。若要对外分发，请替换为你自己的签名密钥并妥善保管。

### iOS

iOS 构建需要 macOS + Xcode（+ CocoaPods）。两种方式：

**A. 有 Mac / 云 Mac**

```bash
bash scripts/ios-mac-setup.sh      # 检查环境 → npm install → cd ios && pod install
open ios/MyFinanceLedger.xcworkspace
# 在 Xcode：选择 MyFinanceLedger target → Signing & Capabilities → 选你的开发团队（免费 Apple ID 的个人团队即可）
# 连接 iPhone → Run；首次需在 iPhone 打开「开发者模式」并信任开发者证书
```

**B. 没有 Mac：GitHub Actions 出「未签名 IPA」→ 本机签名安装**

1. 把仓库推到 GitHub（public 仓库的 Actions 分钟免费）。
2. 仓库 **Actions** → 运行 **iOS unsigned IPA**（`workflow_dispatch`）→ 等待结束。
   - workflow 使用 `macos-15` runner 并切到 Xcode 26（`macos-latest` 指向的 macOS 26 arm64 镜像容量紧张时容易排队被取消）。
3. 下载 artifact `MyFinanceLedger-unsigned-ipa`（`build-ios/MyFinanceLedger-unsigned.ipa`）。
4. 在 Windows / macOS 用签名工具（如 Sideloadly / AltStore）登录你的 Apple ID 给 IPA 签名并装到 iPhone：
   - 免费 Apple ID 签名 **7 天有效**，到期用同一 IPA 重新签名安装即可（数据保留）；
   - iPhone 需在「设置 → 隐私与安全性 → 开发者模式」打开并重启，首次安装后在「设置 → 通用 → VPN与设备管理」信任开发者。

> 说明：GitHub Actions 的 workflow 会在构建前用 `scripts/ios-add-native-files.rb` 把 `ReceiptStoreModule`（截图原图保存）与 `ProcessScreenshotIntent`（快捷指令动作）自动加入 Xcode target；系统级灵动岛（Live Activity Widget Extension）默认未编译，当前使用的是应用内灵动岛提示。

### 依赖补丁（`patches/`，`npm install` 自动应用）

| 补丁 | 作用 |
| --- | --- |
| `react-native-audio-recorder-player+3.6.0.patch` | 录音权限回调使用 `reactContext.currentActivity`，适配旧版库 |
| `react-native-image-picker+8.3.0.patch` | 将库的 compileSdk 提升到 36 |
| `@dariyd+react-native-text-recognition+2.0.21.patch` | 构建兼容性修正 |

## 🔐 数据与隐私

- 所有账目、账户、预算等数据只保存在**本机**（AsyncStorage）；截图记账的原图副本保存在应用私有目录。
- AI / 语音服务的 API Key 由你在 App「设置」里填写，**只保存在设备本地**，不会进入仓库，也不会随源码分发。
- 仓库不包含个人截图、本地路径、构建产物或密钥；`*.keystore`、`local.properties`、`node_modules/`、`Pods/`、`build/` 等已在 `.gitignore` 中忽略。
- 无感记账的截屏识别全部在本机完成（OCR + 规则），不上传截图；AI 高级分类可选、默认不参与后台自动记账。

## 🤝 贡献

欢迎 Issue / PR。提交前请确保：

```bash
npx tsc --noEmit && npm test
```

- 不要在 Issue / PR / 截图中暴露 API Key、Apple ID、设备 UDID 等隐私信息；
- 新增依赖请同时说明是否需要 `patches/` 补丁；
- 涉及 UI 的改动请说明在浅色 / 深色主题下均已检查。

## 📄 许可证

本项目基于 [GNU General Public License v3.0](LICENSE) 发布（GPL-3.0）。你可以自由使用、修改、分发，衍生作品需同样以 GPL-3.0 开源，且不提供任何担保。

## 🙏 致谢

感谢 React Native、React Navigation、react-native-vector-icons、react-native-svg、react-native-chart-kit、AsyncStorage、Patch Package 等开源项目与社区。
