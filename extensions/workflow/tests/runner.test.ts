import { afterAll, describe, expect, test } from "bun:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { RpcPhaseTransport } from "../rpc-client.ts";
import { WorkflowRunner, extractTerminalStructuredResult, snapshotRunState, type PersistedRunSnapshot, type WorkflowRunnerDependencies } from "../runner.ts";
import { PANEL_ENTRY_TYPE, RUN_STATE_ENTRY, SNAPSHOT_VERSION, validateWorkflow, type WorkflowRunState } from "../schema.ts";

const durableRoot = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-runner-tests-"));
afterAll(() => fs.rmSync(durableRoot, { recursive: true, force: true }));

type ClientOptions = {
	messages?: any[];
	events?: any[];
	onGetState?: () => void;
	getStateError?: Error;
	blocked?: boolean;
	stopDelay?: number;
	stopError?: Error;
	onStop?: () => void;
};

class FakeClient implements RpcPhaseTransport {
	onEvent?: (event: any) => void;
	private rejectWait?: (error: Error) => void;
	private resolveWait?: () => void;
	stopped = false;
	aborted = false;
	constructor(private readonly options: ClientOptions = {}) {}
	async request(command: Record<string, unknown>): Promise<any> {
		if (command.type === "prompt" || command.type === "steer") return { success: true };
		if (command.type === "get_messages") return { success: true, data: { messages: this.options.messages ?? textMessages("ok") } };
		if (command.type === "get_state") {
			this.options.onGetState?.();
			if (this.options.getStateError) throw this.options.getStateError;
			return { success: true, data: { sessionFile: "/tmp/child.jsonl", thinkingLevel: "off" } };
		}
		if (command.type === "get_commands") return { success: true, data: { commands: [] } };
		return { success: true };
	}
	waitForSettled(): Promise<void> {
		for (const event of this.options.events ?? []) this.onEvent?.(event);
		if (!this.options.blocked) {
			this.onEvent?.({ type: "agent_settled" });
			return Promise.resolve();
		}
		return new Promise((resolve, reject) => {
			this.resolveWait = resolve;
			this.rejectWait = reject;
		});
	}
	settle(): void {
		this.onEvent?.({ type: "agent_settled" });
		this.resolveWait?.();
	}
	getStderr(): string { return ""; }
	async abort(): Promise<void> {
		this.aborted = true;
		this.rejectWait?.(new Error("aborted"));
		await this.stop();
	}
	async stop(): Promise<void> {
		if (this.options.stopDelay) await new Promise((resolve) => setTimeout(resolve, this.options.stopDelay));
		this.stopped = true;
		this.options.onStop?.();
		this.resolveWait?.();
		if (this.options.stopError) throw this.options.stopError;
	}
}

function textMessages(text: string): any[] {
	return [{ role: "assistant", content: [{ type: "text", text }], stopReason: "stop" }];
}

function structuredMessages(count = 1): any[] {
	const messages: any[] = [];
	for (let index = 0; index < count; index++) {
		const id = `result-${index}`;
		messages.push({ role: "assistant", content: [{ type: "toolCall", id, name: "workflow_phase_result", arguments: { status: "PASS", report: "ok" } }], stopReason: "toolUse" });
		messages.push({ role: "toolResult", toolCallId: id, toolName: "workflow_phase_result", isError: false, content: [{ type: "text", text: "recorded" }], details: { status: "PASS", report: "ok" } });
	}
	return messages;
}

function workflow(output?: unknown) {
	return validateWorkflow({ phases: [{ id: "run", prompt: "Do {{input}}", ...(output === undefined ? {} : { output }) }] }, "/tmp/test.yaml", "global");
}

function harness(
	clientFactory: () => FakeClient,
	persisted = true,
	branch: any[] = [],
	dependencies: Pick<WorkflowRunnerDependencies, "writeSystemPrompt" | "onPersistenceBoundary"> = {},
) {
	const appended: Array<{ type: string; data: any }> = [];
	const sent: any[] = [];
	const pi: any = {
		appendEntry(type: string, data: any) { appended.push({ type, data }); },
		sendMessage(message: any) { sent.push(message); },
		getThinkingLevel() { return "off"; },
		getActiveTools() { return ["read", "workflow_run"]; },
	};
	const invocations: Array<{ args: string[]; env: NodeJS.ProcessEnv }> = [];
	const clients: FakeClient[] = [];
	const runner = new WorkflowRunner(pi, {}, {
		getInvocation: (args) => ({ command: "fake-pi", args }),
		createClient: (_command, args, _cwd, env) => {
			invocations.push({ args, env });
			const client = clientFactory();
			clients.push(client);
			return client;
		},
		stateRoot: durableRoot,
		...dependencies,
	});
	const ctx: any = {
		cwd: process.cwd(), mode: "tui", hasUI: true, model: undefined,
		isProjectTrusted: () => false,
		sessionManager: {
			getSessionFile: () => persisted ? "/tmp/parent.jsonl" : undefined,
			getBranch: () => branch,
			getEntries: () => [],
		},
		ui: { setStatus() {} },
	};
	return { runner, ctx, appended, sent, invocations, clients };
}

