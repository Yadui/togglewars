import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Node, Project, SyntaxKind, type CallExpression, type SourceFile } from 'ts-morph';

/** SDK methods that evaluate a flag, across the Flagsmith JS, React and Node SDKs. */
export const ENABLED_METHODS = new Set(['isFeatureEnabled', 'hasFeature']);
export const VALUE_METHODS = new Set(['getFeatureValue', 'getValue']);
/** Returns a Flag (with .value) and records an experiment exposure. */
export const EXPERIMENT_METHODS = new Set(['getExperimentFlag']);

const CODE_EXT = /\.(c|m)?(t|j)sx?$/;
const TEXT_EXT = /\.(c|m)?(t|j)sx?$|\.(py|go|java|kt|dart|rb|php|cs|swift|vue|svelte|html|ya?ml|json)$/;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', 'vendor']);

export type SdkKind = 'enabled' | 'value' | 'experiment';

export interface SdkRef {
  flag: string;
  kind: SdkKind;
  file: string; // relative to repo root
  line: number;
}

export interface ScanResult {
  root: string;
  sdkRefs: SdkRef[];
  /** flag name -> files that mention it anywhere (string literal, config, docs in code dirs) */
  textHits: (flag: string) => string[];
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (TEXT_EXT.test(name)) out.push(p);
  }
  return out;
}

/** Returns the flag name if this call is a Flagsmith SDK evaluation with a literal flag name. */
export function sdkCall(call: CallExpression): { flag: string; kind: SdkKind } | undefined {
  const callee = call.getExpression();
  if (!Node.isPropertyAccessExpression(callee)) return;
  const method = callee.getName();
  const kind: SdkKind | undefined = ENABLED_METHODS.has(method)
    ? 'enabled'
    : VALUE_METHODS.has(method)
      ? 'value'
      : EXPERIMENT_METHODS.has(method)
        ? 'experiment'
        : undefined;
  const arg = call.getArguments()[0];
  if (!kind || !arg || !Node.isStringLiteral(arg) && !Node.isNoSubstitutionTemplateLiteral(arg)) return;
  return { flag: arg.getLiteralValue(), kind };
}

export function sdkCallsIn(sf: SourceFile, flag?: string): CallExpression[] {
  return sf
    .getDescendantsOfKind(SyntaxKind.CallExpression)
    .filter((c) => {
      const hit = sdkCall(c);
      return hit && (!flag || hit.flag === flag);
    });
}

export function loadProject(files: string[]): Project {
  const project = new Project({ skipAddingFilesFromTsConfig: true, skipFileDependencyResolution: true });
  for (const f of files) if (CODE_EXT.test(f)) project.addSourceFileAtPath(f);
  return project;
}

export function scanRepo(root: string): ScanResult {
  const files = walk(root);
  const project = loadProject(files);
  const sdkRefs: SdkRef[] = [];
  for (const sf of project.getSourceFiles()) {
    for (const call of sdkCallsIn(sf)) {
      const hit = sdkCall(call)!;
      sdkRefs.push({ ...hit, file: relative(root, sf.getFilePath()), line: call.getStartLineNumber() });
    }
  }
  const contents = new Map(files.map((f) => [relative(root, f), readFileSync(f, 'utf8')]));
  const textHits = (flag: string) => {
    const re = new RegExp(`['"\`]${flag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`);
    return [...contents].filter(([, text]) => re.test(text)).map(([file]) => file);
  };
  return { root, sdkRefs, textHits };
}
