import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { acquireRunLock, definitionHash, inspectTraceNodes, pruneTerminalRuns, readCheckpoint, releaseRunLock, validateCheckpointForWorkflow, writeCheckpoint, writeRunArtifact, writeRunArtifactReference } from "../persistence.ts";
import { buildWorkflowChildEnvironment } from "../settings.ts";
import { assertLoadedSkills, selectSkills } from "../skill-selector.ts";
import { validateWorkflow } from "../schema.ts";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
function root() { const value = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-state-")); roots.push(value); return value; }

describe("workflow durable state and selection", () => {
  test("hashes semantic definitions and round trips private checkpoints", () => {
    const stateRoot = root();
    const workflow = validateWorkflow({ defaults: { thinking: "high", skills: [] }, phases: [{ id: "run", prompt: "x" }] }, "/tmp/a.yaml", "global");
    const state: any = { runId: "run_1", workflowId: "a", description: "", input: "x", status: "failed", phases: [], startedAt: 1, composer: "", scrollOffset: 0, focused: false };
    writeCheckpoint({ version: 1, runId: "run_1", workflowId: "a", definitionPath: workflow.path, definitionHash: definitionHash(workflow), input: "x", status: "failed", state, transitionCount: 1, updatedAt: 2 }, stateRoot);
    expect(readCheckpoint("run_1", stateRoot).definitionHash).toBe(definitionHash(workflow));
    expect(fs.statSync(path.join(stateRoot, "run_1")).mode & 0o777).toBe(0o700);
  });
  test("rejects intermediate symlinks without writing outside the run", () => {
    const stateRoot = root();
    const run = path.join(stateRoot, "run_1");
    const outside = path.join(stateRoot, "outside");
    fs.mkdirSync(run); fs.mkdirSync(outside); fs.symlinkSync(outside, path.join(run, "phases"));
    expect(() => writeRunArtifact("run_1", "phases/one/attempt-1/output.json", { escaped: true }, stateRoot)).toThrow();
    expect(fs.existsSync(path.join(outside, "one", "attempt-1", "output.json"))).toBe(false);
    fs.unlinkSync(path.join(run, "phases"));
    fs.rmdirSync(run);
    fs.symlinkSync(outside, run);
    expect(() => acquireRunLock("run_1", stateRoot)).toThrow();
  });
  test("anchors an artifact parent across a replacement race", () => {
    const stateRoot = root();
    writeRunArtifact("run_1", "phases/one/attempt-1/setup.json", { ready: true }, stateRoot);
    const phases = path.join(stateRoot, "run_1", "phases");
    const parked = path.join(stateRoot, "run_1", "phases-parked");
    const outside = path.join(stateRoot, "outside");
    fs.mkdirSync(outside);
    const value: Record<string, unknown> = {};
    Object.defineProperty(value, "marker", { enumerable: true, get() {
      fs.renameSync(phases, parked);
      fs.symlinkSync(outside, phases);
      return "anchored";
    } });
    writeRunArtifact("run_1", "phases/one/attempt-1/output.json", value, stateRoot);
    expect(fs.existsSync(path.join(outside, "one", "attempt-1", "output.json"))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(parked, "one", "attempt-1", "output.json"), "utf8")).marker).toBe("anchored");
    fs.unlinkSync(phases);
  });
  test("verifies checkpoint artifact paths and hashes", () => {
    const stateRoot = root();
    const reference = writeRunArtifactReference("run_1", "phases/one/attempt-1/output.json", { version: 1, phaseId: "one", attempt: 1, output: "ok" }, stateRoot);
    const state: any = { runId: "run_1", workflowId: "a", description: "", input: "x", status: "failed", phases: [{ id: "one", status: "failed", logs: [], attempts: [{ attempt: 1, status: "failed", startedAt: 1, cursor: "validated", outputArtifact: reference }] }], startedAt: 1, composer: "", scrollOffset: 0, focused: false };
    writeCheckpoint({ version: 1, runId: "run_1", workflowId: "a", definitionPath: "/tmp/a.yaml", definitionHash: "a".repeat(64), input: "x", status: "failed", state, transitionCount: 1, currentPhaseId: "one", updatedAt: 2 }, stateRoot);
    fs.writeFileSync(path.join(stateRoot, "run_1", reference.relativePath), "{}\n");
    expect(() => readCheckpoint("run_1", stateRoot)).toThrow(/integrity mismatch/);
  });
  test("rejects illegal checkpoint enums and cross-attempt artifacts without mutation", () => {
    const stateRoot = root();
    const workflow = validateWorkflow({ phases: [{ id: "one", prompt: "x" }] }, "/tmp/a.yaml", "global");
    const reference = writeRunArtifactReference("run_1", "phases/one/attempt-1/output.json", { version: 1, phaseId: "wrong", attempt: 99, output: "ok" }, stateRoot);
    const state: any = { runId: "run_1", workflowId: "a", description: "", input: "x", status: "bogus", phases: [{ id: "one", status: "bogus", logs: [], attempts: [{ attempt: 1, status: "bogus", startedAt: 1, cursor: "bogus", outputArtifact: reference }] }], startedAt: 1, composer: "", scrollOffset: 0, focused: false };
    const checkpoint: any = { version: 1, runId: "run_1", workflowId: "a", definitionPath: workflow.path, definitionHash: definitionHash(workflow), input: "x", status: "bogus", state, transitionCount: 1, currentPhaseId: "one", updatedAt: 2 };
    writeCheckpoint(checkpoint, stateRoot);
    const checkpointPath = path.join(stateRoot, "run_1", "checkpoint.json");
    const before = fs.readFileSync(checkpointPath);
    expect(() => readCheckpoint("run_1", stateRoot)).toThrow(/malformed/i);
    expect(() => validateCheckpointForWorkflow(checkpoint, workflow)).toThrow(/malformed|invalid/i);
    expect(fs.readFileSync(checkpointPath)).toEqual(before);
    checkpoint.status = state.status = "failed";
    state.phases[0].status = "failed";
    state.phases[0].attempts[0].status = "failed";
    state.phases[0].attempts[0].cursor = "started";
    writeCheckpoint(checkpoint, stateRoot);
    const mismatchedBefore = fs.readFileSync(checkpointPath);
    expect(() => readCheckpoint("run_1", stateRoot)).toThrow(/artifact identity/i);
    expect(fs.readFileSync(checkpointPath)).toEqual(mismatchedBefore);
  });
  test("locks have token-safe exclusive ownership", () => {
    const stateRoot = root(); const lock = acquireRunLock("run_1", stateRoot);
    expect(() => acquireRunLock("run_1", stateRoot)).toThrow(/owned/);
    releaseRunLock(lock);
    expect(() => releaseRunLock(lock)).toThrow();
  });
  test("serializes stale acquisition-guard recovery and preserves evidence", () => {
    const stateRoot = root();
    const guard = path.join(stateRoot, "run_1", "lock.acquire");
    fs.mkdirSync(guard, { recursive: true });
    const old = new Date(Date.now() - 10_000); fs.utimesSync(guard, old, old);
    const recovered = acquireRunLock("run_1", stateRoot, 5000);
    // A second contender observes the durable owner, never a gap between guard removal/recreation.
    expect(() => acquireRunLock("run_1", stateRoot, 5000)).toThrow(/owned/);
    releaseRunLock(recovered);
    expect(fs.readdirSync(guard)).toEqual([]);

    fs.writeFileSync(path.join(guard, "owner.json"), JSON.stringify({ token: "00000000-0000-4000-8000-0000dead0000", pid: 99999999, hostname: os.hostname(), createdAt: Date.now() - 10_000 }));
    const staleRecovered = acquireRunLock("run_1", stateRoot, 5000);
    expect(fs.readdirSync(guard).some((name) => /^owner\.stale-[a-f0-9-]+\.json$/i.test(name))).toBe(true);
    releaseRunLock(staleRecovered);

    fs.writeFileSync(path.join(guard, "owner.json"), JSON.stringify({ token: "00000000-0000-4000-8000-000000000000", pid: process.pid, hostname: os.hostname(), createdAt: Date.now() - 10_000 }));
    expect(() => acquireRunLock("run_1", stateRoot, 5000)).toThrow(/acquisition is already in progress/);
    fs.unlinkSync(path.join(guard, "owner.json"));

    fs.writeFileSync(path.join(guard, "owner.json"), JSON.stringify({ token: "00000000-0000-4000-8000-000000000000", pid: 99999999, hostname: "other-host", createdAt: Date.now() - 10_000 }));
    expect(() => acquireRunLock("run_1", stateRoot, 5000)).toThrow(/acquisition is already in progress/);
    fs.unlinkSync(path.join(guard, "owner.json"));

    fs.writeFileSync(path.join(guard, "owner.json"), "{ bad");
    expect(() => acquireRunLock("run_1", stateRoot, 5000)).toThrow(/malformed|unreadable/i);
  });
  test("release retries a matching acquisition lease retained after durable ownership", () => {
    const stateRoot = root();
    const lock = acquireRunLock("run_1", stateRoot);
    const guard = path.join(stateRoot, "run_1", "lock.acquire");
    // This is the recoverable on-disk state if post-durable guard cleanup faults.
    fs.writeFileSync(path.join(guard, "owner.json"), JSON.stringify({ token: lock.token, pid: process.pid, hostname: os.hostname(), createdAt: Date.now() }));
    releaseRunLock(lock);
    expect(fs.existsSync(path.join(stateRoot, "run_1", "lock"))).toBe(false);
    expect(fs.existsSync(path.join(guard, "owner.json"))).toBe(false);
  });
  test("hashes nested path/source semantics but ignores top-level provenance", () => {
    const first = validateWorkflow({ phases: [{ id: "run", prompt: "x", output: { type: "structured" }, next: [{ if: { field: "meta", equals: { path: "a", source: "one" } }, end: true }] }] }, "/tmp/a.yaml", "global");
    const changed = validateWorkflow({ phases: [{ id: "run", prompt: "x", output: { type: "structured" }, next: [{ if: { field: "meta", equals: { path: "b", source: "two" } }, end: true }] }] }, "/tmp/a.yaml", "global");
    const relocated = { ...first, path: "/tmp/other.yaml", source: "project" as const };
    expect(definitionHash(first)).not.toBe(definitionHash(changed));
    expect(definitionHash(first)).toBe(definitionHash(relocated));
  });
  test("rejects semantic checkpoint corruption before resume mutation", () => {
    const workflow = validateWorkflow({ phases: [{ id: "run", prompt: "x" }] }, "/tmp/a.yaml", "global");
    const state: any = { runId: "run_1", workflowId: "a", description: "", input: "x", status: "failed", phases: [{ id: "missing", status: "failed", logs: [] }], startedAt: 1, composer: "", scrollOffset: 0, focused: false };
    const checkpoint: any = { version: 1, runId: "run_1", workflowId: "a", definitionPath: workflow.path, definitionHash: definitionHash(workflow), input: "x", status: "failed", state, transitionCount: 0, currentPhaseId: "missing", updatedAt: 2 };
    expect(() => validateCheckpointForWorkflow(checkpoint, workflow)).toThrow(/phase|current/i);
    checkpoint.state.phases = [{ id: "run", status: "failed", logs: [], currentAttempt: 2, attempts: [{ attempt: 2, status: "succeeded", startedAt: 1, cursor: "started" }, { attempt: 1, status: "failed", startedAt: 2 }] }];
    checkpoint.currentPhaseId = "run";
    expect(() => validateCheckpointForWorkflow(checkpoint, workflow)).toThrow(/monotonic|validated/i);
  });
  test("retains only newest valid unlocked terminal runs", () => {
    const stateRoot = root();
    const checkpoint = (runId: string, status: any, updatedAt: number) => {
      const state: any = { runId, workflowId: "a", description: "", input: "x", status, phases: [], startedAt: 1, composer: "", scrollOffset: 0, focused: false };
      writeCheckpoint({ version: 1, runId, workflowId: "a", definitionPath: "/tmp/a.yaml", definitionHash: "a".repeat(64), input: "x", status, state, transitionCount: 0, updatedAt }, stateRoot);
    };
    checkpoint("old", "succeeded", 1); checkpoint("new", "failed", 2); checkpoint("active", "running", 3);
    fs.mkdirSync(path.join(stateRoot, "corrupt")); fs.writeFileSync(path.join(stateRoot, "corrupt", "checkpoint.json"), "{");
    expect(pruneTerminalRuns(1, stateRoot)).toEqual(["old"]);
    expect(fs.existsSync(path.join(stateRoot, "new"))).toBe(true);
    expect(fs.existsSync(path.join(stateRoot, "active"))).toBe(true);
    expect(fs.existsSync(path.join(stateRoot, "corrupt"))).toBe(true);
  });
  test("discovers bounded nested trace lineage without following agent symlinks", () => {
    const stateRoot = root();
    writeRunArtifact("run_1", "agents/parent/node.json", { version: 1, nodeId: "agent:parent", parentNodeId: "phase:run:attempt:1", nodeType: "subagent", status: "completed", artifactDirectory: "/tmp/parent" }, stateRoot);
    writeRunArtifact("run_1", "agents/child/node.json", { version: 1, nodeId: "agent:child", parentNodeId: "agent:parent", nodeType: "subagent", status: "completed", sessionFile: "/tmp/child.jsonl" }, stateRoot);
    expect(inspectTraceNodes("run_1", stateRoot).map((node) => [node.nodeId, node.parentNodeId])).toEqual([["agent:child", "agent:parent"], ["agent:parent", "phase:run:attempt:1"]]);
    const outside = path.join(stateRoot, "outside-agent"); fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, "node.json"), "{}");
    fs.symlinkSync(outside, path.join(stateRoot, "run_1", "agents", "linked"));
    expect(() => inspectTraceNodes("run_1", stateRoot)).toThrow(/unsafe/i);
  });
  test("allows only explicitly named provider environment variables", () => {
    const env = buildWorkflowChildEnvironment({ HOME: "/tmp/home", FAKE_PROVIDER_TOKEN: "ok", SECRET: "no", NODE_OPTIONS: "--inspect" }, { PI_WORKFLOW_CHILD: "1" }, ["FAKE_PROVIDER_TOKEN", "NODE_OPTIONS"]);
    expect(env.FAKE_PROVIDER_TOKEN).toBe("ok");
    expect(env.SECRET).toBeUndefined();
    expect(env.NODE_OPTIONS).toBeUndefined();
    expect(env.PI_WORKFLOW_CHILD).toBe("1");
  });
  test("fails closed on malformed locks and recovers a validated dead stale owner", () => {
    const stateRoot = root();
    const lockDir = path.join(stateRoot, "run_1", "lock");
    fs.mkdirSync(lockDir, { recursive: true });
    fs.writeFileSync(path.join(lockDir, "owner.json"), JSON.stringify({ token: "bad", pid: "not-a-pid", hostname: os.hostname(), createdAt: 1 }));
    expect(() => acquireRunLock("run_1", stateRoot, 5000)).toThrow(/unreadable/);
    fs.writeFileSync(path.join(lockDir, "owner.json"), JSON.stringify({ token: "00000000-0000-4000-8000-000000000000", pid: 99999999, hostname: os.hostname(), createdAt: Date.now() - 10_000 }));
    const recovered = acquireRunLock("run_1", stateRoot, 5000);
    expect(fs.readdirSync(path.join(stateRoot, "run_1")).some((name) => name.startsWith("lock.stale-"))).toBe(true);
    releaseRunLock(recovered);
  });
  test("automatic selections differ by phase context", () => {
    const catalog = [{ name: "test", description: "unit testing", filePath: "/tmp/test" }, { name: "docs", description: "Markdown documentation", filePath: "/tmp/docs" }];
    expect(selectSkills(catalog, "run unit testing", undefined).selected[0]?.name).toBe("test");
    expect(selectSkills(catalog, "write Markdown documentation", undefined).selected[0]?.name).toBe("docs");
  });
  test("requires exact canonical loaded Skill path evidence", () => {
    const stateRoot = root();
    const skillPath = path.join(stateRoot, "SKILL.md");
    const otherPath = path.join(stateRoot, "OTHER.md");
    const linkedPath = path.join(stateRoot, "LINK.md");
    fs.writeFileSync(skillPath, "skill");
    fs.writeFileSync(otherPath, "other");
    fs.symlinkSync(skillPath, linkedPath);
    const selection = selectSkills([{ name: "docs", description: "docs", filePath: skillPath }], "x", ["docs"]);
    const command = (filePath: string) => ({ name: "docs", source: "skill", sourceInfo: { path: filePath } });
    expect(() => assertLoadedSkills(selection, [{ name: "docs", source: "skill" }])).toThrow(/path metadata/);
    expect(() => assertLoadedSkills(selection, [command("relative.md")])).toThrow(/not absolute/);
    expect(() => assertLoadedSkills(selection, [command(linkedPath)])).toThrow(/non-symlink/);
    expect(() => assertLoadedSkills(selection, [command(otherPath)])).toThrow(/path mismatch/);
    expect(() => assertLoadedSkills(selection, [command(skillPath), command(skillPath)])).toThrow(/Duplicate/);
    expect(() => assertLoadedSkills(selection, [command(skillPath), { name: "extra", source: "skill", sourceInfo: { path: otherPath } }])).toThrow(/outside/);
    expect(() => assertLoadedSkills(selection, [command(skillPath)])).not.toThrow();
  });
});
