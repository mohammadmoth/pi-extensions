import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { WorkflowDefinition, WorkflowRunState } from "./schema.ts";

export const CHECKPOINT_VERSION = 1;
export const MAX_CHECKPOINT_BYTES = 1024 * 1024;
const DIRECTORY_FLAGS = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
const FILE_READ_FLAGS = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW;
const DESCRIPTOR_ROOT = fs.existsSync("/proc/self/fd") ? "/proc/self/fd" : fs.existsSync("/dev/fd") ? "/dev/fd" : undefined;

export interface ArtifactReference {
  relativePath: string;
  sha256: string;
  bytes: number;
}

export interface WorkflowCheckpoint {
  version: 1;
  runId: string;
  workflowId: string;
  definitionPath: string;
  definitionHash: string;
  input: string;
  status: WorkflowRunState["status"];
  state: Omit<WorkflowRunState, "steer" | "abort">;
  transitionCount: number;
  currentPhaseId?: string;
  updatedAt: number;
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([key]) => key !== "path" && key !== "source").sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
}
export function definitionHash(definition: WorkflowDefinition): string {
  return createHash("sha256").update(JSON.stringify(stable(definition))).digest("hex");
}
export function workflowRunsRoot(root = path.join(getAgentDir(), "workflows", "runs")): string { return root; }
function assertId(value: string, label: string): void { if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw new Error(`Invalid ${label}`); }
function fdPath(fd: number, name?: string): string {
  if (!DESCRIPTOR_ROOT) throw new Error("Secure workflow persistence requires descriptor-relative filesystem access");
  return name ? `${DESCRIPTOR_ROOT}/${fd}/${name}` : `${DESCRIPTOR_ROOT}/${fd}`;
}
function assertSafeName(name: string): void {
  if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\\")) throw new Error("Unsafe workflow state path component");
}

/** Opens a directory one component at a time. All later operations use the returned
 * descriptor, so replacing an already-open ancestor cannot redirect a write. */
