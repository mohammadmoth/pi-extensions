import { describe, expect, test } from "bun:test";

describe("test runner environment", () => {
  test("strips inherited collaboration, workflow, and trace controls", () => {
    expect(
      Object.keys(process.env)
        .filter(
          (name) =>
            name === "PI_EXECUTION_CONTEXT" ||
            name.startsWith("PI_SUBAGENT_") ||
            name.startsWith("PI_WORKFLOW_"),
        )
        .sort(),
    ).toEqual([]);
  });
});
