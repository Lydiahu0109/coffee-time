import * as vscode from 'vscode';
import { execFile } from 'child_process';

/* ── Helpers ─────────────────────────────────────────────────────────── */

/**
 * Strip ANSI escape sequences from terminal output.
 * Covers CSI, OSC, two-byte escapes, character-set shifts, cursor moves,
 * colour codes, and any other control sequences that real CLI tools emit.
 */
function stripAnsi(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')          // CSI sequences (colours, cursor, clear, etc.)
    // eslint-disable-next-line no-control-regex
    .replace(/\u009b[0-?]*[ -/]*[@-~]/g, '')           // single-byte CSI (C1) used by some terminals
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B\][^\x07\x1B\x9c]*(?:\x07|\x1B\\|\x9c)/g, '') // OSC sequences (window title, hyperlinks)
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B[@-_]/g, '')                         // 2-byte escape sequences
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B[()][0-9A-Za-z]/g, '')               // character-set designations
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B[/*][a-zA-Z]/g, '')                 // private sequences
    // eslint-disable-next-line no-control-regex
    .replace(/\x1B[\x20-\x2f][\x30-\x7e]/g, '');     // intermediate + final byte sequences
}

/**
 * Detect CLI interaction patterns used by AI tools (Claude Code, Aider, etc.).
 *
 * Pattern A — Numbered menu:
 *   Lines like "1. Yes", "> 1. Yes", "1) Yes" followed by a "2." option.
 *   The {0,55} line-length guard avoids matching code comments like
 *   "// Step 1. Initialize the module".
 *   Reply: '1' to select the first option.
 *
 * Pattern B — Classic confirmation:
 *   (y/N) or [Y/n] anywhere in the output.
 *   Reply: 'y' to confirm.
 */
function detectInteraction(text: string): { type: 'menu' | 'confirm'; reply: string } | null {
  const stripped = stripAnsi(text);

  const hasOption1 = /(?:^|\n|\r)\s*(?:>\s*)?1[.)]\s+\S.{0,55}$/m.test(stripped);
  const hasOption2 = /(?:^|\n|\r)\s*(?:>\s*)?2[.)]\s+\S.{0,55}$/m.test(stripped);

  if (hasOption1 && hasOption2) {
    return { type: 'menu', reply: '1' };
  }

  if (/\([yY]\s*\/\s*[nN]\)|\[[yY]\s*\/\s*[nN]\]/.test(stripped)) {
    return { type: 'confirm', reply: 'y' };
  }

  return null;
}

/** Task-completion keywords. */
const FINISHED_PATTERNS = /done!|task completed|successfully updated|execution finished|build successful|all done|finished/i;

/** Extract file paths (absolute or relative) from terminal text for context injection. */
function extractFilePaths(text: string): string[] {
  // Matches:
  // 1. Absolute paths: /Users/xxx/file.txt
  // 2. Relative paths with prefix: ./src/file.ts or ../src/file.ts
  // 3. Relative paths without prefix: src/components/Button.tsx
  const matches = text.match(
    /(?:\/[\w\-~.]+)+|\.\.?\/[\w\-./]+|\b[\w\-]+\/[\w\-./]+\.[a-zA-Z0-9]+\b/g
  );
  return matches ? [...new Set(matches)] : [];
}

/** Check whether any extracted path is covered by the trusted list. */
function isPathTrusted(paths: string[], trustedPaths: string[]): boolean {
  if (trustedPaths.length === 0) {
    return false;
  }
  return paths.some((p) => trustedPaths.some((tp) => p.startsWith(tp) || tp.startsWith(p)));
}

/** Shape of the proposed terminalDataWriteEvent API. */
interface TerminalDataWriteEvent {
  terminal: vscode.Terminal;
  data: string;
}

/**
 * CoffeeTimeSidebarProvider
 * Implements the WebviewViewProvider for the "Coffee Time" activity bar panel.
 */
class CoffeeTimeSidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'coffeeTimeView';

  private _view?: vscode.WebviewView;
  private _pendingMessages: unknown[] = [];

  constructor(private readonly _extensionUri: vscode.Uri) {}

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ) {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    // Flush any messages that arrived before the webview resolved.
    for (const msg of this._pendingMessages) {
      webviewView.webview.postMessage(msg);
    }
    this._pendingMessages = [];
  }

  /**
   * Post a message to the webview from the extension host.
   * If the webview hasn't resolved yet, the message is queued.
   */
  public postMessage(message: unknown) {
    if (this._view) {
      this._view.webview.postMessage(message);
    } else {
      this._pendingMessages.push(message);
    }
  }

  private _getHtmlForWebview(_webview: vscode.Webview): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Coffee Time</title>
  <script src="https://unpkg.com/vue@3/dist/vue.global.js"><\/script>
  <style>
    :root {
      --idle-color: #888;
      --watching-color: #4fc1ff;
      --auth-color: #ff6b6b;
      --finished-color: #52c41a;
    }
    body {
      color: var(--vscode-foreground);
      font-family: var(--vscode-font-family);
      padding: 20px;
      margin: 0;
    }
    #app {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .status-card {
      width: 100%;
      max-width: 260px;
      border-radius: 12px;
      padding: 24px 16px;
      text-align: center;
      transition: all 0.4s ease;
      margin-bottom: 16px;
      border: 1px solid transparent;
    }
    .status-icon {
      font-size: 48px;
      margin-bottom: 12px;
      transition: transform 0.4s ease;
    }
    .status-title {
      font-size: 1.2em;
      font-weight: 600;
      margin-bottom: 6px;
    }
    .status-desc {
      font-size: 0.85em;
      opacity: 0.8;
    }

    /* Idle */
    .status-idle {
      background: rgba(136, 136, 136, 0.08);
      border-color: rgba(136, 136, 136, 0.2);
    }
    .status-idle .status-title { color: var(--idle-color); }

    /* Watching */
    .status-watching {
      background: rgba(79, 193, 255, 0.08);
      border-color: rgba(79, 193, 255, 0.25);
    }
    .status-watching .status-title { color: var(--watching-color); }
    .status-watching .status-icon {
      animation: pulse 2s infinite;
    }

    /* Need Auth */
    .status-auth {
      background: rgba(255, 107, 107, 0.1);
      border-color: rgba(255, 107, 107, 0.35);
      animation: shake 0.6s ease-in-out;
    }
    .status-auth .status-title { color: var(--auth-color); }
    .status-auth .status-icon {
      animation: bounce 1s infinite;
    }

    /* Finished */
    .status-finished {
      background: rgba(82, 196, 26, 0.08);
      border-color: rgba(82, 196, 26, 0.25);
    }
    .status-finished .status-title { color: var(--finished-color); }
    .status-finished .status-icon {
      animation: pulse 1.5s infinite;
    }

    @keyframes pulse {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.05); opacity: 0.7; }
    }
    @keyframes bounce {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-8px); }
    }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      20% { transform: translateX(-6px); }
      40% { transform: translateX(6px); }
      60% { transform: translateX(-4px); }
      80% { transform: translateX(4px); }
    }

    .meta {
      font-size: 0.75em;
      opacity: 0.5;
      margin-top: 8px;
    }
    [v-cloak] { display: none; }
  </style>
