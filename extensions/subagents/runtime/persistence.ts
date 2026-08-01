import * as path from "node:path";
import { extractiveOutputSummary } from "../summaries/completion.ts";
import type {
  CompletionActivity,
  SubagentRecord,
  SubagentSettings,
} from "../types.ts";
import { appendAgentEvent } from "./event-log.ts";
import { updateSubagentTraceNode } from "./execution-context.ts";
import {
  bytes,
  ensureDir,
  makeId,
  safeWriteJson,
  safeWriteText,
  truncateUtf8,
} from "../utils.ts";

export interface TurnArtifactResult {
  activity: CompletionActivity;
  fullOutput: string;
  boundedOutput: string;
  outputPath?: string;
  metadataPath?: string;
  truncated: boolean;
}

export function writeAgentMetadata(record: SubagentRecord): void {
  if (!record.sessionDir) return;
  try { appendAgentEvent(record, "agent-state", { processState: record.processState, turnState: record.turnState, turnOutcome: record.turnOutcome }); } catch { /* diagnostics never own lifecycle */ }
  if (record.executionContext) try { updateSubagentTraceNode(record.executionContext, { agentId: record.id, agentName: record.agentName, status: record.status, processState: record.processState, turnState: record.turnState, sessionFile: record.sessionFile, artifactDirectory: record.sessionDir, eventLogPath: record.eventLogPath }); } catch { /* trace projection never owns lifecycle */ }
  safeWriteJson(path.join(record.sessionDir, "agent.json"), {
    version: 3,
    agent_id: record.id,
    agent_name: record.agentName,
    task_name: record.taskName,
    mode: record.mode,
    depth: record.depth,
    max_depth: record.maxDepth,
    context: record.contextMode,
    process_state: record.processState,
    turn_state: record.turnState,
    turn_outcome: record.turnOutcome,
    reusable: record.reusable,
    turn_id: record.currentTurnId ?? null,
    turn_count: record.turnCount,
    pending_messages: record.mailbox.length,
    created_at: record.createdAt,
    updated_at: record.updatedAt,
    session_file: record.sessionFile,
    omitted_tools: record.omittedTools,
    requested_model: record.requestedModel,
    requested_thinking: record.requestedThinking,
    effective_model: record.model,
    effective_thinking: record.thinkingLevel,
    requested_skills: record.requestedSkills,
    skill_selection: record.skillSelection ? {
      version: record.skillSelection.version,
      mode: record.skillSelection.mode,
      selected: record.skillSelection.selected.map((skill) => skill.name),
      reasons: record.skillSelection.reasons,
      rejected: record.skillSelection.rejected,
      catalog_fingerprint: record.skillSelection.catalogFingerprint,
    } : undefined,
    effective_skills: record.effectiveSkills?.map((skill) => skill.name),
    trace_id: record.traceId,
    node_id: record.nodeId,
    parent_node_id: record.parentNodeId,
    event_log_path: record.eventLogPath,
    trace_root: record.executionContext?.traceRoot,
    workflow_run_id: record.executionContext?.workflowRunId,
    workflow_phase_id: record.executionContext?.workflowPhaseId,
    workflow_attempt: record.executionContext?.attempt,
    skill_scope_path: record.executionContext?.skillScope.path,
  });
}

export function writeTurnArtifacts(
  record: SubagentRecord,
  settings: SubagentSettings,
  outcome: "completed" | "errored",
): TurnArtifactResult {
  const turnId = record.currentTurnId ?? `turn_${record.turnCount || 1}`;
  const turnOutput = record.currentTurnOutput?.trim();
  const turnError = record.turnError?.trim() || record.error?.trim();
  const fullOutput =
    outcome === "errored"
      ? [
          `Error: ${turnError || "Child turn failed without an error message."}`,
          turnOutput ? `\nPartial turn output:\n${turnOutput}` : undefined,
        ]
          .filter(Boolean)
          .join("\n")
      : turnOutput ?? "";
  const eventId = makeId().replace(/^sa_/, "evt_");
  const timestamp = Date.now();
  let outputPath: string | undefined;
  let metadataPath: string | undefined;
  if (record.sessionDir) {
    const turnsDir = path.join(record.sessionDir, "turns");
    ensureDir(turnsDir);
    const ordinal = String(Math.max(1, record.turnCount)).padStart(4, "0");
    outputPath = path.join(turnsDir, `${ordinal}-final.md`);
    metadataPath = path.join(turnsDir, `${ordinal}.json`);
    safeWriteText(outputPath, fullOutput);
    safeWriteText(path.join(record.sessionDir, "final-output.md"), fullOutput);
    safeWriteJson(metadataPath, {
      version: 3,
      event_id: eventId,
      agent_id: record.id,
      agent_name: record.agentName,
      turn_id: turnId,
      turn_number: record.turnCount,
      outcome,
      error: record.turnError ?? record.error,
      output_path: outputPath,
      timestamp,
      usage: record.usage,
    });
  }

  const outputBudget = Math.max(500, Math.floor(settings.returnMaxBytes * 0.72));
  const truncated = bytes(fullOutput) > outputBudget;
  let boundedOutput = truncated
    ? extractiveOutputSummary(fullOutput, outputBudget)
    : fullOutput;
  boundedOutput = truncateUtf8(boundedOutput, outputBudget);
  if (truncated && outputPath)
    boundedOutput += `\n\n[Full output: ${outputPath}]`;
  boundedOutput = truncateUtf8(boundedOutput, Math.max(500, settings.returnMaxBytes - 1_000));

  const activity: CompletionActivity = {
    event_id: eventId,
    agent_id: record.id,
    agent_name: record.agentName,
    turn_id: turnId,
    outcome,
    output: boundedOutput,
    output_path: outputPath,
    timestamp,
  };
  writeAgentMetadata(record);
  return {
    activity,
    fullOutput,
    boundedOutput,
    outputPath,
    metadataPath,
    truncated,
  };
}
