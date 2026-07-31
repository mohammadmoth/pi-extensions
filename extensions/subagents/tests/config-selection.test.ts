import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { assertEffectiveConfiguration, parseCanonicalModel, parseThinking } from "../model-config.ts";
import { assertLoadedSkills, selectSkills } from "../skill-selector.ts";
import { createSubagentExecutionContext, inspectAgentManifest, parseExecutionContext, serializeExecutionContext } from "../runtime/execution-context.ts";
import { appendAgentEvent } from "../runtime/event-log.ts";

const catalog = [
  { name: "typescript", description: "TypeScript static type checking", filePath: "/tmp/typescript.md" },
  { name: "docs", description: "Write Markdown documentation", filePath: "/tmp/docs.md" },
  { name: "disabled", description: "TypeScript helper", filePath: "/tmp/disabled.md", disableModelInvocation: true },
];

describe("agent configuration and deterministic Skill selection", () => {
  test("accepts only canonical models and native thinking", () => {
    expect(parseCanonicalModel("openai/gpt-5")).toBe("openai/gpt-5");
    expect(() => parseCanonicalModel("gpt-5")).toThrow(/provider\/model/);
    expect(parseThinking("max")).toBe("max");
    expect(() => parseThinking("ultra")).toThrow(/thinking/);
  });
  test("selects a useful minimal subset and excludes disabled Skills", () => {
    const result = selectSkills(catalog, "Fix TypeScript type checking", undefined);
    expect(result.selected.map((skill) => skill.name)).toEqual(["typescript"]);
    expect(result.rejected.join("\n")).toMatch(/disabled/);
  });
  test("deduplicates exact overrides and preserves explicit empty", () => {
    expect(selectSkills(catalog, "anything", ["docs", "docs"]).selected.map((skill) => skill.name)).toEqual(["docs"]);
    expect(selectSkills(catalog, "typescript", []).selected).toEqual([]);
    expect(() => selectSkills(catalog, "x", ["missing"])).toThrow(/Unknown/);
  });
  test("rejects startup fallback and clamping", () => {
    expect(() => assertEffectiveConfiguration({ model: "a/b", thinking: "high" }, { model: { provider: "a", id: "c" }, thinkingLevel: "low" })).toThrow(/model mismatch/);
  });
  test("requires exact canonical loaded Skill path evidence", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-loaded-skill-"));
    try {
      const skillPath = path.join(root, "SKILL.md");
      const otherPath = path.join(root, "OTHER.md");
      const linkedPath = path.join(root, "LINK.md");
      fs.writeFileSync(skillPath, "skill");
      fs.writeFileSync(otherPath, "other");
      fs.symlinkSync(skillPath, linkedPath);
      const selection = selectSkills([{ name: "typescript", description: "TypeScript", filePath: skillPath }], "x", ["typescript"]);
      const command = (filePath: string) => ({ name: "typescript", source: "skill", sourceInfo: { path: filePath } });
      expect(() => assertLoadedSkills(selection, [{ name: "typescript", source: "skill" }])).toThrow(/path metadata/);
      expect(() => assertLoadedSkills(selection, [command("relative.md")])).toThrow(/not absolute/);
      expect(() => assertLoadedSkills(selection, [command(linkedPath)])).toThrow(/non-symlink/);
      expect(() => assertLoadedSkills(selection, [command(otherPath)])).toThrow(/path mismatch/);
      expect(() => assertLoadedSkills(selection, [command(skillPath), command(skillPath)])).toThrow(/Duplicate/);
      expect(() => assertLoadedSkills(selection, [command(skillPath), { name: "extra", source: "skill", sourceInfo: { path: otherPath } }])).toThrow(/outside/);
      expect(() => assertLoadedSkills(selection, [command(skillPath)])).not.toThrow();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  test("rejects an intermediate Skill-scope symlink outside the trace root", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-scope-symlink-"));
    try {
      const traceRoot = path.join(root, "trace");
      const outside = path.join(root, "outside");
      fs.mkdirSync(traceRoot);
      fs.mkdirSync(path.join(outside, "phase"), { recursive: true });
      fs.symlinkSync(outside, path.join(traceRoot, "phases"));
      const scopePath = path.join(outside, "phase", "skill-scope.json");
      const scope = `${JSON.stringify({ version: 1, skills: [] })}\n`;
      fs.writeFileSync(scopePath, scope);
      const envelope = { version: 1, traceId: "trace", nodeId: "phase:one", nodeType: "workflow-phase", traceRoot, skillScope: { path: path.join(traceRoot, "phases", "phase", "skill-scope.json"), sha256: createHash("sha256").update(scope).digest("hex") } };
      expect(() => parseExecutionContext(JSON.stringify(envelope))).toThrow();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  test("refuses to append events through a symlink", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-event-symlink-"));
    try {
      const sessionDir = path.join(root, "session");
      fs.mkdirSync(sessionDir);
      const victim = path.join(root, "victim");
      fs.writeFileSync(victim, "safe");
      fs.symlinkSync(victim, path.join(sessionDir, "events.jsonl"));
      expect(() => appendAgentEvent({ id: "agent", sessionDir, status: "running" } as any, "started")).toThrow();
      expect(fs.readFileSync(victim, "utf8")).toBe("safe");
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  test("pins nested Skill scope hashes and supports bounded manifest inspection", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-trace-"));
    try {
      const skill = path.join(root, "skill.md");
      fs.writeFileSync(skill, "skill");
      const artifactRoot = path.join(root, "session");
      const sessionRoot = path.join(artifactRoot, "root-id");
      const parentDir = path.join(sessionRoot, "parent");
      const parent = createSubagentExecutionContext(undefined, { id: "parent", sessionDir: parentDir, skills: [{ name: "docs", description: "docs", filePath: skill }] });
      const parsedParent = parseExecutionContext(serializeExecutionContext(parent));
      expect(parsedParent?.nodeId).toBe("agent:parent");
      expect(parsedParent?.permittedSkills?.map((item) => item.name)).toEqual(["docs"]);
      const childDir = path.join(sessionRoot, "child");
      const child = createSubagentExecutionContext(parsedParent, { id: "child", sessionDir: childDir, skills: [] });
      fs.mkdirSync(childDir, { recursive: true });
      fs.writeFileSync(path.join(childDir, "agent.json"), JSON.stringify({ version: 3, agent_id: "child", agent_name: "/root/child" }));
      expect(parseExecutionContext(serializeExecutionContext(child))?.parentNodeId).toBe("agent:parent");
      expect(inspectAgentManifest(artifactRoot, "child").agent_id).toBe("child");
      const outside = path.join(root, "outside-agent");
      fs.mkdirSync(outside);
      fs.writeFileSync(path.join(outside, "agent.json"), JSON.stringify({ version: 3, agent_id: "outside", agent_name: "/root/outside" }));
      fs.symlinkSync(outside, path.join(sessionRoot, "linked"));
      expect(() => inspectAgentManifest(artifactRoot, "linked")).toThrow(/not found|unsafe/i);
      fs.appendFileSync(child.skillScope.path, "tamper");
      expect(() => parseExecutionContext(serializeExecutionContext(child))).toThrow(/hash mismatch/);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