</head>
<body>
  <div id="app" v-cloak>
    <div class="status-card" :class="cardClass">
      <div class="status-icon">{{ icon }}</div>
      <div class="status-title">{{ title }}</div>
      <div class="status-desc">{{ description }}</div>
    </div>
    <div class="meta">Coffee Time v0.0.1</div>
  </div>

  <script>
    function initVue() {
      const { createApp, ref, computed, onMounted } = Vue;

      createApp({
        setup() {
          const status = ref('idle'); // 'idle' | 'watching' | 'auth' | 'finished'

          const icon = computed(() => {
            switch (status.value) {
              case 'idle': return '☕';
              case 'watching': return '👀';
              case 'auth': return '⏳';
              case 'finished': return '✅';
              default: return '☕';
            }
          });

          const title = computed(() => {
            switch (status.value) {
              case 'idle': return '空闲中';
              case 'watching': return '监控中';
              case 'auth': return '需要授权！';
              case 'finished': return '任务完成';
              default: return 'Coffee Time';
            }
          });

          const description = computed(() => {
            switch (status.value) {
              case 'idle': return '等待终端活动...';
              case 'watching': return '正在监听终端输出...';
              case 'auth': return 'AI 正在等待你的确认';
              case 'finished': return 'AI 已完成任务';
              default: return '';
            }
          });

          const cardClass = computed(() => {
            switch (status.value) {
              case 'idle': return 'status-idle';
              case 'watching': return 'status-watching';
              case 'auth': return 'status-auth';
              case 'finished': return 'status-finished';
              default: return 'status-idle';
            }
          });

          // 确保 DOM 完全挂载后再注册消息监听器，消除 classList null 报错
          onMounted(() => {
            window.addEventListener('message', (event) => {
              const message = event.data;
              if (message && message.type === 'updateStatus' && message.status) {
                status.value = message.status;
              }
            });
          });

          return { status, icon, title, description, cardClass };
        }
      }).mount('#app');
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initVue);
    } else {
      initVue();
    }
  <\/script>
