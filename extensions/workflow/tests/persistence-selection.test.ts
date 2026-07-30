import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { acquireRunLock, definitionHash, readCheckpoint, releaseRunLock, writeCheckpoint, writeRunArtifact, writeRunArtifactReference } from "../persistence.ts";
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
  test("locks have token-safe exclusive ownership", () => {
    const stateRoot = root(); const lock = acquireRunLock("run_1", stateRoot);
    expect(() => acquireRunLock("run_1", stateRoot)).toThrow(/owned/);
    releaseRunLock(lock);
    expect(() => releaseRunLock(lock)).toThrow();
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
