import * as fs from "node:fs";
import * as path from "node:path";
import type { SubagentRecord } from "../types.ts";

const DIRECTORY_FLAGS = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
const DESCRIPTOR_ROOT = fs.existsSync("/proc/self/fd") ? "/proc/self/fd" : fs.existsSync("/dev/fd") ? "/dev/fd" : undefined;
function fdPath(fd: number, name?: string): string {
  if (!DESCRIPTOR_ROOT) throw new Error("Secure agent event logging requires descriptor-relative filesystem access");
  return name ? `${DESCRIPTOR_ROOT}/${fd}/${name}` : `${DESCRIPTOR_ROOT}/${fd}`;
}
function safeComponent(value: string): void {
  if (!value || value === "." || value === ".." || value.includes("/") || value.includes("\\")) throw new Error("Unsafe agent event path component");
}
function openPrivateDirectory(directory: string): number {
  const absolute = path.resolve(directory);
  const parsed = path.parse(absolute);
  let fd = fs.openSync(parsed.root, DIRECTORY_FLAGS);
  try {
    for (const component of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
      safeComponent(component);
      let next: number;
      try { next = fs.openSync(fdPath(fd, component), DIRECTORY_FLAGS); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        fs.mkdirSync(fdPath(fd, component), { mode: 0o700 });
        next = fs.openSync(fdPath(fd, component), DIRECTORY_FLAGS);
      }
      if (!fs.fstatSync(next).isDirectory()) { fs.closeSync(next); throw new Error("Unsafe agent event directory"); }
      fs.closeSync(fd);
      fd = next;
    }
    return fd;
  } catch (error) { fs.closeSync(fd); throw error; }
}

export function appendAgentEvent(
  record: SubagentRecord,
  type: string,
  fields: Record<string, unknown> = {},
  maxBytes = 1024 * 1024,
  segments = 3,
): string | undefined {
  if (!record.sessionDir) return undefined;
  const directoryFd = openPrivateDirectory(record.sessionDir);
  const name = "events.jsonl";
  try {
    const safeFields = Object.fromEntries(Object.entries(fields).filter(([key]) => !/prompt|output|message|environment|credential|secret/i.test(key)));
    const line = `${JSON.stringify({ version: 1, type, timestamp: Date.now(), traceId: record.traceId, nodeId: record.nodeId, parentNodeId: record.parentNodeId, agentId: record.id, status: record.status, turnId: record.currentTurnId, ...safeFields })}\n`;
    if (Buffer.byteLength(line) > 64 * 1024) throw new Error("Agent event exceeds 64 KiB");
    let size = 0;
    try {
      const currentFd = fs.openSync(fdPath(directoryFd, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try { const stat = fs.fstatSync(currentFd); if (!stat.isFile()) throw new Error("Unsafe agent event file"); size = stat.size; }
      finally { fs.closeSync(currentFd); }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    if (size + Buffer.byteLength(line) > maxBytes) {
      for (let index = segments - 1; index >= 1; index--) {
        const from = index === 1 ? name : `${name}.${index - 1}`;
        try { fs.renameSync(fdPath(directoryFd, from), fdPath(directoryFd, `${name}.${index}`)); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      }
    }
    const eventFd = fs.openSync(fdPath(directoryFd, name), fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW, 0o600);
    try { if (!fs.fstatSync(eventFd).isFile()) throw new Error("Unsafe agent event file"); fs.writeFileSync(eventFd, line); fs.fsyncSync(eventFd); }
    finally { fs.closeSync(eventFd); }
    fs.fsyncSync(directoryFd);
  } finally { fs.closeSync(directoryFd); }
  const file = path.join(record.sessionDir, name);
  record.eventLogPath = file;
  return file;
}
