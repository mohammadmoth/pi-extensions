import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { runDirectory, writeRunArtifact } from "./persistence.ts";
import type { SkillMetadata } from "./skill-selector.ts";

export interface WorkflowExecutionContext {
  version: 1;
  traceId: string;
  nodeId: string;
  parentNodeId?: string;
  nodeType: "workflow-phase";
  traceRoot: string;
  workflowRunId: string;
  workflowPhaseId: string;
  attempt: number;
  skillScope: { path: string; sha256: string };
}

function hashFile(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

export function createWorkflowExecutionContext(
  runId: string,
  phaseId: string,
  attempt: number,
  skills: readonly SkillMetadata[],
  root?: string,
): WorkflowExecutionContext {
  const relative = `phases/${phaseId}/attempt-${attempt}/skill-scope.json`;
  const scopePath = writeRunArtifact(runId, relative, {
    version: 1,
    skills: skills.map((skill) => ({ name: skill.name, description: skill.description, filePath: path.resolve(skill.filePath), sourceInfo: skill.sourceInfo })),
  }, root);
  const traceRoot = runDirectory(runId, root);
  const context: WorkflowExecutionContext = {
    version: 1,
    traceId: runId,
    nodeId: `phase:${phaseId}:attempt:${attempt}`,
    parentNodeId: `workflow:${runId}`,
    nodeType: "workflow-phase",
    traceRoot,
    workflowRunId: runId,
    workflowPhaseId: phaseId,
    attempt,
    skillScope: { path: scopePath, sha256: hashFile(scopePath) },
  };
  writeRunArtifact(runId, `phases/${phaseId}/attempt-${attempt}/node.json`, context, root);
  return context;
}

export function serializeWorkflowExecutionContext(context: WorkflowExecutionContext): string {
  const encoded = JSON.stringify(context);
  if (Buffer.byteLength(encoded) > 16 * 1024) throw new Error("Workflow execution context exceeds 16 KiB");
  return encoded;
}
