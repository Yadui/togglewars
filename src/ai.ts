import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { AnthropicFoundry } from '@anthropic-ai/foundry-sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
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

function userPrompt(file: string, content: string, v: Verdict, notes: string[]): string {
  return [
    describe(v),
    `The automatic rewriter refused these call sites:\n${notes.map((n) => `- ${n}`).join('\n')}`,
    `File: ${file}\n\n${content}`,
  ].join('\n\n');
}

const MISSING =
  '--ai needs model credentials, one of: ANTHROPIC_API_KEY (Claude API); ANTHROPIC_FOUNDRY_API_KEY + ANTHROPIC_FOUNDRY_RESOURCE (Claude on Microsoft Foundry); ' +
  'OPENAI_API_KEY + DEADFLAG_AI_MODEL, with OPENAI_BASE_URL for Azure/Foundry OpenAI deployments.';

/**
 * Picks the provider from the environment, in this order:
 * Claude on Microsoft Foundry, the Claude API, then any OpenAI Responses API endpoint (OpenAI, or an Azure/Foundry deployment).
 */
export function loadAi(): Ai | { error: string } {
  const env = process.env;
  const claudeFoundry = env.ANTHROPIC_FOUNDRY_API_KEY && (env.ANTHROPIC_FOUNDRY_RESOURCE || env.ANTHROPIC_FOUNDRY_BASE_URL);
  if (claudeFoundry || env.ANTHROPIC_API_KEY) {
    // On Foundry this is the deployment name; on the Claude API, the model ID.
    const model = env.DEADFLAG_AI_MODEL || 'claude-sonnet-5-5';
    // Both clients expose the same Messages API; Foundry's type just omits batches.
    const messages = (claudeFoundry ? new AnthropicFoundry().messages : new Anthropic().messages) as Anthropic['messages'];
    return {
      label: `${model}${claudeFoundry ? ' via Microsoft Foundry' : ''}`,
      async propose(file, content, v, notes) {
        const response = await messages.parse({
          model,
          max_tokens: 16000,
          system: SYSTEM,
          output_config: { format: zodOutputFormat(Proposal), effort: 'medium' },
          messages: [{ role: 'user', content: userPrompt(file, content, v, notes) }],
        });
        if (response.stop_reason === 'refusal') return { safe: false, reason: 'the model declined the request', new_content: content };
        if (response.stop_reason === 'max_tokens') return { safe: false, reason: 'the answer was cut off', new_content: content };
        return response.parsed_output ?? { safe: false, reason: 'the model returned no valid answer', new_content: content };
      },
    };
  }
  if (env.OPENAI_API_KEY) {
    // For Azure/Foundry, OPENAI_BASE_URL is https://<resource>.services.ai.azure.com/openai/v1 and the model is the deployment name.
    const model = env.DEADFLAG_AI_MODEL;
    if (!model) return { error: 'DEADFLAG_AI_MODEL must name the model or deployment to use with OPENAI_API_KEY.' };
    const client = new OpenAI(); // reads OPENAI_API_KEY and OPENAI_BASE_URL
    const host = env.OPENAI_BASE_URL ? new URL(env.OPENAI_BASE_URL).hostname : 'api.openai.com';
    return {
      label: `${model}${host.endsWith('.azure.com') ? ' via Microsoft Foundry' : ''}`,
      async propose(file, content, v, notes) {
        const response = await client.responses.parse({
          model,
          instructions: SYSTEM,
          input: userPrompt(file, content, v, notes),
          max_output_tokens: 16000,
          text: { format: zodTextFormat(Proposal, 'proposal') },
        });
        if (response.status === 'incomplete') return { safe: false, reason: 'the answer was cut off', new_content: content };
        return response.output_parsed ?? { safe: false, reason: 'the model returned no valid answer (or declined)', new_content: content };
      },
    };
  }
  return { error: MISSING };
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
