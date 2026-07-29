import assert from "node:assert/strict";
import test from "node:test";
import {
  formatCodexWindowDuration,
  formatTimeUntilReset,
  parseCodexUsageWindows,
} from "../codexUsage.ts";

function response(primary: unknown, secondary: unknown) {
  return { rate_limit: { primary_window: primary, secondary_window: secondary } };
}

test("parses standard windows in server order without mutating values", () => {
  const primary = { used_percent: 12.5, limit_window_seconds: 18_000 };
  const fixture = response(
    primary,
    { used_percent: 101, limit_window_seconds: 604_800 },
  );

  assert.deepEqual(parseCodexUsageWindows(fixture), [
    { usedPercent: 12.5, windowSeconds: 18_000 },
    { usedPercent: 101, windowSeconds: 604_800 },
  ]);
  assert.equal(primary.used_percent, 12.5);
});

test("keeps one valid standard window when its peer is missing or invalid", () => {
  assert.deepEqual(
    parseCodexUsageWindows(
      response(
        { used_percent: 7, limit_window_seconds: 18_000 },
        { used_percent: "bad", limit_window_seconds: 604_800 },
      ),
    ),
    [{ usedPercent: 7, windowSeconds: 18_000 }],
  );
});

test("duration labels come from duration rather than window position", () => {
  const windows = parseCodexUsageWindows(
    response(
      { used_percent: 1, limit_window_seconds: 604_800 },
      { used_percent: 2, limit_window_seconds: 18_000 },
    ),
  );

  assert.deepEqual(
    windows.map((window) => formatCodexWindowDuration(window.windowSeconds)),
    ["weekly", "5h"],
  );
});

test("formats approximate and unusual positive durations deterministically", () => {
  assert.equal(formatCodexWindowDuration(17_760), "5h");
  assert.equal(formatCodexWindowDuration(604_800 + 3_000), "weekly");
  assert.equal(formatCodexWindowDuration(1_800), "30m");
  assert.equal(formatCodexWindowDuration(21_600), "6h");
  assert.equal(formatCodexWindowDuration(172_800), "2d");
});

test("parses reset timestamps and reset-after fallbacks", () => {
  const nowMs = 1_700_000_000_000;
  assert.deepEqual(
    parseCodexUsageWindows(
      response(
        {
          used_percent: 10,
          limit_window_seconds: 18_000,
          reset_at: 1_700_010_000,
          reset_after_seconds: 1,
        },
        {
          used_percent: 20,
          limit_window_seconds: 604_800,
          reset_after_seconds: 86_400,
        },
      ),
      nowMs,
    ),
    [
      {
        usedPercent: 10,
        windowSeconds: 18_000,
        resetAtMs: 1_700_010_000_000,
      },
      {
        usedPercent: 20,
        windowSeconds: 604_800,
        resetAtMs: nowMs + 86_400_000,
      },
    ],
  );
});

test("formats compact time remaining in minutes, hours, and days", () => {
  const nowMs = 1_700_000_000_000;
  assert.equal(formatTimeUntilReset(nowMs - 1, nowMs), "now");
  assert.equal(formatTimeUntilReset(nowMs + 30_000, nowMs), "1m");
  assert.equal(formatTimeUntilReset(nowMs + 3_900_000, nowMs), "1h 5m");
  assert.equal(
    formatTimeUntilReset(nowMs + 6 * 86_400_000 + 4 * 3_600_000, nowMs),
    "6d 4h",
  );
});

test("ignores absent, null, array, malformed, and non-finite windows", () => {
  const invalid = [
    undefined,
    null,
    [],
    "window",
    {},
    { used_percent: "1", limit_window_seconds: 18_000 },
    { used_percent: Number.NaN, limit_window_seconds: 18_000 },
    { used_percent: 1, limit_window_seconds: Number.POSITIVE_INFINITY },
    { used_percent: 1, limit_window_seconds: 0 },
    { used_percent: 1, limit_window_seconds: -1 },
  ];

  for (const value of invalid) {
    assert.deepEqual(parseCodexUsageWindows(response(value, null)), []);
  }
  assert.deepEqual(parseCodexUsageWindows(null), []);
  assert.deepEqual(parseCodexUsageWindows({ rate_limit: [] }), []);
});

test("retains finite out-of-range percentages for display-boundary clamping", () => {
  assert.deepEqual(
    parseCodexUsageWindows(
      response(
        { used_percent: -2.5, limit_window_seconds: 60 },
        { used_percent: 150, limit_window_seconds: 120 },
      ),
    ).map((window) => window.usedPercent),
    [-2.5, 150],
  );
});