function openPrivateDirectory(directory: string, create = true): number {
  if (!DESCRIPTOR_ROOT) throw new Error("Secure workflow persistence requires descriptor-relative filesystem access");
  const absolute = path.resolve(directory);
  let fd = fs.openSync(path.parse(absolute).root, DIRECTORY_FLAGS);
  try {
    for (const component of absolute.slice(path.parse(absolute).root.length).split(path.sep).filter(Boolean)) {
      assertSafeName(component);
      const child = fdPath(fd, component);
      let next: number;
      try { next = fs.openSync(child, DIRECTORY_FLAGS); }
      catch (error) {
        if (!create || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        fs.mkdirSync(child, { mode: 0o700 });
        next = fs.openSync(child, DIRECTORY_FLAGS);
      }
      const stat = fs.fstatSync(next);
      if (!stat.isDirectory()) { fs.closeSync(next); throw new Error(`Unsafe workflow state directory: ${directory}`); }
      fs.closeSync(fd);
      fd = next;
    }
    if (absolute !== path.parse(absolute).root) try { fs.fchmodSync(fd, 0o700); } catch { /* creation mode remains authoritative */ }
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}

function traverseDirectories(fd: number, components: readonly string[], create: boolean): number {
  try {
    for (const component of components) {
      assertSafeName(component);
      const child = fdPath(fd, component);
      let next: number;
      try { next = fs.openSync(child, DIRECTORY_FLAGS); }
      catch (error) {
        if (!create || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        fs.mkdirSync(child, { mode: 0o700 });
        next = fs.openSync(child, DIRECTORY_FLAGS);
      }
      if (!fs.fstatSync(next).isDirectory()) { fs.closeSync(next); throw new Error(`Unsafe workflow state directory component: ${component}`); }
      try { fs.fchmodSync(next, 0o700); } catch { /* creation mode remains authoritative */ }
      fs.closeSync(fd);
      fd = next;
    }
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}
function openRelativeDirectory(baseDirectory: string, components: readonly string[], create = true): number {
  return traverseDirectories(openPrivateDirectory(baseDirectory, create), components, create);
}
function openRelativeDirectoryFromFd(baseFd: number, components: readonly string[], create = true): number {
  const duplicate = fs.openSync(fdPath(baseFd), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
  return traverseDirectories(duplicate, components, create);
}

function jsonBytes(value: unknown): Buffer { return Buffer.from(`${JSON.stringify(value, null, 2)}\n`, "utf8"); }
function atomicJsonInDirectory(directoryFd: number, name: string, value: unknown): Buffer {
  assertSafeName(name);
  const temporary = `${name}.tmp-${process.pid}-${randomUUID()}`;
  const data = jsonBytes(value);
  const tempPath = fdPath(directoryFd, temporary);
  const fd = fs.openSync(tempPath, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { fs.renameSync(tempPath, fdPath(directoryFd, name)); }
  catch (error) { try { fs.unlinkSync(tempPath); } catch { /* best effort */ } throw error; }
  fs.fsyncSync(directoryFd);
  return data;
}
function readFileInDirectory(directoryFd: number, name: string, maximumBytes: number): Buffer {
  assertSafeName(name);
  const fd = fs.openSync(fdPath(directoryFd, name), FILE_READ_FLAGS);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > maximumBytes) throw new Error("Unsafe or oversized workflow state file");
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}
function parseRelative(relative: string): string[] {
  if (!/^[a-zA-Z0-9_.\/-]+$/.test(relative)) throw new Error("Invalid workflow artifact path");
  const parts = relative.split("/");
  if (parts.length === 0 || parts.some((part) => !part || part === "." || part === "..")) throw new Error("Invalid workflow artifact path");
  parts.forEach(assertSafeName);
  return parts;
}

export function runDirectory(runId: string, root = workflowRunsRoot()): string { assertId(runId, "run id"); return path.join(path.resolve(root), runId); }
function openRunDirectory(runId: string, root: string, create = true): number {
  assertId(runId, "run id");
  return openRelativeDirectory(path.resolve(root), [runId], create);
}
export function writeCheckpoint(checkpoint: WorkflowCheckpoint, root = workflowRunsRoot()): string {
  if (checkpoint.version !== CHECKPOINT_VERSION || checkpoint.runId !== checkpoint.state.runId) throw new Error("Invalid workflow checkpoint identity");
  const fd = openRunDirectory(checkpoint.runId, root);
  try { atomicJsonInDirectory(fd, "checkpoint.json", checkpoint); } finally { fs.closeSync(fd); }
  return path.join(runDirectory(checkpoint.runId, root), "checkpoint.json");
}
export function writeRunArtifact(runId: string, relative: string, value: unknown, root = workflowRunsRoot()): string {
  const parts = parseRelative(relative);
  const name = parts.pop()!;
  const runFd = openRunDirectory(runId, root);
  let parentFd: number | undefined;
  try {
    parentFd = parts.length ? openRelativeDirectoryFromFd(runFd, parts) : fs.openSync(fdPath(runFd), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
    atomicJsonInDirectory(parentFd, name, value);
  } finally {
    if (parentFd !== undefined) fs.closeSync(parentFd);
    fs.closeSync(runFd);
  }
  return path.join(runDirectory(runId, root), ...parseRelative(relative));
}
export function writeRunArtifactReference(runId: string, relative: string, value: unknown, root = workflowRunsRoot()): ArtifactReference {
  writeRunArtifact(runId, relative, value, root);
  const data = jsonBytes(value);
  return { relativePath: relative, sha256: createHash("sha256").update(data).digest("hex"), bytes: data.length };
}
export function readRunArtifact<T>(runId: string, reference: ArtifactReference, root = workflowRunsRoot(), maximumBytes = MAX_CHECKPOINT_BYTES): T {
  if (!reference || !Number.isInteger(reference.bytes) || reference.bytes < 1 || reference.bytes > maximumBytes || !/^[a-f0-9]{64}$/.test(reference.sha256)) throw new Error("Malformed workflow artifact reference");
  const parts = parseRelative(reference.relativePath);
  const name = parts.pop()!;
  const runFd = openRunDirectory(runId, root, false);
  let parentFd: number | undefined;
  try {
    parentFd = parts.length ? openRelativeDirectoryFromFd(runFd, parts, false) : fs.openSync(fdPath(runFd), fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
    const data = readFileInDirectory(parentFd, name, maximumBytes);
    if (data.length !== reference.bytes || createHash("sha256").update(data).digest("hex") !== reference.sha256) throw new Error(`Workflow artifact integrity mismatch: ${reference.relativePath}`);
    return JSON.parse(data.toString("utf8")) as T;
  } finally {
    if (parentFd !== undefined) fs.closeSync(parentFd);
    fs.closeSync(runFd);
  }
}
export function appendEvent(runId: string, event: Record<string, unknown>, root = workflowRunsRoot(), maxBytes = 1024 * 1024, segments = 3): string {
  const dirFd = openRunDirectory(runId, root);
  try {
    const name = "events.jsonl";
    const line = Buffer.from(`${JSON.stringify({ ...event, timestamp: event.timestamp ?? Date.now() })}\n`, "utf8");
    if (line.length > 64 * 1024) throw new Error("Workflow event exceeds 64 KiB");
    let size = 0;
    try {
      const existing = fs.openSync(fdPath(dirFd, name), FILE_READ_FLAGS);
      try { const stat = fs.fstatSync(existing); if (!stat.isFile()) throw new Error("Unsafe workflow event file"); size = stat.size; } finally { fs.closeSync(existing); }
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    if (size + line.length > maxBytes) {
      for (let index = segments - 1; index >= 1; index--) {
        const from = index === 1 ? name : `${name}.${index - 1}`;
        const to = `${name}.${index}`;
        try { fs.renameSync(fdPath(dirFd, from), fdPath(dirFd, to)); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      }
    }
    const eventFd = fs.openSync(fdPath(dirFd, name), fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW, 0o600);
    try { if (!fs.fstatSync(eventFd).isFile()) throw new Error("Unsafe workflow event file"); fs.writeFileSync(eventFd, line); fs.fsyncSync(eventFd); } finally { fs.closeSync(eventFd); }
    fs.fsyncSync(dirFd);
  } finally { fs.closeSync(dirFd); }
  return path.join(runDirectory(runId, root), "events.jsonl");
}
export function readCheckpoint(runId: string, root = workflowRunsRoot()): WorkflowCheckpoint {
  const fd = openRunDirectory(runId, root, false);
  let parsed: WorkflowCheckpoint;
  try { parsed = JSON.parse(readFileInDirectory(fd, "checkpoint.json", MAX_CHECKPOINT_BYTES).toString("utf8")) as WorkflowCheckpoint; }
  finally { fs.closeSync(fd); }
  if (parsed.version !== CHECKPOINT_VERSION || parsed.runId !== runId || !parsed.state || parsed.state.runId !== runId) throw new Error("Unsupported or malformed workflow checkpoint");
  for (const phase of parsed.state.phases) for (const attempt of phase.attempts ?? []) {
    if (attempt.resultArtifact) {
      const expected = `phases/${phase.id}/attempt-${attempt.attempt}/result.json`;
      if (attempt.resultArtifact.relativePath !== expected) throw new Error("Malformed workflow result reference");
      readRunArtifact(runId, attempt.resultArtifact, root, 256 * 1024);
    }
    if (attempt.outputArtifact) {
      const expected = `phases/${phase.id}/attempt-${attempt.attempt}/output.json`;
      if (attempt.outputArtifact.relativePath !== expected) throw new Error("Malformed workflow output reference");
      readRunArtifact(runId, attempt.outputArtifact, root, 256 * 1024);
    }
  }
  return parsed;
}
export function listCheckpoints(root = workflowRunsRoot()): Array<{ checkpoint?: WorkflowCheckpoint; runId: string; error?: string }> {
  let rootFd: number;
  try { rootFd = openPrivateDirectory(root); } catch (error) { return [{ runId: "state-root", error: error instanceof Error ? error.message : String(error) }]; }
  const results: Array<{ checkpoint?: WorkflowCheckpoint; runId: string; error?: string }> = [];
  try {
    for (const runId of fs.readdirSync(fdPath(rootFd)).sort().slice(-500)) {
      try { assertId(runId, "run id"); results.push({ runId, checkpoint: readCheckpoint(runId, root) }); }
      catch (error) { results.push({ runId, error: error instanceof Error ? error.message : String(error) }); }
    }
  } finally { fs.closeSync(rootFd); }
  return results;
}
export interface RunLock { runId: string; token: string; directory: string; root: string; }
export function acquireRunLock(runId: string, root = workflowRunsRoot(), staleMs = 30_000): RunLock {
  const resolvedRoot = path.resolve(root);
  const runFd = openRunDirectory(runId, resolvedRoot);
  const token = randomUUID();
  try {
    try { fs.mkdirSync(fdPath(runFd, "lock"), { mode: 0o700 }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false);
      let owner: any;
      try { owner = JSON.parse(readFileInDirectory(lockFd, "owner.json", 64 * 1024).toString("utf8")); } catch { throw new Error(`Workflow run ${runId} has an unreadable ownership lock`); }
      finally { fs.closeSync(lockFd); }
      const sameHost = owner.hostname === os.hostname();
      let alive = true; try { process.kill(Number(owner.pid), 0); } catch (failure) { alive = (failure as NodeJS.ErrnoException).code === "EPERM"; }
      if (!sameHost || alive || Date.now() - Number(owner.createdAt) < Math.max(5000, staleMs)) throw new Error(`Workflow run ${runId} is already owned`);
      fs.renameSync(fdPath(runFd, "lock"), fdPath(runFd, `lock.stale-${Date.now()}-${randomUUID()}`));
      fs.mkdirSync(fdPath(runFd, "lock"), { mode: 0o700 });
    }
    const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false);
    try { atomicJsonInDirectory(lockFd, "owner.json", { token, pid: process.pid, hostname: os.hostname(), createdAt: Date.now() }); }
    finally { fs.closeSync(lockFd); }
  } finally { fs.closeSync(runFd); }
  return { runId, token, directory: path.join(runDirectory(runId, resolvedRoot), "lock"), root: resolvedRoot };
}
export function releaseRunLock(lock: RunLock): void {
  const runFd = openRunDirectory(lock.runId, lock.root, false);
  try {
    const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false);
    let owner: any;
    try {
      owner = JSON.parse(readFileInDirectory(lockFd, "owner.json", 64 * 1024).toString("utf8"));
      if (owner.token !== lock.token) throw new Error("Workflow lock ownership changed; refusing release");
      fs.unlinkSync(fdPath(lockFd, "owner.json"));
    } finally { fs.closeSync(lockFd); }
    fs.rmdirSync(fdPath(runFd, "lock"));
  } finally { fs.closeSync(runFd); }
}
