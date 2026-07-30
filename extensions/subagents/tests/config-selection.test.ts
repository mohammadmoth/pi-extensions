import { describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { assertEffectiveConfiguration, parseCanonicalModel, parseThinking } from "../model-config.ts";
import { selectSkills } from "../skill-selector.ts";
import { createSubagentExecutionContext, inspectAgentManifest, parseExecutionContext, serializeExecutionContext } from "../runtime/execution-context.ts";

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
  test("pins nested Skill scope hashes and supports bounded manifest inspection", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-trace-"));
    try {
      const skill = path.join(root, "skill.md");
      fs.writeFileSync(skill, "skill");
      const artifactRoot = path.join(root, "session");
      const sessionRoot = path.join(artifactRoot, "root-id");
      const parentDir = path.join(sessionRoot, "parent");
      const parent = createSubagentExecutionContext(undefined, { id: "parent", sessionDir: parentDir, skills: [{ name: "docs", description: "docs", filePath: skill }] });
      expect(parseExecutionContext(serializeExecutionContext(parent))?.nodeId).toBe("agent:parent");
      const childDir = path.join(sessionRoot, "child");
      const child = createSubagentExecutionContext(parent, { id: "child", sessionDir: childDir, skills: [] });
      fs.mkdirSync(childDir, { recursive: true });
      fs.writeFileSync(path.join(childDir, "agent.json"), JSON.stringify({ version: 3, agent_id: "child", agent_name: "/root/child" }));
      expect(parseExecutionContext(serializeExecutionContext(child))?.parentNodeId).toBe("agent:parent");
      expect(inspectAgentManifest(artifactRoot, "child").agent_id).toBe("child");
      fs.appendFileSync(child.skillScope.path, "tamper");
      expect(() => parseExecutionContext(serializeExecutionContext(child))).toThrow(/hash mismatch/);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
