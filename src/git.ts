import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

export function gitRoot(dir: string): string | undefined {
  try {
    return git(dir, 'rev-parse', '--show-toplevel');
  } catch {
    return undefined;
  }
}

export function isClean(repo: string): boolean {
  return git(repo, 'status', '--porcelain').length === 0;
}

/** Run the target project's own typechecker. Returns undefined on success, the error output on failure. */
export function typecheck(root: string, changedFile: string): string | undefined | null {
  let dir = dirname(resolve(root, changedFile));
  while (!existsSync(join(dir, 'tsconfig.json'))) {
    if (dir === resolve(root) || dir === dirname(dir)) return null; // no tsconfig: can't check
    dir = dirname(dir);
  }
  const r = spawnSync('npx', ['--no-install', 'tsc', '--noEmit', '-p', dir], { cwd: dir, encoding: 'utf8' });
  return r.status === 0 ? undefined : (r.stdout + r.stderr).trim();
}

export function openPr(repo: string, branch: string, base: string, title: string, body: string): string {
  git(repo, 'push', '-u', 'origin', branch);
  const r = spawnSync('gh', ['pr', 'create', '--base', base, '--head', branch, '--title', title, '--body', body], {
    cwd: repo,
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(r.stderr.trim() || 'gh pr create failed');
  return r.stdout.trim();
}
