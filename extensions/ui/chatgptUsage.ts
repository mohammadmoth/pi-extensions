import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  formatCodexWindowDuration,
  formatTimeUntilReset,
  parseCodexUsageWindows,
} from "./codexUsage.ts";
import { notifyEditors } from "./editorRegistry.ts";
import { color, ratioProgressBar } from "./formatting.ts";
import { isOpenAICodexProvider } from "./providers.ts";
import { state } from "./state.ts";

const CHATGPT_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
const OPENAI_AUTH_CLAIM = "https://api.openai.com/auth";
const USAGE_REFRESH_THROTTLE_MS = 30 * 1000;

let usageRequestId = 0;
let usageLastRefreshStartedAt = 0;

function decodeJwtPayload(token: string): Record<string, any> {
  const parts = token.split(".");
  if (parts.length < 2) return {};

  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

function getChatGptAccountId(token: string): string | undefined {
  const payload = decodeJwtPayload(token);
  const auth = payload[OPENAI_AUTH_CLAIM];
  return auth && typeof auth.chatgpt_account_id === "string"
    ? auth.chatgpt_account_id
    : undefined;
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function usageLimitColor(percent: number | undefined): string {
  if (percent === undefined) return "muted";
  if (percent >= 90) return "error";
  if (percent >= 80) return "warning";
  return "muted";
}

export function codexUsageLabel(): string | undefined {
  if (!isOpenAICodexProvider(state.provider)) return undefined;

  const windows = state.codexUsageWindows;
  if (!windows?.length) {
    return [
      color("warning", "Codex "),
      color("muted", "?%"),
      " ",
      ratioProgressBar(0),
    ].join("");
  }

  return windows
    .map((window) => {
      const usedPercent = clampPercent(window.usedPercent);
      return [
        color("warning", `${formatCodexWindowDuration(window.windowSeconds)} `),
        color(usageLimitColor(usedPercent), `${Math.round(usedPercent)}%`),
        " ",
        ratioProgressBar(usedPercent / 100),
        window.resetAtMs === undefined
          ? ""
          : color("muted", ` resets ${formatTimeUntilReset(window.resetAtMs)}`),
      ].join("");
    })
    .join(color("muted", " · "));
}

function clearUsageWindows(): void {
  state.codexUsageWindows = undefined;
}

export async function refreshChatGptUsage(
  ctx: ExtensionContext,
  options: { force?: boolean } = {},
): Promise<void> {
  const model = ctx.model;
  const provider = model?.provider;

  if (!model || !isOpenAICodexProvider(provider)) {
    usageRequestId++;
    usageLastRefreshStartedAt = 0;
    clearUsageWindows();
    state.chatGptUsageProvider = undefined;
    notifyEditors();
    return;
  }

  const providerChanged = state.chatGptUsageProvider !== provider;
  if (providerChanged) {
    clearUsageWindows();
    state.chatGptUsageProvider = provider;
    notifyEditors();
  }

  const now = Date.now();
  if (
    !options.force &&
    !providerChanged &&
    now - usageLastRefreshStartedAt < USAGE_REFRESH_THROTTLE_MS
  ) {
    return;
  }

  if (!options.force) usageLastRefreshStartedAt = now;
  const requestId = ++usageRequestId;

  try {
    const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model);
    if (requestId !== usageRequestId) return;
    if (!auth.ok || !auth.apiKey) {
      clearUsageWindows();
      notifyEditors();
      return;
    }

    const accountId = getChatGptAccountId(auth.apiKey);
    const response = await fetch(CHATGPT_USAGE_URL, {
      headers: {
        Authorization: `Bearer ${auth.apiKey}`,
        Accept: "application/json",
        "User-Agent": "pi-hypr-waves-ui",
        ...(accountId ? { "chatgpt-account-id": accountId } : {}),
      },
      signal: AbortSignal.timeout(15000),
    });
    if (requestId !== usageRequestId) return;

    if (!response.ok) {
      clearUsageWindows();
    } else {
      const data = await response.json();
      if (requestId !== usageRequestId) return;
      state.codexUsageWindows = parseCodexUsageWindows(data);
    }
  } catch {
    if (requestId !== usageRequestId) return;
    clearUsageWindows();
  }

  notifyEditors();
}

export function resetChatGptUsage(): void {
  usageRequestId++;
  usageLastRefreshStartedAt = 0;
  clearUsageWindows();
  state.chatGptUsageProvider = undefined;
}
