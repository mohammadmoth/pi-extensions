import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";

export interface SkillMetadata {
  name: string;
  description: string;
  filePath: string;
  disableModelInvocation?: boolean;
  sourceInfo?: { scope?: string; path?: string; source?: string };
}

export interface SkillSelection {
  version: 1;
  mode: "automatic" | "explicit";
  selected: SkillMetadata[];
  reasons: string[];
  rejected: string[];
  catalogFingerprint: string;
}

const STOP = new Set(["a", "an", "and", "for", "from", "in", "of", "on", "or", "the", "to", "use", "with"]);
function tokens(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[a-z0-9][a-z0-9_-]{1,}/g)?.filter((token) => !STOP.has(token)) ?? []);
}
function fingerprint(catalog: readonly SkillMetadata[]): string {
  const stable = catalog.map((skill) => [skill.name, skill.description, path.resolve(skill.filePath), !!skill.disableModelInvocation, skill.sourceInfo?.scope ?? ""]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

export function trustedSkillCatalog(skills: readonly SkillMetadata[], projectTrusted: boolean): SkillMetadata[] {
  return skills.filter((skill) => projectTrusted || skill.sourceInfo?.scope !== "project").map((skill) => ({ ...skill, filePath: path.resolve(skill.filePath) }));
}

export function selectSkills(
  catalog: readonly SkillMetadata[],
  query: string,
  explicit: readonly string[] | undefined,
  maxSelected = 4,
): SkillSelection {
  const catalogFingerprint = fingerprint(catalog);
  const byName = new Map<string, SkillMetadata[]>();
  for (const skill of catalog) byName.set(skill.name, [...(byName.get(skill.name) ?? []), skill]);
  if (explicit !== undefined) {
    const selected: SkillMetadata[] = [];
    for (const name of new Set(explicit.map((item) => item.trim()))) {
      if (!name) throw new Error("skills entries must be non-empty names");
      const matches = byName.get(name) ?? [];
      if (matches.length === 0) throw new Error(`Unknown or untrusted Skill: ${name}`);
      if (matches.length > 1) throw new Error(`Ambiguous Skill name: ${name}`);
      selected.push(matches[0]!);
    }
    return { version: 1, mode: "explicit", selected, reasons: selected.map((skill) => `explicit:${skill.name}`), rejected: [], catalogFingerprint };
  }
  const queryTokens = tokens(query);
  const ranked = catalog.map((skill) => {
    const skillTokens = tokens(`${skill.name} ${skill.description}`);
    const overlap = [...skillTokens].filter((token) => queryTokens.has(token));
    const exact = query.toLowerCase().includes(skill.name.toLowerCase()) ? 4 : 0;
    return { skill, overlap, score: exact + overlap.length, specificity: skillTokens.size };
  }).sort((a, b) => b.score - a.score || b.specificity - a.specificity || a.skill.name.localeCompare(b.skill.name));
  const selected: SkillMetadata[] = [];
  const reasons: string[] = [];
  const rejected: string[] = [];
  const covered = new Set<string>();
  for (const candidate of ranked) {
    if (candidate.skill.disableModelInvocation) { rejected.push(`${candidate.skill.name}: model invocation disabled`); continue; }
    const novel = candidate.overlap.filter((token) => !covered.has(token));
    if (candidate.score <= 0 || (selected.length > 0 && novel.length === 0)) { rejected.push(`${candidate.skill.name}: unrelated or redundant`); continue; }
    if (selected.length >= Math.max(0, maxSelected)) { rejected.push(`${candidate.skill.name}: selection limit`); continue; }
    selected.push(candidate.skill);
    novel.forEach((token) => covered.add(token));
    reasons.push(`${candidate.skill.name}: matched ${candidate.overlap.slice(0, 6).join(", ") || "name"}`);
  }
  return { version: 1, mode: "automatic", selected, reasons, rejected: rejected.slice(0, 16), catalogFingerprint };
}

export function assertSkillFiles(skills: readonly SkillMetadata[]): void {
  for (const skill of skills) {
    const stat = fs.lstatSync(skill.filePath);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`Skill is not a regular non-symlink file: ${skill.name}`);
  }
}

function regularCanonicalFile(file: unknown, label: string): { path: string; dev: number; ino: number } {
  if (typeof file !== "string" || !file || !path.isAbsolute(file)) throw new Error(`${label} path metadata is missing or not absolute`);
  const resolved = path.resolve(file);
  const stat = fs.lstatSync(resolved);
  if (stat.isSymbolicLink() || !stat.isFile() || fs.realpathSync.native(resolved) !== resolved)
    throw new Error(`${label} path is not a canonical non-symlink file`);
  return { path: resolved, dev: stat.dev, ino: stat.ino };
}

export function assertLoadedSkills(selection: SkillSelection, commands: readonly any[]): void {
  const expected = new Map<string, SkillMetadata>();
  for (const skill of selection.selected) {
    if (expected.has(skill.name)) throw new Error(`Ambiguous selected Skill name: ${skill.name}`);
    expected.set(skill.name, skill);
  }
  const loaded = new Map<string, any>();
  for (const command of commands.filter((candidate) => candidate?.source === "skill")) {
    const name = typeof command.name === "string" ? command.name.replace(/^skill:/, "") : "";
    if (!name) throw new Error("Loaded Skill command is missing a name");
    if (loaded.has(name)) throw new Error(`Duplicate loaded Skill command: ${name}`);
    regularCanonicalFile(command.sourceInfo?.path, `Loaded Skill ${name}`);
    loaded.set(name, command);
  }
  for (const [name, skill] of expected) {
    const command = loaded.get(name);
    if (!command) throw new Error(`Selected Skill did not load: ${name}`);
    const intended = regularCanonicalFile(skill.filePath, `Selected Skill ${name}`);
    const actual = regularCanonicalFile(command.sourceInfo?.path, `Loaded Skill ${name}`);
    if (actual.path !== intended.path || actual.dev !== intended.dev || actual.ino !== intended.ino)
      throw new Error(`Loaded Skill path mismatch: ${name}`);
  }
  if (loaded.size !== expected.size) throw new Error("Child loaded Skills outside the selected set");
}
