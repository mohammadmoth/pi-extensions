import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const DEFAULT_ALLOWLIST = [
  "HOME", "USER", "LOGNAME", "PATH", "SHELL", "TERM", "LANG", "LC_ALL", "LC_CTYPE",
  "TMPDIR", "TEMP", "TMP", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME",
  "SSH_AUTH_SOCK", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
] as const;

const BLOCKED = /^(PI_SUBAGENT_|PI_WORKFLOW_|PI_EXECUTION_CONTEXT$|NODE_OPTIONS$|NODE_PATH$|BUN_OPTIONS$|LD_PRELOAD$|DYLD_)/;
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/;

export interface WorkflowSettings {
  childEnvAllowlist: string[];
  terminalRunRetention: number;
}

export const DEFAULT_WORKFLOW_SETTINGS: WorkflowSettings = {
  childEnvAllowlist: [],
  terminalRunRetention: 100,
};

function readSettings(file: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

function retention(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(1, Math.min(1000, Math.floor(value))) : fallback;
}

/** Provider credential names are a global capability. Project settings may only
 * narrow terminal retention and can never broaden a child's environment. */
export function loadWorkflowSettings(cwd: string, projectTrusted: boolean): WorkflowSettings {
  const globalRoot = readSettings(path.join(os.homedir(), ".pi", "agent", "settings.json"));
  const global = globalRoot?.workflow && typeof globalRoot.workflow === "object" && !Array.isArray(globalRoot.workflow) ? globalRoot.workflow as Record<string, unknown> : {};
  const projectRoot = projectTrusted ? readSettings(path.join(cwd, ".pi", "settings.json")) : undefined;
  const project = projectRoot?.workflow && typeof projectRoot.workflow === "object" && !Array.isArray(projectRoot.workflow) ? projectRoot.workflow as Record<string, unknown> : {};
  const childEnvAllowlist = Array.isArray(global.childEnvAllowlist)
    ? Array.from(new Set(global.childEnvAllowlist.filter((name): name is string => typeof name === "string" && ENV_NAME.test(name) && !BLOCKED.test(name)))).slice(0, 128)
    : [];
  const globalRetention = retention(global.terminalRunRetention, DEFAULT_WORKFLOW_SETTINGS.terminalRunRetention);
  return {
    childEnvAllowlist,
    terminalRunRetention: projectTrusted ? Math.min(globalRetention, retention(project.terminalRunRetention, globalRetention)) : globalRetention,
  };
}

export function buildWorkflowChildEnvironment(
  source: NodeJS.ProcessEnv,
  explicit: Record<string, string | undefined>,
  additionalAllowlist: readonly string[] = [],
): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  const allowed = new Set([...DEFAULT_ALLOWLIST, ...additionalAllowlist.filter((name) => ENV_NAME.test(name) && !BLOCKED.test(name))]);
  for (const name of allowed) if (source[name] !== undefined) result[name] = source[name];
  for (const [name, value] of Object.entries(explicit)) {
    if (!name.startsWith("PI_WORKFLOW_") && name !== "PI_EXECUTION_CONTEXT") throw new Error(`Invalid workflow child control: ${name}`);
    if (value !== undefined) result[name] = value;
  }
  return result;
}
