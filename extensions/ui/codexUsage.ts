export type CodexUsageWindow = {
  usedPercent: number;
  windowSeconds: number;
  resetAtMs?: number;
};

const FIVE_HOURS_MINUTES = 5 * 60;
const WEEK_MINUTES = 7 * 24 * 60;

function parseWindow(
  value: unknown,
  nowMs: number,
): CodexUsageWindow | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const usedPercent = record.used_percent;
  const windowSeconds = record.limit_window_seconds;
  if (
    typeof usedPercent !== "number" ||
    !Number.isFinite(usedPercent) ||
    typeof windowSeconds !== "number" ||
    !Number.isFinite(windowSeconds) ||
    windowSeconds <= 0
  ) {
    return undefined;
  }

  const resetAt = record.reset_at;
  const resetAfterSeconds = record.reset_after_seconds;
  let resetAtMs: number | undefined;
  if (typeof resetAt === "number" && Number.isFinite(resetAt) && resetAt > 0) {
    // The Codex endpoint currently returns Unix seconds. Also tolerate an
    // already-millisecond timestamp so a backend change cannot create a date
    // thousands of years in the future.
    resetAtMs = resetAt >= 1_000_000_000_000 ? resetAt : resetAt * 1000;
  } else if (
    typeof resetAfterSeconds === "number" &&
    Number.isFinite(resetAfterSeconds) &&
    resetAfterSeconds >= 0
  ) {
    resetAtMs = nowMs + resetAfterSeconds * 1000;
  }

  return {
    usedPercent,
    windowSeconds,
    ...(resetAtMs === undefined ? {} : { resetAtMs }),
  };
}

export function parseCodexUsageWindows(
  data: unknown,
  nowMs = Date.now(),
): CodexUsageWindow[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];

  const rateLimit = (data as Record<string, unknown>).rate_limit;
  if (!rateLimit || typeof rateLimit !== "object" || Array.isArray(rateLimit)) {
    return [];
  }

  const record = rateLimit as Record<string, unknown>;
  return [record.primary_window, record.secondary_window]
    .map((window) => parseWindow(window, nowMs))
    .filter((window): window is CodexUsageWindow => window !== undefined);
}

export function formatCodexWindowDuration(windowSeconds: number): string {
  const minutes = Math.max(1, Math.round(windowSeconds / 60));

  if (Math.abs(minutes - FIVE_HOURS_MINUTES) <= 5) return "5h";
  if (Math.abs(minutes - WEEK_MINUTES) <= 60) return "weekly";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h`;
  return `${Math.round(minutes / (24 * 60))}d`;
}

export function formatTimeUntilReset(
  resetAtMs: number,
  nowMs = Date.now(),
): string {
  const remainingMs = resetAtMs - nowMs;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "now";

  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  const mins = minutes % 60;

  if (days > 0) return `${days}d${hours > 0 ? ` ${hours}h` : ""}`;
  if (hours > 0) return `${hours}h${mins > 0 ? ` ${mins}m` : ""}`;
  return `${minutes}m`;
}
