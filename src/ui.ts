import { createInterface } from 'node:readline/promises';
import { createTwoFilesPatch } from 'diff';

const tty = process.stdout.isTTY;
const c = (code: number) => (s: string) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
export const bold = c(1), dim = c(2), red = c(31), green = c(32), yellow = c(33), blue = c(34), magenta = c(35), cyan = c(36);

export function printDiff(file: string, before: string, after: string): void {
  const patch = createTwoFilesPatch(`a/${file}`, `b/${file}`, before, after, '', '', { context: 2 });
  for (const line of patch.split('\n').slice(2)) {
    if (line.startsWith('+++') || line.startsWith('---')) console.log(bold(line));
    else if (line.startsWith('+')) console.log(green(line));
    else if (line.startsWith('-')) console.log(red(line));
    else if (line.startsWith('@@')) console.log(cyan(line));
    else console.log(line);
  }
}

/** Every write goes through here. No TTY, no approval, no change. */
export async function approve(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    console.log(yellow(`  ! ${question} -> skipped (no terminal: deadflag never changes anything without a human)`));
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${bold('?')} ${question} ${dim('[y/N]')} `)).trim().toLowerCase();
  rl.close();
  return answer === 'y' || answer === 'yes';
}
