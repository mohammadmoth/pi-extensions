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
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stable(item)]));
  return value;
}
export function definitionHash(definition: WorkflowDefinition): string {
  const { path: _path, source: _source, ...semanticDefinition } = definition;
  return createHash("sha256").update(JSON.stringify(stable(semanticDefinition))).digest("hex");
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
const WORKFLOW_STATUSES = new Set(["pending", "running", "succeeded", "failed", "aborted", "interrupted"]);
const ATTEMPT_CURSORS = new Set(["started", "prompt-accepted", "raw-complete", "validation-failed", "validated"]);
function assertArtifactEnvelope(value: unknown, phaseId: string, attempt: number, kind: "result" | "output"): void {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Malformed workflow ${kind} artifact`);
  const artifact = value as Record<string, unknown>;
  if (artifact.version !== 1 || artifact.phaseId !== phaseId || artifact.attempt !== attempt)
    throw new Error(`Malformed workflow ${kind} artifact identity`);
  if (kind === "result" && (!Array.isArray(artifact.structuredMessages) || typeof artifact.terminalText !== "string"))
    throw new Error("Malformed workflow result artifact payload");
  if (kind === "output" && (typeof artifact.output !== "string" || (artifact.structured !== undefined && (!artifact.structured || typeof artifact.structured !== "object" || Array.isArray(artifact.structured)))))
    throw new Error("Malformed workflow output artifact payload");
}
export function readCheckpoint(runId: string, root = workflowRunsRoot()): WorkflowCheckpoint {
  const fd = openRunDirectory(runId, root, false);
  let parsed: WorkflowCheckpoint;
  try { parsed = JSON.parse(readFileInDirectory(fd, "checkpoint.json", MAX_CHECKPOINT_BYTES).toString("utf8")) as WorkflowCheckpoint; }
  finally { fs.closeSync(fd); }
  if (parsed.version !== CHECKPOINT_VERSION || parsed.runId !== runId || !parsed.state || parsed.state.runId !== runId || !Array.isArray(parsed.state.phases) || !WORKFLOW_STATUSES.has(parsed.status) || !WORKFLOW_STATUSES.has(parsed.state.status)) throw new Error("Unsupported or malformed workflow checkpoint");
  for (const phase of parsed.state.phases) {
    if (!phase || !WORKFLOW_STATUSES.has(phase.status)) throw new Error("Malformed workflow checkpoint phase status");
    for (const attempt of phase.attempts ?? []) {
      if (!attempt || !WORKFLOW_STATUSES.has(attempt.status) || (attempt.cursor !== undefined && !ATTEMPT_CURSORS.has(attempt.cursor))) throw new Error("Malformed workflow checkpoint attempt state");
    if (attempt.resultArtifact) {
      const expected = `phases/${phase.id}/attempt-${attempt.attempt}/result.json`;
      if (attempt.resultArtifact.relativePath !== expected) throw new Error("Malformed workflow result reference");
      assertArtifactEnvelope(readRunArtifact(runId, attempt.resultArtifact, root, 256 * 1024), phase.id, attempt.attempt, "result");
    }
      if (attempt.outputArtifact) {
        const expected = `phases/${phase.id}/attempt-${attempt.attempt}/output.json`;
        if (attempt.outputArtifact.relativePath !== expected) throw new Error("Malformed workflow output reference");
        assertArtifactEnvelope(readRunArtifact(runId, attempt.outputArtifact, root, 256 * 1024), phase.id, attempt.attempt, "output");
      }
    }
  }
  return parsed;
}

export function validateCheckpointForWorkflow(checkpoint: WorkflowCheckpoint, workflow: WorkflowDefinition): void {
  if (checkpoint.workflowId !== workflow.id || checkpoint.definitionPath !== workflow.path || checkpoint.definitionHash !== definitionHash(workflow))
    throw new Error("Workflow definition changed; refusing resume");
  if (!WORKFLOW_STATUSES.has(checkpoint.status) || !WORKFLOW_STATUSES.has(checkpoint.state.status) || checkpoint.status !== checkpoint.state.status || !Number.isSafeInteger(checkpoint.transitionCount) || checkpoint.transitionCount < 0)
    throw new Error("Malformed workflow checkpoint state");
  const expectedIds = workflow.phases.map((phase) => phase.id);
  if (new Set(expectedIds).size !== expectedIds.length) throw new Error("Workflow definition contains duplicate phase ids");
  const persisted = checkpoint.state.phases.filter((phase) => phase.id !== "report");
  if (persisted.length !== expectedIds.length || new Set(persisted.map((phase) => phase.id)).size !== persisted.length || persisted.some((phase) => !expectedIds.includes(phase.id)))
    throw new Error("Workflow checkpoint phase set does not match the definition");
  if (checkpoint.currentPhaseId !== undefined && !expectedIds.includes(checkpoint.currentPhaseId))
    throw new Error("Workflow checkpoint current phase is unknown");
  let attemptCount = 0;
  for (const phase of persisted) {
    if (!WORKFLOW_STATUSES.has(phase.status)) throw new Error("Workflow checkpoint phase status is invalid");
    let previousAttempt = 0;
    for (const attempt of phase.attempts ?? []) {
      if (!Number.isSafeInteger(attempt.attempt) || attempt.attempt <= previousAttempt) throw new Error("Workflow checkpoint attempts are not monotonic");
      if (!WORKFLOW_STATUSES.has(attempt.status) || (attempt.cursor !== undefined && !ATTEMPT_CURSORS.has(attempt.cursor))) throw new Error("Workflow checkpoint attempt status or cursor is invalid");
      previousAttempt = attempt.attempt;
      attemptCount++;
      const hasResult = attempt.resultArtifact !== undefined;
      const hasOutput = attempt.outputArtifact !== undefined;
      if ((attempt.cursor === "raw-complete" && !hasResult) || (attempt.cursor === "validated" && (!hasResult || !hasOutput)) || (hasOutput && attempt.cursor !== "validated"))
        throw new Error("Workflow checkpoint attempt cursor is inconsistent with its artifacts");
      if (attempt.status === "succeeded" && attempt.cursor !== "validated") throw new Error("Workflow checkpoint succeeded attempt is not validated");
    }
    const current = phase.currentAttempt;
    if (current !== undefined && !(phase.attempts ?? []).some((attempt) => attempt.attempt === current))
      throw new Error("Workflow checkpoint current attempt is unknown");
  }
  if (checkpoint.transitionCount < attemptCount) throw new Error("Workflow checkpoint transition count is nonmonotonic");
  if (checkpoint.status === "succeeded" && checkpoint.currentPhaseId !== undefined) throw new Error("Completed workflow checkpoint has an active cursor");
}
export interface TraceNodeSummary {
  nodeId: string;
  parentNodeId?: string;
  nodeType: string;
  status?: string;
  sessionFile?: string;
  artifactDirectory?: string;
}

export function inspectTraceNodes(runId: string, root = workflowRunsRoot(), limit = 256): TraceNodeSummary[] {
  const runFd = openRunDirectory(runId, root, false);
  let agentsFd: number | undefined;
  const nodes: TraceNodeSummary[] = [];
  try {
    try { agentsFd = openRelativeDirectoryFromFd(runFd, ["agents"], false); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
    for (const entry of fs.readdirSync(fdPath(agentsFd)).sort()) {
      if (nodes.length >= Math.max(1, Math.min(1000, limit))) throw new Error("Workflow trace node limit exceeded");
      assertSafeName(entry);
      let agentFd: number;
      try { agentFd = openRelativeDirectoryFromFd(agentsFd, [entry], false); }
      catch { throw new Error("Unsafe workflow trace agent directory"); }
      try {
        const parsed = JSON.parse(readFileInDirectory(agentFd, "node.json", 256 * 1024).toString("utf8")) as Record<string, unknown>;
        if (parsed.version !== 1 || typeof parsed.nodeId !== "string" || !/^agent:[A-Za-z0-9_-]{1,256}$/.test(parsed.nodeId) || (parsed.parentNodeId !== undefined && typeof parsed.parentNodeId !== "string") || parsed.nodeType !== "subagent")
          throw new Error("Malformed workflow trace node");
        nodes.push({ nodeId: parsed.nodeId, parentNodeId: parsed.parentNodeId as string | undefined, nodeType: parsed.nodeType, status: typeof parsed.status === "string" ? parsed.status : undefined, sessionFile: typeof parsed.sessionFile === "string" ? parsed.sessionFile : undefined, artifactDirectory: typeof parsed.artifactDirectory === "string" ? parsed.artifactDirectory : undefined });
      } finally { fs.closeSync(agentFd); }
    }
  } finally { if (agentsFd !== undefined) fs.closeSync(agentsFd); fs.closeSync(runFd); }
  const ids = new Set(nodes.map((node) => node.nodeId));
  if (ids.size !== nodes.length) throw new Error("Duplicate workflow trace node identity");
  for (const node of nodes) {
    const seen = new Set<string>([node.nodeId]);
    let parent = node.parentNodeId;
    while (parent && ids.has(parent)) {
      if (seen.has(parent)) throw new Error("Cyclic workflow trace lineage");
      seen.add(parent);
      parent = nodes.find((candidate) => candidate.nodeId === parent)?.parentNodeId;
    }
  }
  return nodes;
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
function removeDirectoryContentsAnchored(directoryFd: number): void {
  for (const name of fs.readdirSync(fdPath(directoryFd))) {
    assertSafeName(name);
    const itemPath = fdPath(directoryFd, name);
    const stat = fs.lstatSync(itemPath);
    if (stat.isSymbolicLink() || !stat.isDirectory()) { fs.unlinkSync(itemPath); continue; }
    const childFd = fs.openSync(itemPath, DIRECTORY_FLAGS);
    try { removeDirectoryContentsAnchored(childFd); } finally { fs.closeSync(childFd); }
    fs.rmdirSync(itemPath);
  }
}

export function pruneTerminalRuns(retain: number, root = workflowRunsRoot(), preserveRunId?: string): string[] {
  const limit = Math.max(1, Math.min(1000, Math.floor(retain)));
  let rootFd: number;
  try { rootFd = openPrivateDirectory(root, false); } catch { return []; }
  const eligible: Array<{ runId: string; updatedAt: number }> = [];
  try {
    for (const runId of fs.readdirSync(fdPath(rootFd)).slice(-2000)) {
      if (runId === preserveRunId) continue;
      try {
        assertId(runId, "run id");
        const checkpoint = readCheckpoint(runId, root);
        if (!(["succeeded", "failed", "aborted", "interrupted"] as string[]).includes(checkpoint.status)) continue;
        let runFd: number | undefined;
        try {
          runFd = openRunDirectory(runId, root, false);
          let owned = false;
          try { const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false); fs.closeSync(lockFd); owned = true; }
          catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") owned = true; }
          if (!owned) {
            try {
              const guardFd = openRelativeDirectoryFromFd(runFd, ["lock.acquire"], false);
              try {
                const entries = fs.readdirSync(fdPath(guardFd));
                // The acquisition directory persists after a clean release; only live or
                // malformed leases retain evidence and exclude a run from cleanup.
                owned = entries.some((entry) => entry === "owner.json" || entry === "recovery.json") || entries.some((entry) => !/^owner\.stale-[a-f0-9-]+\.json$/i.test(entry));
              } finally { fs.closeSync(guardFd); }
            } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") owned = true; }
          }
          if (owned) continue;
        } finally { if (runFd !== undefined) fs.closeSync(runFd); }
        eligible.push({ runId, updatedAt: checkpoint.updatedAt });
      } catch { /* corrupt and unsafe runs are preserved */ }
    }
    eligible.sort((a, b) => b.updatedAt - a.updatedAt || b.runId.localeCompare(a.runId));
    const removed: string[] = [];
    for (const candidate of eligible.slice(limit)) {
      let runFd: number;
      try { runFd = openRelativeDirectoryFromFd(rootFd, [candidate.runId], false); }
      catch { continue; }
      try { removeDirectoryContentsAnchored(runFd); } catch { fs.closeSync(runFd); continue; }
      fs.closeSync(runFd);
      try { fs.rmdirSync(fdPath(rootFd, candidate.runId)); removed.push(candidate.runId); } catch { /* replacement/active race: preserve */ }
    }
    return removed;
  } finally { fs.closeSync(rootFd); }
}

export interface RunLock { runId: string; token: string; directory: string; root: string; }
interface LockOwner { token: string; pid: number; hostname: string; createdAt: number; }
function parseLockOwner(value: unknown): LockOwner {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Malformed workflow lock owner");
  const owner = value as Record<string, unknown>;
  if (typeof owner.token !== "string" || !/^[a-f0-9-]{16,128}$/i.test(owner.token) || !Number.isSafeInteger(owner.pid) || (owner.pid as number) <= 0 || typeof owner.hostname !== "string" || !owner.hostname || !Number.isSafeInteger(owner.createdAt) || (owner.createdAt as number) <= 0)
    throw new Error("Malformed workflow lock owner");
  return owner as unknown as LockOwner;
}
function ownerIsProvablyDeadAndStale(owner: LockOwner, staleMs: number): boolean {
  if (owner.hostname !== os.hostname() || Date.now() - owner.createdAt < Math.max(5000, staleMs)) return false;
  try { process.kill(owner.pid, 0); return false; }
  catch (failure) { return (failure as NodeJS.ErrnoException).code === "ESRCH"; }
}
function openAcquisitionDirectory(runFd: number): number {
  try { return openRelativeDirectoryFromFd(runFd, ["lock.acquire"], false); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    try { return openRelativeDirectoryFromFd(runFd, ["lock.acquire"], true); }
    catch (creationError) {
      // A competing creator may have won between the failed open and mkdir.
      if ((creationError as NodeJS.ErrnoException).code !== "EEXIST") throw creationError;
      return openRelativeDirectoryFromFd(runFd, ["lock.acquire"], false);
    }
  }
}
function writeExclusiveLease(directoryFd: number, name: string, owner: LockOwner): boolean {
  assertSafeName(name);
  let fd: number;
  try { fd = fs.openSync(fdPath(directoryFd, name), fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, 0o600); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "EEXIST") return false; throw error; }
  try { fs.writeFileSync(fd, jsonBytes(owner)); fs.fsyncSync(fd); fs.fsyncSync(directoryFd); }
  finally { fs.closeSync(fd); }
  return true;
}
function readLease(directoryFd: number, name: string): { owner?: LockOwner; identity: { dev: number; ino: number }; empty: boolean; mtimeMs: number } {
  assertSafeName(name);
  const fd = fs.openSync(fdPath(directoryFd, name), FILE_READ_FLAGS);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > 64 * 1024) throw new Error("Unsafe workflow lock lease");
    if (stat.size === 0) return { identity: { dev: stat.dev, ino: stat.ino }, empty: true, mtimeMs: stat.mtimeMs };
    return { owner: parseLockOwner(JSON.parse(fs.readFileSync(fd).toString("utf8"))), identity: { dev: stat.dev, ino: stat.ino }, empty: false, mtimeMs: stat.mtimeMs };
  } finally { fs.closeSync(fd); }
}
function staleLease(lease: ReturnType<typeof readLease>, staleMs: number): boolean {
  return lease.empty ? Date.now() - lease.mtimeMs >= Math.max(5000, staleMs) : ownerIsProvablyDeadAndStale(lease.owner!, staleMs);
}
function releaseLease(directoryFd: number, name: string, token: string): void {
  const lease = readLease(directoryFd, name);
  if (!lease.owner || lease.owner.token !== token) throw new Error("Workflow lock acquisition guard ownership changed");
  fs.unlinkSync(fdPath(directoryFd, name));
  fs.fsyncSync(directoryFd);
}
function acquireRecoveryLease(guardFd: number, runId: string, staleMs: number, token: string): void {
  const owner: LockOwner = { token, pid: process.pid, hostname: os.hostname(), createdAt: Date.now() };
  if (writeExclusiveLease(guardFd, "recovery.json", owner)) return;
  let existing: ReturnType<typeof readLease>;
  try { existing = readLease(guardFd, "recovery.json"); }
  catch { throw new Error(`Workflow run ${runId} has an unreadable lock recovery guard`); }
  if (!staleLease(existing, staleMs)) throw new Error(`Workflow run ${runId} lock recovery is already in progress`);
  const staleName = `owner.stale-${randomUUID()}.json`;
  fs.renameSync(fdPath(guardFd, "recovery.json"), fdPath(guardFd, staleName));
  const archived = readLease(guardFd, staleName);
  if (archived.identity.dev !== existing.identity.dev || archived.identity.ino !== existing.identity.ino)
    throw new Error(`Workflow run ${runId} lock recovery guard changed during recovery`);
  if (!writeExclusiveLease(guardFd, "recovery.json", owner)) throw new Error(`Workflow run ${runId} lock recovery lost exclusivity`);
}
function acquireAcquisitionGuard(runFd: number, runId: string, staleMs: number, token: string): void {
  const owner: LockOwner = { token, pid: process.pid, hostname: os.hostname(), createdAt: Date.now() };
  const guardFd = openAcquisitionDirectory(runFd);
  try {
    if (writeExclusiveLease(guardFd, "owner.json", owner)) return;
    let existing: ReturnType<typeof readLease>;
    try { existing = readLease(guardFd, "owner.json"); }
    catch { throw new Error(`Workflow run ${runId} has an unreadable lock acquisition guard`); }
    if (!staleLease(existing, staleMs)) throw new Error(`Workflow run ${runId} lock acquisition is already in progress`);
    acquireRecoveryLease(guardFd, runId, staleMs, token);
    try {
      // Re-inspect while exclusively holding recovery.json, then verify the exact
      // inode moved into evidence before permitting a replacement owner lease.
      const current = readLease(guardFd, "owner.json");
      if (!staleLease(current, staleMs)) throw new Error(`Workflow run ${runId} lock acquisition is already in progress`);
      const staleName = `owner.stale-${randomUUID()}.json`;
      fs.renameSync(fdPath(guardFd, "owner.json"), fdPath(guardFd, staleName));
      const archived = readLease(guardFd, staleName);
      if (archived.identity.dev !== current.identity.dev || archived.identity.ino !== current.identity.ino)
        throw new Error(`Workflow run ${runId} lock acquisition guard changed during recovery`);
      if (!writeExclusiveLease(guardFd, "owner.json", owner)) throw new Error(`Workflow run ${runId} lock acquisition lost exclusivity`);
    } finally {
      // Recovery ownership is diagnostic only; never remove another claimant's lease.
      try { releaseLease(guardFd, "recovery.json", token); } catch { /* caller may still own owner.json */ }
    }
  } finally { fs.closeSync(guardFd); }
}
function releaseAcquisitionGuard(runFd: number, token: string): void {
  const guardFd = openAcquisitionDirectory(runFd);
  try {
    let released = false;
    for (const name of ["owner.json", "recovery.json"]) {
      try { releaseLease(guardFd, name, token); released = true; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT" && released) throw error;
        if ((error as NodeJS.ErrnoException).code !== "ENOENT" && !released) {
          // A changed lease must remain fail-closed; the durable lock token is
          // still returned by acquireRunLock once it has been written.
          throw error;
        }
      }
    }
  } finally { fs.closeSync(guardFd); }
}
export function acquireRunLock(runId: string, root = workflowRunsRoot(), staleMs = 30_000): RunLock {
  const resolvedRoot = path.resolve(root);
  const runFd = openRunDirectory(runId, resolvedRoot);
  const token = randomUUID();
  let acquisitionGuardOwned = false;
  let durableLockCreated = false;
  try {
    acquireAcquisitionGuard(runFd, runId, staleMs, token);
    acquisitionGuardOwned = true;
    try { fs.mkdirSync(fdPath(runFd, "lock"), { mode: 0o700 }); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false);
      let owner: LockOwner;
      let identity: { dev: number; ino: number };
      try {
        owner = parseLockOwner(JSON.parse(readFileInDirectory(lockFd, "owner.json", 64 * 1024).toString("utf8")));
        const stat = fs.fstatSync(lockFd);
        identity = { dev: stat.dev, ino: stat.ino };
      } catch { throw new Error(`Workflow run ${runId} has an unreadable ownership lock`); }
      finally { fs.closeSync(lockFd); }
      if (!ownerIsProvablyDeadAndStale(owner, staleMs)) throw new Error(`Workflow run ${runId} is already owned`);
      const staleName = `lock.stale-${Date.now()}-${randomUUID()}`;
      fs.renameSync(fdPath(runFd, "lock"), fdPath(runFd, staleName));
      const claimedFd = openRelativeDirectoryFromFd(runFd, [staleName], false);
      let claimedMatches = false;
      try { const stat = fs.fstatSync(claimedFd); claimedMatches = stat.dev === identity.dev && stat.ino === identity.ino; }
      finally { fs.closeSync(claimedFd); }
      if (!claimedMatches) {
        try { fs.renameSync(fdPath(runFd, staleName), fdPath(runFd, "lock")); } catch { /* preserve evidence and fail closed */ }
        throw new Error(`Workflow run ${runId} lock changed during stale recovery`);
      }
      try { fs.mkdirSync(fdPath(runFd, "lock"), { mode: 0o700 }); }
      catch (error) { throw new Error(`Workflow run ${runId} stale-lock recovery lost exclusivity: ${error instanceof Error ? error.message : String(error)}`); }
    }
    const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false);
    try { atomicJsonInDirectory(lockFd, "owner.json", { token, pid: process.pid, hostname: os.hostname(), createdAt: Date.now() }); durableLockCreated = true; }
    finally { fs.closeSync(lockFd); }
  } finally {
    if (acquisitionGuardOwned) {
      try { releaseAcquisitionGuard(runFd, token); }
      catch (error) {
        // Once the durable owner exists, losing diagnostic-lease cleanup must not
        // hide its token from the caller. releaseRunLock can retry this cleanup.
        if (!durableLockCreated) throw error;
      }
    }
    fs.closeSync(runFd);
  }
  return { runId, token, directory: path.join(runDirectory(runId, resolvedRoot), "lock"), root: resolvedRoot };
}
export function releaseRunLock(lock: RunLock): void {
  const runFd = openRunDirectory(lock.runId, lock.root, false);
  try {
    // A prior successful acquisition may have retained its matching guard lease
    // after a cleanup fault; retrying is safe and never releases another owner.
    try { releaseAcquisitionGuard(runFd, lock.token); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") { /* durable ownership remains authoritative */ } }
    const lockFd = openRelativeDirectoryFromFd(runFd, ["lock"], false);
    let owner: LockOwner;
    try {
      owner = parseLockOwner(JSON.parse(readFileInDirectory(lockFd, "owner.json", 64 * 1024).toString("utf8")));
      if (owner.token !== lock.token) throw new Error("Workflow lock ownership changed; refusing release");
      fs.unlinkSync(fdPath(lockFd, "owner.json"));
    } finally { fs.closeSync(lockFd); }
    fs.rmdirSync(fdPath(runFd, "lock"));
  } finally { fs.closeSync(runFd); }
}
