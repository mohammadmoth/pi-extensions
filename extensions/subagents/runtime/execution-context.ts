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
}

const ID = /^[A-Za-z0-9:_-]{1,256}$/;
function contained(root: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(`${resolvedRoot}${path.sep}`);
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
  const stat = fs.lstatSync(value.skillScope.path);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 256 * 1024) throw new Error("Unsafe execution Skill scope");
  if (!/^[a-f0-9]{64}$/.test(value.skillScope.sha256) || hash(value.skillScope.path) !== value.skillScope.sha256)
    throw new Error("Execution Skill scope hash mismatch");
  const scope = JSON.parse(fs.readFileSync(value.skillScope.path, "utf8"));
  if (scope?.version !== 1 || !Array.isArray(scope.skills) || scope.skills.length > 64) throw new Error("Malformed execution Skill scope");
  return value;
}

export function createSubagentExecutionContext(
  parent: ExecutionContextEnvelope | undefined,
  input: { id: string; sessionDir: string; skills: readonly SkillMetadata[]; parentNodeId?: string },
): ExecutionContextEnvelope {
  const traceRoot = parent?.traceRoot ?? path.dirname(input.sessionDir);
  const scopePath = parent ? path.join(traceRoot, "agents", input.id, "skill-scope.json") : path.join(input.sessionDir, "skill-scope.json");
  safeWriteJson(scopePath, { version: 1, skills: input.skills.map((skill) => ({ name: skill.name, description: skill.description, filePath: path.resolve(skill.filePath), sourceInfo: skill.sourceInfo })) });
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

export function inspectAgentManifest(root: string, reference: string): Record<string, unknown> {
  const resolvedRoot = path.resolve(root);
  const candidates: string[] = [];
  if (path.isAbsolute(reference)) candidates.push(path.resolve(reference));
  if (fs.existsSync(resolvedRoot)) {
    for (const session of fs.readdirSync(resolvedRoot).slice(-500)) {
      const sessionPath = path.join(resolvedRoot, session);
      let sessionStat: fs.Stats;
      try { sessionStat = fs.lstatSync(sessionPath); } catch { continue; }
      if (sessionStat.isSymbolicLink() || !sessionStat.isDirectory()) continue;
      for (const agent of fs.readdirSync(sessionPath).slice(-500)) {
        const file = path.join(sessionPath, agent, "agent.json");
        if (agent === reference) candidates.push(file);
        else {
          try {
            const stat = fs.lstatSync(file);
            if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 256 * 1024) continue;
            const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
            if (parsed.agent_name === reference || parsed.task_name === reference) candidates.push(file);
          } catch { /* corrupt candidates are not silently selected */ }
        }
      }
    }
  }
  for (const candidate of candidates) {
    const file = candidate.endsWith(".json") ? candidate : path.join(candidate, "agent.json");
    if (!contained(resolvedRoot, file)) throw new Error("Agent manifest path escapes the configured artifact root");
    if (!fs.existsSync(file)) continue;
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > 256 * 1024) throw new Error("Unsafe agent manifest");
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if ((parsed.version !== 2 && parsed.version !== 3) || typeof parsed.agent_id !== "string") throw new Error("Unsupported agent manifest");
    return parsed;
  }
  throw new Error(`Agent manifest not found: ${reference}`);
}

export function serializeExecutionContext(context: ExecutionContextEnvelope): string {
  const encoded = JSON.stringify(context);
  if (Buffer.byteLength(encoded) > 16 * 1024) throw new Error("Execution context exceeds 16 KiB");
  return encoded;
}
