import * as fs from "node:fs";
import * as path from "node:path";
import type { SubagentRecord } from "../types.ts";

export function appendAgentEvent(
  record: SubagentRecord,
  type: string,
  fields: Record<string, unknown> = {},
  maxBytes = 1024 * 1024,
  segments = 3,
): string | undefined {
  if (!record.sessionDir) return undefined;
  fs.mkdirSync(record.sessionDir, { recursive: true, mode: 0o700 });
  const file = path.join(record.sessionDir, "events.jsonl");
  const safeFields = Object.fromEntries(Object.entries(fields).filter(([key]) => !/prompt|output|message|environment|credential|secret/i.test(key)));
  const line = `${JSON.stringify({ version: 1, type, timestamp: Date.now(), traceId: record.traceId, nodeId: record.nodeId, parentNodeId: record.parentNodeId, agentId: record.id, status: record.status, turnId: record.currentTurnId, ...safeFields })}\n`;
  if (Buffer.byteLength(line) > 64 * 1024) throw new Error("Agent event exceeds 64 KiB");
  if (fs.existsSync(file) && fs.statSync(file).size + Buffer.byteLength(line) > maxBytes) {
    for (let index = segments - 1; index >= 1; index--) {
      const from = index === 1 ? file : `${file}.${index - 1}`;
      if (fs.existsSync(from)) fs.renameSync(from, `${file}.${index}`);
    }
  }
  fs.appendFileSync(file, line, { encoding: "utf8", mode: 0o600 });
  record.eventLogPath = file;
  return file;
}
