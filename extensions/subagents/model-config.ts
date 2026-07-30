import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type NativeThinkingLevel = (typeof THINKING_LEVELS)[number];

export interface RequestedAgentConfiguration {
  model?: string;
  thinking?: NativeThinkingLevel;
  skills?: string[];
}

export interface ResolvedAgentConfiguration {
  requestedModel?: string;
  requestedThinking?: NativeThinkingLevel;
  model?: string;
  thinking?: NativeThinkingLevel;
}

export function parseCanonicalModel(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(value))
    throw new Error("model must be an exact canonical provider/model identifier");
  return value;
}

export function parseThinking(value: unknown): NativeThinkingLevel | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !THINKING_LEVELS.includes(value as NativeThinkingLevel))
    throw new Error(`thinking must be one of: ${THINKING_LEVELS.join(", ")}`);
  return value as NativeThinkingLevel;
}

/** Resolve before broker/process reservation. Availability is checked against Pi's admitted registry. */
export function resolveAgentConfiguration(
  input: RequestedAgentConfiguration,
  ctx: ExtensionContext,
  inheritedThinking: string | undefined,
): ResolvedAgentConfiguration {
  const requestedModel = parseCanonicalModel(input.model);
  const requestedThinking = parseThinking(input.thinking);
  if (requestedModel) {
    const slash = requestedModel.indexOf("/");
    const provider = requestedModel.slice(0, slash);
    const id = requestedModel.slice(slash + 1);
    const model = ctx.modelRegistry.find(provider, id);
    if (!model || !ctx.modelRegistry.getAvailable().some((candidate) => candidate.provider === provider && candidate.id === id))
      throw new Error(`Requested model is unknown or unavailable: ${requestedModel}`);
  }
  const inheritedModel = ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined;
  return {
    requestedModel,
    requestedThinking,
    model: requestedModel ?? inheritedModel,
    thinking: requestedThinking ?? parseThinking(inheritedThinking),
  };
}

export function assertEffectiveConfiguration(
  intended: Pick<ResolvedAgentConfiguration, "model" | "thinking">,
  state: any,
): void {
  const actualModel = state?.model ? `${state.model.provider}/${state.model.id}` : undefined;
  const actualThinking = state?.thinkingLevel as string | undefined;
  if (intended.model && actualModel !== intended.model)
    throw new Error(`Child model mismatch: requested ${intended.model}, effective ${actualModel ?? "none"}`);
  if (intended.thinking && actualThinking !== intended.thinking)
    throw new Error(`Child thinking mismatch: requested ${intended.thinking}, effective ${actualThinking ?? "none"}`);
}
