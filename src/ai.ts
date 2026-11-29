import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { AnthropicFoundry } from '@anthropic-ai/foundry-sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Project } from 'ts-morph';
import { z } from 'zod/v4';
import type { Plan } from './rewrite.js';
import { sdkCallsIn } from './scan.js';
import type { Verdict } from './triage.js';

/**
 * AI fallback for the call sites the deterministic codemod refuses (e.g. a flag stored in a variable).
 * Claude only *proposes* a rewrite. deadflag then checks it, and the same gates as every other change apply:
 * the flag must be gone from the file, the project's typecheck must pass, and a human approves the diff.
 */

export const Proposal = z.object({
  safe: z.boolean().describe('true only if you are certain the rewrite preserves behaviour for the constant flag value'),
  reason: z.string().describe('One or two sentences: what you changed, or why it is not safe'),
  new_content: z.string().describe('The complete rewritten file (or the original file unchanged when safe is false)'),
});
export type Proposal = z.infer<typeof Proposal>;

export interface Ai {
  /** Shown to the human and written into the PR, e.g. "claude-sonnet-5-5 via Microsoft Foundry". */
  label: string;
  propose(file: string, content: string, v: Verdict, notes: string[]): Promise<Proposal>;
}

const SYSTEM = `You remove one dead feature flag from one TypeScript or JavaScript file.

Rules:
- Replace every evaluation of the flag with the constant it now always serves, then simplify only the code that becomes dead or constant because of it: an if/else on it, a ternary, a variable that now always holds the same value, and imports or lookups left unused.
- Change nothing else. Keep formatting, comments, names and every other code path exactly as they are.
- The file must still compile.
- If you cannot do this with certainty, set safe to false, explain why in reason, and return the original file unchanged.`;

function describe(v: Verdict): string {
  const value = v.value === null || v.value === undefined ? '' : ` and its value is ${JSON.stringify(v.value)}`;
  return `Flagsmith reports that the flag "${v.flag}" is now ${v.enabled ? 'ON' : 'OFF'} in every environment${value}.`;
}

/** Real client: Claude on Microsoft Foundry if configured, otherwise the Claude API. */
export function loadAi(): Ai | { error: string } {
  const foundry = process.env.ANTHROPIC_FOUNDRY_API_KEY && (process.env.ANTHROPIC_FOUNDRY_RESOURCE || process.env.ANTHROPIC_FOUNDRY_BASE_URL);
  if (!foundry && !process.env.ANTHROPIC_API_KEY) {
    return {
      error:
        '--ai needs Claude credentials: ANTHROPIC_API_KEY, or ANTHROPIC_FOUNDRY_API_KEY + ANTHROPIC_FOUNDRY_RESOURCE (Microsoft Foundry).',
    };
  }
  // On Foundry this is the deployment name; on the Claude API, the model ID.
  const model = process.env.DEADFLAG_AI_MODEL || 'claude-sonnet-5-5';
  // Both clients expose the same Messages API; Foundry's type just omits batches.
  const messages = (foundry ? new AnthropicFoundry().messages : new Anthropic().messages) as Anthropic['messages'];
  return {
    label: `${model}${foundry ? ' via Microsoft Foundry' : ''}`,
    async propose(file, content, v, notes) {
      const response = await messages.parse({
        model,
        max_tokens: 16000,
        system: SYSTEM,
        output_config: { format: zodOutputFormat(Proposal), effort: 'medium' },
        messages: [
          {
            role: 'user',
            content: [
              describe(v),
              `The automatic rewriter refused these call sites:\n${notes.map((n) => `- ${n}`).join('\n')}`,
              `File: ${file}\n\n${content}`,
            ].join('\n\n'),
          },
        ],
      });
      if (response.stop_reason === 'refusal') return { safe: false, reason: 'the model declined the request', new_content: content };
      if (response.stop_reason === 'max_tokens') return { safe: false, reason: 'the answer was cut off', new_content: content };
      return response.parsed_output ?? { safe: false, reason: 'the model returned no valid answer', new_content: content };
    },
  };
}

/** deadflag's own check on a proposal: the flag must be gone, and something must have changed. */
export function checkProposal(file: string, before: string, p: Proposal, flag: string): string | undefined {
  if (!p.safe) return `AI declined: ${p.reason}`;
  if (p.new_content === before) return 'AI returned the file unchanged';
  const sf = new Project({ useInMemoryFileSystem: true }).createSourceFile(file, p.new_content);
  const left = sdkCallsIn(sf, flag);
  if (left.length) return `AI rewrite still evaluates the flag at line ${left[0].getStartLineNumber()}; rejected`;
  return undefined;
}

/** Ask the AI for every file that references the flag. All-or-nothing, like the deterministic plan. */
export async function aiPlan(root: string, v: Verdict, refused: string[], ai: Ai): Promise<Plan & { aiReasons: string[] }> {
  const result: Plan & { aiReasons: string[] } = { flag: v.flag, changes: new Map(), manual: [], aiReasons: [] };
  for (const file of [...new Set(v.refs.map((r) => r.file))]) {
    const before = readFileSync(join(root, file), 'utf8');
    const notes = refused.filter((m) => m.startsWith(`${file}:`));
    let proposal: Proposal;
    try {
      proposal = await ai.propose(file, before, v, notes.length ? notes : ['(none in this file; rewrite it for consistency)']);
    } catch (e) {
      result.manual.push(`${file}: AI request failed: ${(e as Error).message.split('\n')[0]}`);
      break;
    }
    const problem = checkProposal(file, before, proposal, v.flag);
    if (problem) {
      result.manual.push(`${file}: ${problem}`);
      break;
    }
    result.changes.set(file, [before, proposal.new_content]);
    result.aiReasons.push(`${file}: ${proposal.reason}`);
  }
  if (result.manual.length) result.changes.clear();
  return result;
}
