import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import { codexUsageLabel } from "../chatgptUsage.ts";
import { buildHeader } from "../header.ts";
import { state } from "../state.ts";

const baseState = { ...state };

function useIdentityTheme(): void {
  state.theme = { fg: (_color, text) => text, bold: (text) => text };
}

function hasPrivateUse(text: string): boolean {
  return /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/u.test(text);
}

afterEach(() => {
  Object.assign(state, baseState, {
    theme: undefined,
    provider: undefined,
    getFastModeActive: undefined,
    getSessionName: undefined,
    contextTokens: undefined,
    contextWindow: undefined,
    codexUsageWindows: undefined,
    chatGptUsageProvider: undefined,
  });
});

test("renders both explicit duration labels and reset times in one Codex part", () => {
  useIdentityTheme();
  state.provider = "openai-codex";
  const nowMs = Date.now();
  state.codexUsageWindows = [
    { usedPercent: 0, windowSeconds: 18_000, resetAtMs: nowMs + 4 * 3_600_000 },
    { usedPercent: 0, windowSeconds: 604_800, resetAtMs: nowMs + 6 * 86_400_000 },
  ];

  const label = codexUsageLabel();
  assert.equal(
    label,
    "5h 0% ──── resets 4h · weekly 0% ──── resets 6d",
  );
  assert.equal(hasPrivateUse(label ?? ""), false);
  assert.equal(label?.includes("�"), false);
});

test("renders one window without a separator and clamps percentage and bar", () => {
  useIdentityTheme();
  state.provider = "openai-codex-2";
  state.codexUsageWindows = [{ usedPercent: 125.4, windowSeconds: 21_600 }];
  assert.equal(codexUsageLabel(), "6h 100% ━━━━");

  state.codexUsageWindows = [{ usedPercent: -3, windowSeconds: 1_800 }];
  assert.equal(codexUsageLabel(), "30m 0% ────");
});

test("uses explicit unknown text and gates the part by provider", () => {
  useIdentityTheme();
  state.provider = "openai-codex";
  state.codexUsageWindows = undefined;
  assert.equal(codexUsageLabel(), "Codex ?% ────");

  state.provider = "anthropic";
  assert.equal(codexUsageLabel(), undefined);
});

test("retains warning and error color thresholds", () => {
  state.theme = { fg: (token, text) => `<${token}>${text}</${token}>` };
  state.provider = "openai-codex";
  state.codexUsageWindows = [
    { usedPercent: 80, windowSeconds: 18_000 },
    { usedPercent: 90, windowSeconds: 604_800 },
  ];
  const label = codexUsageLabel() ?? "";
  assert.match(label, /<warning>80%<\/warning>/);
  assert.match(label, /<error>90%<\/error>/);
});

test("narrow ANSI-colored headers retain complete escape sequences", () => {
  state.theme = {
    fg: (_token, text) => `\x1b[31m${text}\x1b[39m`,
    bold: (text) => `\x1b[1m${text}\x1b[22m`,
  };
  Object.assign(state, {
    provider: "openai-codex",
    codexUsageWindows: [
      { usedPercent: 85, windowSeconds: 18_000 },
      { usedPercent: 95, windowSeconds: 604_800 },
    ],
  });

  for (const width of [1, 7, 20, 48]) {
    const rendered = buildHeader(width);
    const withoutCsi = rendered.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
    assert.equal(withoutCsi.includes("\x1b"), false);
    assert.equal(visibleWidth(rendered), width);
  }
});

test("header preserves part order and never exceeds its render width", () => {
  useIdentityTheme();
  Object.assign(state, {
    folder: "test2",
    branch: "master",
    model: "gpt-5.6-sol",
    thinking: "medium",
    provider: "openai-codex",
    contextTokens: 0,
    contextWindow: 272_000,
    fastModeActive: false,
    getFastModeActive: undefined,
    getSessionName: () => "demo",
    codexUsageWindows: [
      { usedPercent: 0, windowSeconds: 18_000 },
      { usedPercent: 0, windowSeconds: 604_800 },
    ],
  });

  const wide = buildHeader(180);
  const positions = [
    wide.indexOf("test2"),
    wide.indexOf("master"),
    wide.indexOf("gpt-5.6-sol"),
    wide.indexOf("0/272k"),
    wide.indexOf("5h 0%"),
    wide.indexOf("weekly 0%"),
    wide.indexOf("demo"),
  ];
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));

  for (const width of [1, 12, 40, 100, 180]) {
    const rendered = buildHeader(width);
    assert.ok(visibleWidth(rendered) <= width, `${width}: ${rendered}`);
    assert.equal(visibleWidth(rendered), width);
  }
});
