import { execFileSync, spawnSync } from 'node:child_process';

function git(args: string[]): string {
  try {
    return execFileSync('git', ['--literal-pathspecs', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export function lastModified(paths: string[], editorialDate = ''): string {
  const today = new Date().toISOString().slice(0, 10);
  const diff = spawnSync('git', ['--literal-pathspecs', 'diff', '--quiet', 'HEAD', '--', ...paths]);
  // The build can include metadata refreshed before the snapshot is committed.
  const changeDate = diff.status === 1 ? today : git(['log', '-1', '--format=%cs', '--', ...paths]);
  return [changeDate, editorialDate].filter((date) => date && date <= today).sort().at(-1) ?? '';
}
