# Coffee Time

> Stop staring at your terminal. Let your AI assistant tap you on the shoulder.

<p align="center">
  <img src="media/icon.png" width="128" height="128" alt="Coffee Time logo">
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=coffee-time-dev.coffee-time">
    <img src="https://img.shields.io/badge/VS%20Code-Extension-blue?logo=visual-studio-code" alt="VS Code Extension">
  </a>
  <img src="https://img.shields.io/badge/macOS-Supported-success?logo=apple" alt="macOS">
  <img src="https://img.shields.io/badge/AI-Claude%20%7C%20Aider-orange" alt="AI Tools">
</p>

---

## Overview

Coffee Time is a VS Code extension that monitors your integrated terminal for AI CLI tools (such as [Claude Code](https://github.com/anthropics/claude-code) and [Aider](https://github.com/paul-gauthier/aider)). When the AI pauses waiting for your confirmation — "Do you want to make this edit?" — Coffee Time immediately interrupts you with a native macOS modal dialog, voice announcement, sidebar status update, and one-click auto-authorization.

No more waiting. No more missed prompts. Just flow.

## Features

- **Cross-Application Interruption** — Native macOS modal dialogs (`display alert`) break through any app you're in, even fullscreen.
- **Voice + Visual Notification** — Plays "Ready" via Siri voice, then shows a system-level alert with action buttons.
- **One-Click Auto-Authorization** — "同意执行" (Approve) automatically sends `y` to the terminal. "查看终端" (View Terminal) switches focus back to VS Code.
- **Smart Path Extraction** — Automatically detects file paths mentioned in the terminal prompt and checks them against your trusted-path whitelist for safe one-click approval.
- **Task Completion Notification** — When the AI finishes, a non-blocking dialog announces completion with auto-dismiss after 3 seconds.
- **Real-Time Sidebar Status** — A dedicated sidebar panel shows the current state: idle, watching, authorization needed, or completed.

## Installation

### Requirements

- macOS (uses AppleScript for native modal dialogs)
- VS Code >= 1.74.0
- Proposed API access enabled (`terminalDataWriteEvent`)

### From Source

```bash
git clone https://github.com/your-username/coffee-time.git
cd coffee-time
npm install
```

Open in VS Code and press `F5` to launch the Extension Host (proposed API is pre-configured in `.vscode/launch.json`).

## Usage

1. Open an integrated terminal and start a CLI AI tool (e.g., `claude` or `aider`).
2. Let the AI run until it asks for confirmation (e.g., editing a file).
3. Coffee Time detects the prompt, plays a voice alert, and shows a macOS modal dialog.
4. Click **同意执行** to auto-approve, **查看终端** to switch back, or **取消** to dismiss.

### Configuration

In VS Code settings, search for `coffeeTime.trustedPaths`:

```json
{
  "coffeeTime.trustedPaths": [
    "/Users/you/project/src/**/*.ts",
    "/Users/you/project/config/**"
  ]
}
```

When a detected file path matches a trusted path pattern, the approval button becomes a safe one-click action.

## Architecture

- **Terminal Monitor** — Listens to `onDidWriteTerminalData` (proposed API) with per-terminal buffers and ANSI escape stripping.
- **State Machine** — Four states: `idle` → `watching` → `auth` → `finished`.
- **AppleScript Bridge** — Uses `osascript` for serial voice + modal execution (prevents truncation and bypasses macOS notification restrictions).
- **Vue 3 Webview** — Sidebar UI rendered via Vue 3 (CDN) with real-time message passing.

## Known Limitations

- **macOS only** — AppleScript modal dialogs are macOS-specific. Cross-platform notification support may be added in the future.
- **Proposed API required** — `terminalDataWriteEvent` is a proposed VS Code API. The extension must run with `--enable-proposed-api` or be published under a VS Code product build that whitelists it.

## License

MIT

---

# Coffee Time（中文版）

> 别再盯着终端了，让你的 AI 助手主动拍你肩膀。

## 产品定位

Coffee Time 是一款 VS Code 插件，专门监听集成终端中 AI CLI 工具（如 [Claude Code](https://github.com/anthropics/claude-code)、[Aider](https://github.com/paul-gauthier/aider)）的输出。当 AI 暂停并等待你的确认时——"Do you want to make this edit?"——Coffee Time 会立即通过原生 macOS 模态弹窗、语音播报、侧边栏状态变化和一键自动授权来强打断你。

告别等待。告别漏掉的提示。保持心流。

## 核心特性

- **跨应用强打断** — 原生 macOS 模态弹窗（`display alert`），无论你在哪个 App、甚至全屏模式下都能穿透。
- **语音 + 视觉双重唤醒** — 先播放 Siri 语音 "Ready"，再弹出系统级模态对话框带操作按钮。
- **一键自动授权** — "同意执行" 自动向终端发送 `y`，"查看终端" 切回 VS Code 聚焦。
- **智能路径提取** — 自动识别终端提示中提到的文件路径，并与用户配置的可信路径白名单匹配，实现安全的一键批准。
- **任务完成通知** — AI 任务完成后，非阻塞对话框提示完成，3 秒后自动消失。
- **实时侧边栏状态** — 专用侧边栏面板实时显示当前状态：空闲 / 监听中 / 需要授权 / 已完成。

## 安装方式

### 环境要求

- macOS（使用 AppleScript 实现原生模态弹窗）
- VS Code >= 1.74.0
- 启用 Proposed API（`terminalDataWriteEvent`）

### 源码安装

```bash
git clone https://github.com/your-username/coffee-time.git
cd coffee-time
npm install
```

在 VS Code 中打开项目，按 `F5` 启动 Extension Host（`.vscode/launch.json` 已预配置 proposed API）。

## 使用说明

1. 打开集成终端，启动 CLI AI 工具（如 `claude` 或 `aider`）。
2. 让 AI 运行，直到它请求确认（例如编辑文件）。
3. Coffee Time 检测到提示词，播放语音并弹出 macOS 模态对话框。
4. 点击 **同意执行** 自动批准，**查看终端** 切回 VS Code，或 **取消** 关闭弹窗。

### 配置可信路径

在 VS Code 设置中搜索 `coffeeTime.trustedPaths`：

```json
{
  "coffeeTime.trustedPaths": [
    "/Users/you/project/src/**/*.ts",
    "/Users/you/project/config/**"
  ]
}
```

当检测到的文件路径与可信路径模式匹配时，批准按钮将变为安全的一键操作。

## 技术架构

- **终端监听器** — 监听 `onDidWriteTerminalData`（Proposed API），带多终端隔离缓冲区和 ANSI 转义序列剥离。
- **状态机** — 四个状态：`idle` → `watching` → `auth` → `finished`。
- **AppleScript 桥接** — 通过 `osascript` 串行执行语音 + 模态弹窗（解决截断问题，绕过 macOS 15 通知限制）。
- **Vue 3 Webview** — 侧边栏 UI 通过 Vue 3（CDN 引入）渲染，支持实时消息通信。

## 已知限制

- **仅支持 macOS** — AppleScript 模态弹窗为 macOS 特有。未来可能增加跨平台通知支持。
- **依赖 Proposed API** — `terminalDataWriteEvent` 是 VS Code 的 Proposed API。插件必须带 `--enable-proposed-api` 运行，或发布在已白名单该 API 的 VS Code 产品版本中。

## 许可证

MIT
