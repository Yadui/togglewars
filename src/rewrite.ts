import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { IndentationText, Node, SyntaxKind, type CallExpression, type IfStatement, type SourceFile, type Statement } from 'ts-morph';
import { loadProject, sdkCall, sdkCallsIn } from './scan.js';
import type { Verdict } from './triage.js';

export interface Plan {
  flag: string;
  /** relative path -> [before, after] */
  changes: Map<string, [string, string]>;
  /** Places the codemod refuses to touch. If non-empty, the plan is not applied. */
  manual: string[];
}

function literal(v: string | number | boolean): string {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return /^-?\d+(\.\d+)?$/.test(v) ? v : JSON.stringify(v);
}

function dedent(text: string): string {
  const lines = text.replace(/^\s*\n/, '').replace(/\s+$/, '').split('\n');
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length));
  return lines.map((l) => l.slice(indent)).join('\n');
}

/** The body of the branch that survives, comments included, with its own indentation removed. */
function statementTexts(s: Statement | undefined): string[] {
  if (!s) return [];
  if (Node.isBlock(s)) {
    if (s.getStatements().length === 0) return [];
    const full = s.getSourceFile().getFullText();
    return [dedent(full.slice(s.getStart() + 1, s.getEnd() - 1))];
  }
  return [s.getText()];
}

/** Replace `if (<const>) A else B` with whichever branch always runs. */
function collapseIf(ifs: IfStatement, take: boolean): void {
  const chosen = take ? ifs.getThenStatement() : ifs.getElseStatement();
  if (chosen && Node.isIfStatement(chosen)) {
    // else-if chain: the next `if` takes this one's place. ts-morph re-indents continuation lines, so strip ours first.
    const indent = ifs.getIndentationText();
    const [first, ...rest] = chosen.getText().split('\n');
    ifs.replaceWithText([first, ...rest.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l))].join('\n'));
    return;
  }
  const texts = statementTexts(chosen);
  const parent = ifs.getParent();
  if (Node.isBlock(parent) || Node.isSourceFile(parent)) {
    const idx = parent.getStatements().indexOf(ifs);
    ifs.remove();
    if (texts.length) parent.insertStatements(idx, texts);
  } else {
    ifs.replaceWithText(texts.length === 1 ? texts[0] : `{\n${texts.join('\n')}\n}`);
  }
}

/** Fold one SDK call into a constant. Returns a reason string if it can't be done safely. */
function fold(call: CallExpression, v: Verdict): string | undefined {
  const hit = sdkCall(call)!;
  if (hit.kind === 'experiment') {
    // (await flagsmith.getExperimentFlag('flag', user)).value  ->  "winning value"
    let node: Node = call;
    while (Node.isAwaitExpression(node.getParent()) || Node.isParenthesizedExpression(node.getParent())) node = node.getParent()!;
    const access = node.getParent();
    if (!Node.isPropertyAccessExpression(access) || access.getExpression() !== node) {
      return 'experiment flag object is stored or passed around; only `(await getExperimentFlag(...)).value` is rewritten';
    }
    if (access.getName() === 'value' && v.value !== null && v.value !== undefined) access.replaceWithText(literal(v.value));
    else if (access.getName() === 'enabled') access.replaceWithText(String(Boolean(v.enabled)));
    else return `reads .${access.getName()} of the experiment flag`;
    return;
  }
  if (hit.kind === 'value') {
    if (v.value === null || v.value === undefined) return 'value flag with no value set';
    call.replaceWithText(literal(v.value));
    return;
  }
  let node: Node = call;
  let negate = false;
  for (;;) {
    const p = node.getParent();
    if (Node.isParenthesizedExpression(p)) node = p;
    else if (Node.isPrefixUnaryExpression(p) && p.getOperatorToken() === SyntaxKind.ExclamationToken) {
      negate = !negate;
      node = p;
    } else break;
  }
  const value = negate ? !v.enabled : Boolean(v.enabled);
  const p = node.getParent();
  if (Node.isIfStatement(p) && p.getExpression() === node) {
    collapseIf(p, value);
    return;
  }
  if (Node.isConditionalExpression(p) && p.getCondition() === node) {
    p.replaceWithText((value ? p.getWhenTrue() : p.getWhenFalse()).getText());
    return;
  }
  return `used as a value (${p?.getKindName() ?? 'unknown'}), not as a branch condition`;
}

/** Drop `const flags = await getFlags()` and imports that the rewrite left unused. */
function tidy(sf: SourceFile): void {
  for (const decl of sf.getDescendantsOfKind(SyntaxKind.VariableDeclaration)) {
    if (decl.wasForgotten()) continue;
    const init = decl.getInitializer()?.getText() ?? '';
    const name = decl.getNameNode();
    if (!/get(Environment|Identity)?Flags\(/.test(init) || !Node.isIdentifier(name)) continue;
    const uses = name.findReferencesAsNodes().filter((n) => n !== name);
    if (uses.length === 0) decl.remove();
  }
  sf.organizeImports();
  sf.replaceWithText(sf.getFullText().replace(/^\s*\n/, ''));
}

export function plan(root: string, v: Verdict): Plan {
  const files = [...new Set(v.refs.map((r) => join(root, r.file)))];
  const project = loadProject(files);
  const result: Plan = { flag: v.flag, changes: new Map(), manual: [] };

  for (const sf of project.getSourceFiles()) {
    const rel = relative(root, sf.getFilePath());
    const before = readFileSync(sf.getFilePath(), 'utf8');
    const indent = before.match(/^( +|\t)\S/m)?.[1];
    project.manipulationSettings.set({
      indentationText:
        indent === '\t' ? IndentationText.Tab : indent?.length === 4 ? IndentationText.FourSpaces : IndentationText.TwoSpaces,
    });
    for (;;) {
      const call = sdkCallsIn(sf, v.flag)[0];
      if (!call) break;
      const line = call.getStartLineNumber();
      const why = fold(call, v);
      if (why) {
        result.manual.push(`${rel}:${line}: ${why}`);
        break;
      }
    }
    if (result.manual.length) continue;
    tidy(sf);
    const after = sf.getFullText();
    if (after !== before) result.changes.set(rel, [before, after]);
  }
  if (result.manual.length) result.changes.clear(); // all-or-nothing per flag
  return result;
}