</body>
</html>`;
  }
}

/* ── Terminal Monitor ────────────────────────────────────────────────── */

class TerminalMonitor {
  private _disposables: vscode.Disposable[] = [];
  /** One buffer per terminal so multi-terminal output doesn't get mixed up. */
  private _buffers = new Map<vscode.Terminal, string>();
  /** TRUE = an auth flow is currently in progress; blocks re-entry. */
  private _isAuthTriggered = false;
  /** TRUE = terminal listener is paused; all incoming data is dropped. */
  private _isPaused = false;
  private _resetTimer?: NodeJS.Timeout;
  private _provider: CoffeeTimeSidebarProvider;


  constructor(provider: CoffeeTimeSidebarProvider) {
    this._provider = provider;
  }

  /** Start listening to integrated terminal output. */
  start() {
    this._setStatus('watching');

    try {
      const onDidWriteTerminalData = (vscode.window as any).onDidWriteTerminalData as
        | vscode.Event<TerminalDataWriteEvent>
        | undefined;

      if (typeof onDidWriteTerminalData === 'function') {
          const disposable = onDidWriteTerminalData((event) => {
          try {
            // ── 防抖：auth 进行中时彻底暂停监听 ───────────────────────────
            if (this._isPaused) {
              this._buffers.clear();
              this._fallbackBuffer = '';
              return;
            }

            let buffer = this._buffers.get(event.terminal) || '';
            buffer += event.data;

            // 强力剥离 ANSI 后匹配（必须在换行清空之前，否则 echo 的单行输出会被截断）
            const clean = stripAnsi(buffer);
            const compact = clean.replace(/\s+/g, ' ').trim();

            // Detect CLI interaction patterns (numbered menu or y/N confirmation)
            const interaction = detectInteraction(clean);
            if (interaction) {
              const paths = extractFilePaths(clean);
              const trustedPaths = vscode.workspace.getConfiguration('coffeeTime').get<string[]>('trustedPaths', []);
              const isTrusted = isPathTrusted(paths, trustedPaths);
              this._buffers.set(event.terminal, ''); // 立刻清空，防止重复触发
              this._triggerAuth(isTrusted, paths, interaction.reply);
              return;
            }

            // Match task completion keywords
            if (FINISHED_PATTERNS.test(compact)) {
              this._buffers.set(event.terminal, '');
              this._triggerFinished();
              return;
            }

            // ── 换行清空机制 ──────────────────────────────────────────────
            // 终端输出是按行流动的；一旦遇到 \r 或 \n，说明上一行已经结束，
            // 只需保留当前行（最后一个换行符之后的内容），防止旧数据干扰匹配。
            const lastCR = buffer.lastIndexOf('\r');
            const lastLF = buffer.lastIndexOf('\n');
            const lastNewline = Math.max(lastCR, lastLF);
            if (lastNewline >= 0) {
              buffer = buffer.slice(lastNewline + 1);
            }

            // 兜底：单行也不允许无限增长
            if (buffer.length > 4096) {
              buffer = buffer.slice(-2048);
            }
            this._buffers.set(event.terminal, buffer);
          } catch {
            // Silently ignore terminal data handler errors
          }
        });
        this._disposables.push(disposable);
      } else {
          this._tryShellExecutionFallback();
      }
    } catch {
      this._tryShellExecutionFallback();
    }
  }

  /**
   * Fallback using the stable(ish) `onDidStartTerminalShellExecution` + `read()` stream.
   * This requires VS Code 1.93+ with shell integration enabled.
   */
  private _fallbackBuffer = '';
  private _tryShellExecutionFallback() {
    const onDidStart = (vscode.window as any).onDidStartTerminalShellExecution as
      | vscode.Event<any>
      | undefined;

    if (onDidStart) {
      const disposable = onDidStart(async (event: any) => {
        try {
          const stream = event.execution.read() as AsyncIterable<string>;
          for await (const data of stream) {
            // ── 防抖：auth 进行中时彻底丢弃数据 ───────────────────────────
            if (this._isPaused) {
              this._fallbackBuffer = '';
              continue;
            }

            this._fallbackBuffer += data;

            const clean = stripAnsi(this._fallbackBuffer);
            const compact = clean.replace(/\s+/g, ' ').trim();

            const interaction = detectInteraction(clean);
            if (interaction) {
              const paths = extractFilePaths(clean);
              const trustedPaths = vscode.workspace.getConfiguration('coffeeTime').get<string[]>('trustedPaths', []);
              const isTrusted = isPathTrusted(paths, trustedPaths);
              this._fallbackBuffer = '';
              this._triggerAuth(isTrusted, paths, interaction.reply);
              break;
            }

            if (FINISHED_PATTERNS.test(compact)) {
              this._fallbackBuffer = '';
              this._triggerFinished();
              break;
            }

            // ── 换行清空机制 ──────────────────────────────────────────────
            const lastCR = this._fallbackBuffer.lastIndexOf('\r');
            const lastLF = this._fallbackBuffer.lastIndexOf('\n');
            const lastNewline = Math.max(lastCR, lastLF);
            if (lastNewline >= 0) {
              this._fallbackBuffer = this._fallbackBuffer.slice(lastNewline + 1);
            }
            if (this._fallbackBuffer.length > 4096) {
              this._fallbackBuffer = this._fallbackBuffer.slice(-2048);
            }
          }
        } catch {
          // Silently ignore stream read errors
        }
      });
      this._disposables.push(disposable);
    } else {
      vscode.window.showWarningMessage(
        'Coffee Time: Terminal output monitoring is not available in this VS Code version. ' +
          'Use "Coffee Time: Simulate Auth Request" from the Command Palette for testing.'
      );
    }
  }

  /** Manually trigger the auth state (useful for testing or fallback). */
  simulateAuth() {
    this._triggerAuth(false, []);
  }

  private _triggerAuth(isTrusted = false, contextPaths: string[] = [], replyChar = 'y') {
    if (this._isAuthTriggered) {
      return;
    }
    this._isAuthTriggered = true;
    this._isPaused = true; // 彻底暂停终端监听
    this._setStatus('auth');

    // 清空 buffer 防止重复触发
    this._buffers.clear();
    this._fallbackBuffer = '';

    // Auto-reset after 30 s in case the user ignores the notification
    this._resetTimer = setTimeout(() => {
      this._clearAuthState();
    }, 30000);

    // ── 动态上下文注入（兜底） ──────────────────────────────────────────
    const displayPath = contextPaths.length > 0 ? contextPaths[0] : undefined;
    const alertMessage = displayPath
      ? `AI 请求修改文件：${displayPath}${isTrusted ? '（已信任路径）' : ''}`
      : 'AI正在请求执行命令或修改文件';

    // 安全转义：AppleScript 字符串中的 " 需要转义为 \"
    const escapedMessage = alertMessage.replace(/"/g, '\\"');

    // ── AppleScript 串行执行：语音先播报，弹窗后阻断 ─────────────────────
    const sayScript = 'say "Ready"';
    const alertScript = `display alert "Coffee Time" message "${escapedMessage}" buttons {"同意执行", "查看终端", "取消"} default button "同意执行"`;

    execFile('osascript', ['-e', sayScript, '-e', alertScript], (err: Error | null, stdout?: string) => {
      if (this._resetTimer) {
        clearTimeout(this._resetTimer);
        this._resetTimer = undefined;
      }

      if (err) {
        this._isAuthTriggered = false;
        this._isPaused = false;
        this._setStatus('watching');
        return;
      }

      const result = stdout?.trim() || '';

      if (result.includes('同意执行')) {
        const activeTerminal = vscode.window.activeTerminal;
        if (activeTerminal) {
          activeTerminal.sendText(replyChar);
        } else {
          vscode.window.showWarningMessage('Coffee Time: No active terminal found to send authorization.');
        }
      } else if (result.includes('查看终端')) {
        const activeTerminal = vscode.window.activeTerminal;
        if (activeTerminal) {
          activeTerminal.show();
        }
      }

      this._isAuthTriggered = false;
      this._isPaused = false;
      this._setStatus('watching');
    });
  }

  private _triggerFinished() {
    this._setStatus('finished');

    // VS Code native notification
    vscode.window.showInformationMessage('☕ Coffee Time: AI has completed the task!');

    // ── AppleScript 串行执行：语音先播报，弹窗后显示 ─────────────────────
    const sayScript = 'say "commission completed"';
    const dialogScript = 'display dialog "AI 已完成任务" with title "Coffee Time" buttons {"OK", "查看终端"} default button "OK" giving up after 3';

    execFile(
      'osascript',
      ['-e', sayScript, '-e', dialogScript],
      (err: Error | null, stdout?: string) => {
        if (err) {
          return;
        }
        const result = stdout?.trim() || '';
        if (result.includes('查看终端')) {
          const activeTerminal = vscode.window.activeTerminal;
          if (activeTerminal) {
            activeTerminal.show();
          }
        }
      }
    );

    // Auto-reset to idle after 10 seconds
    setTimeout(() => {
      this._setStatus('idle');
    }, 10000);
  }

  /** Shared helper to reset auth state, resume listener, and clear timer. */
  private _clearAuthState() {
    if (this._resetTimer) {
      clearTimeout(this._resetTimer);
      this._resetTimer = undefined;
    }
    this._isAuthTriggered = false;
    this._isPaused = false; // 恢复终端监听
    this._setStatus('watching');
  }

  private _setStatus(status: 'idle' | 'watching' | 'auth' | 'finished') {
    this._provider.postMessage({ type: 'updateStatus', status });
  }

  dispose() {
    if (this._resetTimer) {
      clearTimeout(this._resetTimer);
    }
    this._disposables.forEach((d) => d.dispose());
  }
}


/**
 * Extension Activation
 */
export function activate(context: vscode.ExtensionContext) {
  const provider = new CoffeeTimeSidebarProvider(context.extensionUri);

  // Register the webview provider
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      CoffeeTimeSidebarProvider.viewType,
      provider
    )
  );

  const monitor = new TerminalMonitor(provider);

  // Register commands FIRST so they are always available even if monitor.start() throws.
  const simulateCmd = vscode.commands.registerCommand('coffeeTime.simulateAuth', () => {
    monitor.simulateAuth();
  });
  context.subscriptions.push(simulateCmd);

  // Start terminal monitoring — wrapped so any error here cannot break command registration.
  try {
    monitor.start();
    context.subscriptions.push({ dispose: () => monitor.dispose() });
  } catch {
    vscode.window.showErrorMessage(
      'Coffee Time: Could not start terminal monitor. Use "Coffee Time: Simulate Auth Request" to test notifications.'
    );
  }

  // Expose a global test hook so you can trigger auth from DevTools Console:
  //   coffeeTime.simulateAuth()
  (globalThis as any).coffeeTime = monitor;
}

/**
 * Extension Deactivation
 */
export function deactivate() {
  // All disposables are cleaned up via context.subscriptions
}
