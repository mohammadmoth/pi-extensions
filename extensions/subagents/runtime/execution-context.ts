import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { SkillMetadata } from "../skill-selector.ts";
import { safeWriteJson } from "../utils.ts";

export interface ExecutionContextEnvelope {
  version: 1;
  traceId: string;
  nodeId: string;
  parentNodeId?: string;
  nodeType: "workflow-phase" | "subagent";
  traceRoot: string;
  workflowRunId?: string;
  workflowPhaseId?: string;
  attempt?: number;
  skillScope: { path: string; sha256: string };
  /** Validated inherited maximum; runtime-only and never serialized. */
  permittedSkills?: SkillMetadata[];
}

const ID = /^[A-Za-z0-9:_-]{1,256}$/;
const DIRECTORY_FLAGS = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
const FILE_FLAGS = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW;
const DESCRIPTOR_ROOT = fs.existsSync("/proc/self/fd") ? "/proc/self/fd" : fs.existsSync("/dev/fd") ? "/dev/fd" : undefined;
function contained(root: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${path.sep}`);
}
function descriptorPath(fd: number, name?: string): string {
  if (!DESCRIPTOR_ROOT) throw new Error("Secure execution context validation requires descriptor-relative filesystem access");
  return name ? `${DESCRIPTOR_ROOT}/${fd}/${name}` : `${DESCRIPTOR_ROOT}/${fd}`;
}
function safeComponent(component: string): void {
  if (!component || component === "." || component === ".." || component.includes("/") || component.includes("\\"))
    throw new Error("Unsafe execution context path component");
}
function openDirectoryNoFollow(directory: string): number {
  if (!DESCRIPTOR_ROOT) throw new Error("Secure execution context validation requires descriptor-relative filesystem access");
  const absolute = path.resolve(directory);
  const parsed = path.parse(absolute);
  let fd = fs.openSync(parsed.root, DIRECTORY_FLAGS);
  try {
    for (const component of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
      safeComponent(component);
      const next = fs.openSync(descriptorPath(fd, component), DIRECTORY_FLAGS);
      if (!fs.fstatSync(next).isDirectory()) { fs.closeSync(next); throw new Error("Unsafe execution trace root"); }
      fs.closeSync(fd);
      fd = next;
    }
    return fd;
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}
function readScopeAnchored(traceRoot: string, scopePath: string): Buffer {
  const relative = path.relative(path.resolve(traceRoot), path.resolve(scopePath));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Execution context paths escape the trace root");
  const components = relative.split(path.sep);
  const name = components.pop()!;
  components.forEach(safeComponent);
  safeComponent(name);
  let directoryFd = openDirectoryNoFollow(traceRoot);
  try {
    for (const component of components) {
      const next = fs.openSync(descriptorPath(directoryFd, component), DIRECTORY_FLAGS);
      if (!fs.fstatSync(next).isDirectory()) { fs.closeSync(next); throw new Error("Unsafe execution Skill scope directory"); }
      fs.closeSync(directoryFd);
      directoryFd = next;
    }
    const fileFd = fs.openSync(descriptorPath(directoryFd, name), FILE_FLAGS);
    try {
      const stat = fs.fstatSync(fileFd);
      if (!stat.isFile() || stat.size > 256 * 1024 || (typeof process.getuid === "function" && stat.uid !== process.getuid()))
        throw new Error("Unsafe execution Skill scope");
      return fs.readFileSync(fileFd);
    } finally { fs.closeSync(fileFd); }
  } finally { fs.closeSync(directoryFd); }
}
function hash(file: string): string { return createHash("sha256").update(fs.readFileSync(file)).digest("hex"); }

export function parseExecutionContext(raw = process.env.PI_EXECUTION_CONTEXT): ExecutionContextEnvelope | undefined {
  if (!raw) return undefined;
  if (Buffer.byteLength(raw) > 16 * 1024) throw new Error("Execution context exceeds 16 KiB");
  const value = JSON.parse(raw) as ExecutionContextEnvelope;
  if (value.version !== 1 || !ID.test(value.traceId) || !ID.test(value.nodeId) || (value.parentNodeId !== undefined && !ID.test(value.parentNodeId)))
    throw new Error("Malformed execution context identity");
  if (value.nodeType !== "workflow-phase" && value.nodeType !== "subagent") throw new Error("Unsupported execution context node type");
  if (!path.isAbsolute(value.traceRoot) || !path.isAbsolute(value.skillScope?.path) || !contained(value.traceRoot, value.skillScope.path))
    throw new Error("Execution context paths escape the trace root");
  const scopeBytes = readScopeAnchored(value.traceRoot, value.skillScope.path);
  if (!/^[a-f0-9]{64}$/.test(value.skillScope.sha256) || createHash("sha256").update(scopeBytes).digest("hex") !== value.skillScope.sha256)
    throw new Error("Execution Skill scope hash mismatch");
  const scope = JSON.parse(scopeBytes.toString("utf8"));
  if (scope?.version !== 1 || !Array.isArray(scope.skills) || scope.skills.length > 64) throw new Error("Malformed execution Skill scope");
  const permittedSkills: SkillMetadata[] = scope.skills.map((skill: unknown) => {
    if (!skill || typeof skill !== "object" || Array.isArray(skill)) throw new Error("Malformed execution Skill scope entry");
    const item = skill as Record<string, unknown>;
    if (typeof item.name !== "string" || !item.name.trim() || typeof item.description !== "string" || typeof item.filePath !== "string" || !path.isAbsolute(item.filePath))
      throw new Error("Malformed execution Skill scope entry");
    return { name: item.name, description: item.description, filePath: path.resolve(item.filePath), sourceInfo: item.sourceInfo as SkillMetadata["sourceInfo"] };
  });
  return { ...value, permittedSkills };
}

export function createSubagentExecutionContext(
  parent: ExecutionContextEnvelope | undefined,
  input: { id: string; sessionDir: string; skills: readonly SkillMetadata[]; parentNodeId?: string },
): ExecutionContextEnvelope {
  const traceRoot = parent?.traceRoot ?? path.dirname(input.sessionDir);
  const scopePath = parent ? path.join(traceRoot, "agents", input.id, "skill-scope.json") : path.join(input.sessionDir, "skill-scope.json");
  const permittedSkills = parent?.permittedSkills ?? input.skills;
  safeWriteJson(scopePath, { version: 1, skills: permittedSkills.map((skill) => ({ name: skill.name, description: skill.description, filePath: path.resolve(skill.filePath), sourceInfo: skill.sourceInfo })) });
  const context: ExecutionContextEnvelope = {
    version: 1,
    traceId: parent?.traceId ?? input.id,
    nodeId: `agent:${input.id}`,
    parentNodeId: parent?.nodeId ?? input.parentNodeId,
    nodeType: "subagent",
    traceRoot,
    workflowRunId: parent?.workflowRunId,
    workflowPhaseId: parent?.workflowPhaseId,
    attempt: parent?.attempt,
    skillScope: { path: scopePath, sha256: hash(scopePath) },
  };
  const nodePath = path.join(traceRoot, "agents", input.id, "node.json");
  if (!contained(traceRoot, nodePath)) throw new Error("Subagent trace node escapes trace root");
  safeWriteJson(nodePath, { ...context, agentId: input.id, artifactDirectory: input.sessionDir, status: "created" });
  return context;
}

export function updateSubagentTraceNode(context: ExecutionContextEnvelope, fields: Record<string, unknown>): void {
  const nodePath = path.join(context.traceRoot, "agents", context.nodeId.replace(/^agent:/, ""), "node.json");
  if (!contained(context.traceRoot, nodePath)) throw new Error("Subagent trace node escapes trace root");
  safeWriteJson(nodePath, { ...context, ...fields, updatedAt: Date.now() });
}

function readAgentManifestAnchored(root: string, candidate: string): Record<string, unknown> {
  const resolvedRoot = path.resolve(root);
  const file = candidate.endsWith(".json") ? path.resolve(candidate) : path.resolve(candidate, "agent.json");
  if (!contained(resolvedRoot, file)) throw new Error("Agent manifest path escapes the configured artifact root");
  const relative = path.relative(resolvedRoot, file);
  const components = relative.split(path.sep);
  const name = components.pop()!;
  components.forEach(safeComponent);
  safeComponent(name);
  let directoryFd = openDirectoryNoFollow(resolvedRoot);
  try {
    for (const component of components) {
      const next = fs.openSync(descriptorPath(directoryFd, component), DIRECTORY_FLAGS);
      if (!fs.fstatSync(next).isDirectory()) { fs.closeSync(next); throw new Error("Unsafe agent manifest directory"); }
      fs.closeSync(directoryFd);
      directoryFd = next;
    }
    const fileFd = fs.openSync(descriptorPath(directoryFd, name), FILE_FLAGS);
    try {
      const stat = fs.fstatSync(fileFd);
      if (!stat.isFile() || stat.size > 256 * 1024) throw new Error("Unsafe agent manifest");
      const parsed = JSON.parse(fs.readFileSync(fileFd, "utf8")) as Record<string, unknown>;
      if ((parsed.version !== 2 && parsed.version !== 3) || typeof parsed.agent_id !== "string") throw new Error("Unsupported agent manifest");
      return parsed;
    } finally { fs.closeSync(fileFd); }
  } finally { fs.closeSync(directoryFd); }
}

export function inspectAgentManifest(root: string, reference: string): Record<string, unknown> {
  const resolvedRoot = path.resolve(root);
  if (path.isAbsolute(reference)) return readAgentManifestAnchored(resolvedRoot, reference);
  let rootFd: number;
  try { rootFd = openDirectoryNoFollow(resolvedRoot); }
  catch { throw new Error(`Agent manifest not found: ${reference}`); }
  try {
    for (const session of fs.readdirSync(descriptorPath(rootFd)).slice(-500)) {
      safeComponent(session);
      let sessionFd: number;
      try { sessionFd = fs.openSync(descriptorPath(rootFd, session), DIRECTORY_FLAGS); }
      catch { continue; }
      try {
        for (const agent of fs.readdirSync(descriptorPath(sessionFd)).slice(-500)) {
          safeComponent(agent);
          let parsed: Record<string, unknown>;
          try { parsed = readAgentManifestAnchored(resolvedRoot, path.join(resolvedRoot, session, agent, "agent.json")); }
          catch { continue; }
          if (agent === reference || parsed.agent_name === reference || parsed.task_name === reference) return parsed;
        }
      } finally { fs.closeSync(sessionFd); }
    }
  } finally { fs.closeSync(rootFd); }
  throw new Error(`Agent manifest not found: ${reference}`);
}

export function serializeExecutionContext(context: ExecutionContextEnvelope): string {
  const { permittedSkills: _permittedSkills, ...wireContext } = context;
  const encoded = JSON.stringify(wireContext);
  if (Buffer.byteLength(encoded) > 16 * 1024) throw new Error("Execution context exceeds 16 KiB");
  return encoded;
}
