const DEFAULT_ALLOWLIST = [
  "HOME", "USER", "LOGNAME", "PATH", "SHELL", "TERM", "LANG", "LC_ALL", "LC_CTYPE",
  "TMPDIR", "TEMP", "TMP", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME",
  "SSH_AUTH_SOCK", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR",
] as const;

const BLOCKED = /^(PI_SUBAGENT_|PI_WORKFLOW_|PI_EXECUTION_CONTEXT$|NODE_OPTIONS$|NODE_PATH$|BUN_OPTIONS$|LD_PRELOAD$|DYLD_)/;

export function buildWorkflowChildEnvironment(
  source: NodeJS.ProcessEnv,
  explicit: Record<string, string | undefined>,
  additionalAllowlist: readonly string[] = [],
): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {};
  const allowed = new Set([...DEFAULT_ALLOWLIST, ...additionalAllowlist.filter((name) => /^[A-Z_][A-Z0-9_]*$/.test(name) && !BLOCKED.test(name))]);
  for (const name of allowed) if (source[name] !== undefined) result[name] = source[name];
  for (const [name, value] of Object.entries(explicit)) {
    if (!name.startsWith("PI_WORKFLOW_") && name !== "PI_EXECUTION_CONTEXT") throw new Error(`Invalid workflow child control: ${name}`);
    if (value !== undefined) result[name] = value;
  }
  return result;
}