describe("workflow state machine", () => {
	test("persists requested, intended, and verified phase configuration", async () => {
		const h = harness(() => new FakeClient());
		const definition = validateWorkflow({ defaults: { thinking: "off", skills: [], tools: ["read"] }, phases: [{ id: "run", prompt: "x" }] }, "/tmp/config.yaml", "global");
		const state = await h.runner.run({ workflow: definition, input: "x", ctx: h.ctx, displayPanel: false });
		expect(state.status).toBe("succeeded");
		const checkpoint = h.runner.inspectRun(state.runId);
		const attempt = checkpoint.state.phases.find((phase) => phase.id === "run")?.attempts?.[0];
		expect(attempt?.requestedConfiguration).toEqual({ thinking: "off", skills: [], tools: ["read"] });
		expect(attempt?.intendedConfiguration).toMatchObject({ thinking: "off", skills: [], tools: ["read"] });
		expect(attempt?.effectiveConfiguration).toMatchObject({ thinking: "off", skills: [], tools: ["read"] });
		expect(attempt?.skillSelection).toMatchObject({ version: 1, mode: "explicit", selected: [], catalogFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/) });
		expect(attempt?.skillSelection?.verifiedAt).toBeNumber();
		const node = JSON.parse(fs.readFileSync(path.join(durableRoot, state.runId, "phases", "run", "attempt-1", "node.json"), "utf8"));
		expect(node.status).toBe("succeeded");
		expect(node.requestedConfiguration.thinking).toBe("off");
		expect(node.effectiveConfiguration.skills).toEqual([]);
		expect(node.skillSelection.verifiedAt).toBeNumber();
		expect(node.resultArtifact).toEqual(attempt?.resultArtifact);
		expect(node.outputArtifact).toEqual(attempt?.outputArtifact);
		expect(node.sessionFile).toBe("/tmp/child.jsonl");
		const rootNode = JSON.parse(fs.readFileSync(path.join(durableRoot, state.runId, "node.json"), "utf8"));
		expect(rootNode).toMatchObject({
			nodeId: `workflow:${state.runId}`,
			nodeType: "workflow",
			status: "succeeded",
			parentSessionFile: "/tmp/parent.jsonl",
		});
		expect(rootNode.endedAt).toBeNumber();
		expect(rootNode.children).toEqual([expect.objectContaining({
			nodeId: "phase:run:attempt:1",
			status: "succeeded",
			outputArtifact: attempt?.outputArtifact,
		})]);
	});

	test("a failed child tool is a sticky phase/workflow failure", async () => {
		const h = harness(() => new FakeClient({ messages: textMessages("plausible report"), events: [{ type: "tool_execution_end", toolName: "bash", toolCallId: "b1", isError: true }] }));
		const state = await h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, displayPanel: false });
		expect(state.status).toBe("failed");
		expect(state.error).toMatch(/Tool bash/);
		expect(state.phases.find((phase) => phase.id === "run")?.status).toBe("failed");
		const node = JSON.parse(fs.readFileSync(path.join(durableRoot, state.runId, "phases", "run", "attempt-1", "node.json"), "utf8"));
		expect(node.status).toBe("failed");
		expect(node.resultArtifact.sha256).toMatch(/^[a-f0-9]{64}$/);
		expect(JSON.parse(fs.readFileSync(path.join(durableRoot, state.runId, "node.json"), "utf8")).status).toBe("failed");
	});

	test("accepts only one correlated terminal structured result", async () => {
		const contract = { type: "structured", status: { enum: ["PASS", "FAIL"] }, data: { fields: { count: { type: "integer" } } } };
		const valid = harness(() => new FakeClient({ messages: structuredMessages(1) }));
		expect((await valid.runner.run({ workflow: workflow(contract), input: "x", ctx: valid.ctx, displayPanel: false })).status).toBe("succeeded");
		const serialized = JSON.parse(valid.invocations[0].env.PI_WORKFLOW_PHASE_OUTPUT_CONFIG ?? "{}");
		expect(serialized.status.enum).toEqual(["PASS", "FAIL"]);
		expect(serialized.data.fields.count.type).toBe("integer");
		expect(serialized.statuses).toBeUndefined();
		expect(serialized.dataFields).toBeUndefined();
		const duplicate = harness(() => new FakeClient({ messages: structuredMessages(2) }));
		const state = await duplicate.runner.run({ workflow: workflow("structured"), input: "x", ctx: duplicate.ctx, displayPanel: false });
		expect(state.status).toBe("failed");
		expect(state.error).toMatch(/exactly one/);
		const sibling = structuredMessages(1);
		sibling[0].content.push({ type: "toolCall", id: "other", name: "bash", arguments: {} });
		expect(() => extractTerminalStructuredResult(sibling)).toThrow(/only tool/);
		const followed = [...structuredMessages(1), ...textMessages("later")];
		expect(() => extractTerminalStructuredResult(followed)).toThrow(/terminal/);
	});

	test("pre-abort and inter-phase abort never spawn a later child", async () => {
		const pre = new AbortController();
		pre.abort();
		const before = harness(() => new FakeClient());
		expect((await before.runner.run({ workflow: workflow(), input: "x", ctx: before.ctx, signal: pre.signal, displayPanel: false })).status).toBe("aborted");
		expect(before.clients).toHaveLength(0);

		const between = new AbortController();
		let created = 0;
		const h = harness(() => new FakeClient({ onStop: created++ === 0 ? () => setImmediate(() => between.abort()) : undefined }));
		const twoPhase = validateWorkflow({ phases: [{ id: "one", prompt: "x" }, { id: "two", prompt: "y" }] }, "/tmp/two.yaml", "global");
		expect((await h.runner.run({ workflow: twoPhase, input: "x", ctx: h.ctx, signal: between.signal, displayPanel: false })).status).toBe("aborted");
		expect(h.clients).toHaveLength(1);
	});

	test("abort during get_state cannot be overwritten by success", async () => {
		const controller = new AbortController();
		const h = harness(() => new FakeClient({ messages: textMessages("ok"), onGetState: () => controller.abort() }));
		const state = await h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, signal: controller.signal, displayPanel: false });
		expect(state.status).toBe("aborted");
		expect(state.phases.find((phase) => phase.id === "run")?.status).toBe("aborted");
		const node = JSON.parse(fs.readFileSync(path.join(durableRoot, state.runId, "phases", "run", "attempt-1", "node.json"), "utf8"));
		expect(node.status).toBe("aborted");
		expect(JSON.parse(fs.readFileSync(path.join(durableRoot, state.runId, "node.json"), "utf8")).status).toBe("aborted");
	});

	test("get_state protocol and timeout failures fail the phase", async () => {
		for (const message of ["Malformed RPC JSON record", "Timeout waiting for RPC response to get_state"]) {
			const h = harness(() => new FakeClient({ getStateError: new Error(message) }));
			const state = await h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, displayPanel: false });
			expect(state.status).toBe("failed");
			expect(state.phases.find((phase) => phase.id === "run")?.status).toBe("failed");
			expect(state.error).toContain(message);
		}
	});

	test("runtime prompt rendering failures are attributed to the responsible phase", async () => {
		const definition = validateWorkflow({ phases: [
			{ id: "verify", prompt: "x", output: { type: "structured", status: { enum: ["PASS"] }, data: { fields: { count: { type: "integer" } } } } },
			{ id: "consume", prompt: "Count: {{phase.verify.data.count}}" },
		] }, "/tmp/render.yaml", "global");
		const h = harness(() => new FakeClient({ messages: structuredMessages(1) }));
		const state = await h.runner.run({ workflow: definition, input: "x", ctx: h.ctx, displayPanel: false });
		expect(state.status).toBe("failed");
		expect(state.phases.find((phase) => phase.id === "consume")?.status).toBe("failed");
		expect(state.report).toContain("## consume");
		expect(h.clients).toHaveLength(1);
	});

	test("rejects a concurrent run before creating another child or state", async () => {
		const controller = new AbortController();
		const h = harness(() => new FakeClient({ blocked: true }));
		const first = h.runner.run({ workflow: workflow(), input: "one", ctx: h.ctx, signal: controller.signal, displayPanel: false });
		expect(() => h.runner.run({ workflow: workflow(), input: "two", ctx: h.ctx, displayPanel: false })).toThrow(/already active/);
		expect(h.clients).toHaveLength(1);
		controller.abort();
		expect((await first).status).toBe("aborted");
	});

	test("async shutdown aborts and waits for child teardown and final persistence", async () => {
		const h = harness(() => new FakeClient({ blocked: true, stopDelay: 40 }));
		const run = h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, displayPanel: false });
		const started = Date.now();
		await h.runner.shutdown();
		expect(Date.now() - started).toBeGreaterThanOrEqual(35);
		expect((await run).status).toBe("aborted");
		const snapshots = h.appended.filter((entry) => entry.type === RUN_STATE_ENTRY);
		expect(snapshots.at(-1)?.data.state.status).toBe("aborted");
	});

	test("teardown failure cannot reverse an aborted workflow or phase", async () => {
		const controller = new AbortController();
		const h = harness(() => new FakeClient({ blocked: true, stopError: new Error("stop failed") }));
		const run = h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, signal: controller.signal, displayPanel: false });
		controller.abort();
		const state = await run;
		expect(state.status).toBe("aborted");
		expect(state.phases.find((phase) => phase.id === "run")?.status).toBe("aborted");
		expect(state.phases.find((phase) => phase.id === "run")?.logs.some((log) => log.text.includes("stop failed"))).toBe(true);
	});

	test("closes the steering gate synchronously at terminal result or agent settlement", async () => {
		const h = harness(() => new FakeClient({ blocked: true }));
		const run = h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, displayPanel: false });
		await new Promise((resolve) => setImmediate(resolve));
		const state = h.runner.getActiveState()!;
		const lateSteer = state.steer!;
		h.clients[0].settle();
		expect(state.steer).toBeUndefined();
		await expect(lateSteer("too late")).rejects.toThrow(/already settled/);
		expect((await run).status).toBe("succeeded");

		const structured = harness(() => new FakeClient({
			blocked: true,
			messages: structuredMessages(1),
			events: [{ type: "tool_execution_end", toolName: "workflow_phase_result", toolCallId: "result-0", isError: false }],
		}));
		const structuredRun = structured.runner.run({ workflow: workflow("structured"), input: "x", ctx: structured.ctx, displayPanel: false });
		await new Promise((resolve) => setImmediate(resolve));
		expect(structured.runner.getActiveState()?.steer).toBeUndefined();
		structured.clients[0].settle();
		expect((await structuredRun).status).toBe("succeeded");
	});

	test("phase setup failures mark the phase failed and remove temporary files", async () => {
		const createFailure = harness(() => { throw new Error("spawn setup failed"); });
		const createState = await createFailure.runner.run({ workflow: workflow(), input: "x", ctx: createFailure.ctx, displayPanel: false });
		expect(createState.status).toBe("failed");
		expect(createState.phases.find((phase) => phase.id === "run")?.status).toBe("failed");
		const appendIndex = createFailure.invocations[0].args.lastIndexOf("--append-system-prompt");
		const systemPath = createFailure.invocations[0].args[appendIndex + 1];
		expect(fs.existsSync(path.dirname(systemPath))).toBe(false);

		let failedSystemPath = "";
		const writeFailure = harness(() => new FakeClient(), true, [], {
			writeSystemPrompt(filePath) {
				failedSystemPath = filePath;
				throw new Error("prompt write failed");
			},
		});
		const writeState = await writeFailure.runner.run({ workflow: workflow(), input: "x", ctx: writeFailure.ctx, displayPanel: false });
		expect(writeState.status).toBe("failed");
		expect(writeState.phases.find((phase) => phase.id === "run")?.error).toContain("prompt write failed");
		expect(fs.existsSync(path.dirname(failedSystemPath))).toBe(false);
	});

	test("keeps phase system text literal and never promotes user input into the system prompt", async () => {
		let systemPrompt = "";
		const h = harness(() => new FakeClient(), true, [], {
			writeSystemPrompt(_filePath, content) { systemPrompt = content; },
		});
		const definition = validateWorkflow({ phases: [{ id: "run", system: "Trusted literal: {{input}}", prompt: "Task: {{input}}" }] }, "/tmp/system.yaml", "global");
		const state = await h.runner.run({ workflow: definition, input: "PROMOTED_USER_TEXT", ctx: h.ctx, displayPanel: false });
		expect(state.status).toBe("succeeded");
		expect(systemPrompt).toContain("Trusted literal: {{input}}");
		expect(systemPrompt).not.toContain("PROMOTED_USER_TEXT");
	});

	test("resume from a named phase preserves immutable attempts and supersedes prior history", async () => {
		const definition = validateWorkflow({ maxTransitions: 10, phases: [
			{ id: "one", prompt: "one" },
			{ id: "two", prompt: "two" },
		] }, "/tmp/resume-from.yaml", "global");
		let created = 0;
		const first = harness(() => created++ === 0 ? new FakeClient() : new FakeClient({
			messages: [{ role: "assistant", content: [{ type: "toolCall", id: "bad", name: "write", arguments: {} }], stopReason: "toolUse" }, { role: "toolResult", toolCallId: "bad", toolName: "write", isError: true, content: [{ type: "text", text: "failed" }] }],
		}));
		const failed = await first.runner.run({ workflow: definition, input: "x", ctx: first.ctx, displayPanel: false });
		expect(failed.status).toBe("failed");
		await new Promise((resolve) => setImmediate(resolve));
		const resumedHarness = harness(() => new FakeClient());
		expect(() => resumedHarness.runner.resume({ runId: failed.runId, workflow: definition, ctx: resumedHarness.ctx, displayPanel: false })).toThrow(/--retry/);
		const resumed = await resumedHarness.runner.resume({ runId: failed.runId, workflow: definition, ctx: resumedHarness.ctx, retry: true, ackSideEffects: true, fromPhase: "one", displayPanel: false });
		expect(resumed.status).toBe("succeeded");
		const phaseOne = resumed.phases.find((phase) => phase.id === "one")!;
		expect(phaseOne.attempts).toHaveLength(2);
		expect(phaseOne.attempts?.[0]?.supersededBy).toBe(2);
		expect(phaseOne.attempts?.[1]?.status).toBe("succeeded");
		expect(phaseOne.attempts?.[1]?.skillSelection?.reusedFromAttempt).toBe(1);
		expect(fs.existsSync(path.join(durableRoot, failed.runId, "phases", "one", "attempt-1", "output.json"))).toBe(true);
		expect(fs.existsSync(path.join(durableRoot, failed.runId, "phases", "one", "attempt-2", "output.json"))).toBe(true);
		const supersededNode = JSON.parse(fs.readFileSync(path.join(durableRoot, failed.runId, "phases", "one", "attempt-1", "node.json"), "utf8"));
		expect(supersededNode).toMatchObject({ status: "superseded", supersededBy: 2 });
		const retryNode = JSON.parse(fs.readFileSync(path.join(durableRoot, failed.runId, "phases", "one", "attempt-2", "node.json"), "utf8"));
		expect(retryNode.status).toBe("succeeded");
	});

	test("records retry reselection when the trusted catalog fingerprint changes", async () => {
		const definition = workflow();
		const first = harness(() => new FakeClient({ events: [{ type: "tool_execution_end", toolName: "bash", isError: true }] }));
		const failed = await first.runner.run({ workflow: definition, input: "x", ctx: first.ctx, trustedSkills: [{ name: "alpha", description: "unrelated alpha", filePath: "/missing/alpha" }], displayPanel: false });
		expect(failed.status).toBe("failed");
		const second = harness(() => new FakeClient());
		const resumed = await second.runner.resume({ runId: failed.runId, workflow: definition, ctx: second.ctx, retry: true, ackSideEffects: true, trustedSkills: [{ name: "beta", description: "unrelated beta", filePath: "/missing/beta" }], displayPanel: false });
		expect(resumed.status).toBe("succeeded");
		const attempts = resumed.phases.find((phase) => phase.id === "run")?.attempts;
		expect(attempts?.[1]?.skillSelection?.changedFromAttempt).toBe(1);
		expect(attempts?.[1]?.skillSelection?.catalogFingerprint).not.toBe(attempts?.[0]?.skillSelection?.catalogFingerprint);
	});

	test("resumes durable raw and validated boundaries without another prompt", async () => {
		for (const boundary of ["raw-complete", "validated"] as const) {
			const definition = validateWorkflow({ phases: [{ id: "run", prompt: "x", output: "structured" }] }, `/tmp/resume-${boundary}.yaml`, "global");
			let injected = false;
			const first = harness(() => new FakeClient({ messages: structuredMessages(1) }), true, [], {
				onPersistenceBoundary(current) { if (!injected && current === boundary) { injected = true; throw new Error(`crash after ${boundary}`); } },
			});
			const interrupted = await first.runner.run({ workflow: definition, input: "x", ctx: first.ctx, displayPanel: false });
			expect(interrupted.status).toBe("failed");
			const checkpoint = first.runner.inspectRun(interrupted.runId);
			const attempt = checkpoint.state.phases.find((phase) => phase.id === "run")?.attempts?.[0];
			expect(attempt?.cursor).toBe(boundary === "raw-complete" ? "raw-complete" : "validated");
			expect(attempt?.resultArtifact?.sha256).toMatch(/^[a-f0-9]{64}$/);
			if (boundary === "validated") expect(attempt?.outputArtifact?.sha256).toMatch(/^[a-f0-9]{64}$/);
			const resumedHarness = harness(() => { throw new Error("a durable completion must not create another child"); });
			const resumed = await resumedHarness.runner.resume({ runId: interrupted.runId, workflow: definition, ctx: resumedHarness.ctx, displayPanel: false });
			expect(resumed.status).toBe("succeeded");
			expect(resumedHarness.clients).toHaveLength(0);
			expect(resumed.phases.find((phase) => phase.id === "run")?.attempts).toHaveLength(1);
			const terminalNode = JSON.parse(fs.readFileSync(path.join(durableRoot, resumed.runId, "phases", "run", "attempt-1", "node.json"), "utf8"));
			expect(terminalNode.status).toBe("succeeded");
			expect(terminalNode.outputArtifact.sha256).toMatch(/^[a-f0-9]{64}$/);
		}
	});

	test("propagates ephemeral sessions and orders normal append before phase append", async () => {
		const h = harness(() => new FakeClient(), false);
		const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "workflow-append-"));
		fs.mkdirSync(path.join(cwd, ".pi"));
		fs.writeFileSync(path.join(cwd, ".pi", "APPEND_SYSTEM.md"), "normal append");
		h.ctx.cwd = cwd;
		h.ctx.isProjectTrusted = () => true;
		const state = await h.runner.run({ workflow: workflow(), input: "x", ctx: h.ctx, displayPanel: true, recordCommandContext: true });
		fs.rmSync(cwd, { recursive: true, force: true });
		expect(state.status).toBe("succeeded");
		const args = h.invocations[0].args;
		expect(args).toContain("--no-session");
		const appendIndexes = args.map((value, index) => value === "--append-system-prompt" ? index : -1).filter((index) => index >= 0);
		expect(appendIndexes).toHaveLength(2);
		expect(args[appendIndexes[0] + 1]).toEndWith("APPEND_SYSTEM.md");
		expect(args[appendIndexes[1] + 1]).toContain("pi-workflow-");
		expect(h.invocations[0].env.PI_WORKFLOW_PARENT_PID).toBe(String(process.pid));
		const executionContext = JSON.parse(String(h.invocations[0].env.PI_EXECUTION_CONTEXT));
		expect(executionContext.nodeId).toBe(`phase:run:attempt:1`);
		expect(fs.existsSync(executionContext.skillScope.path)).toBe(true);
		expect(state.phases.find((phase) => phase.id === "run")?.sessionFile).toBeUndefined();
		expect(h.appended.some((entry) => entry.type === PANEL_ENTRY_TYPE)).toBe(true);
		expect(h.sent).toEqual([expect.objectContaining({ customType: "workflow-context", display: false })]);
	});
});

describe("branch-aware recovery", () => {
	test("restores only active-branch versioned snapshots and marks live-looking runs interrupted", () => {
		const base: WorkflowRunState = {
			runId: "same", workflowId: "test", description: "", input: "x", status: "running", phases: [{ id: "run", status: "running", logs: [] }],
			activePhaseId: "run", selectedPhaseId: "run", startedAt: 1, composer: "stale", scrollOffset: 0, focused: true,
		};
		const snapshot: PersistedRunSnapshot = { version: SNAPSHOT_VERSION, state: snapshotRunState(base) };
		const branch = [{ type: "custom", customType: RUN_STATE_ENTRY, data: snapshot }];
		const h = harness(() => new FakeClient(), true, branch);
		h.runner.restore(h.ctx);
		const restored = h.runner.runStates.get("same")!;
		expect(restored.status).toBe("interrupted");
		expect(restored.phases.find((phase) => phase.id === "run")?.status).toBe("interrupted");
		expect(restored.phases.at(-1)?.id).toBe("report");
		expect(h.appended.at(-1)?.data.state.status).toBe("interrupted");
	});
});
