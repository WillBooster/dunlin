import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const agents = {
  codex: [
    'codex',
    'exec',
    '--ephemeral',
    '--ignore-user-config',
    '--no-read-memories',
    '--no-subagents',
    '--web-search',
    'disabled',
    '--sandbox',
    'read-only',
    '--skip-git-repo-check',
    '--effort',
    'low',
    '--model',
    'gpt-6-astra',
    '-',
  ],
  claude: [
    'claude',
    '--print',
    '--no-session-persistence',
    '--tools',
    '',
    '--disable-slash-commands',
    '--strict-mcp-config',
    '--setting-sources',
    '',
    '--no-chrome',
    '--effort',
    'low',
    '--model',
    'sonnet',
  ],
  agy: [
    'agy',
    '--no-server',
    '--sandbox',
    '--disable-slash-commands',
    '--model',
    'gemini-4-neon-low',
    '--output-format',
    'text',
    '--print',
  ],
};
export type Agent = keyof typeof agents;

export async function ask(agent: Agent, prompt: string): Promise<string> {
  // Keep parent-directory instructions and grading fixtures out of the agent's workspace.
  const cwd = await mkdtemp(join(tmpdir(), 'syntax-trial-'));
  try {
    const cmd = agents[agent];
    const proc = Bun.spawn(agent === 'agy' ? [...cmd, prompt] : cmd, {
      cwd,
      stdin: agent === 'agy' ? 'ignore' : Buffer.from(prompt),
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [out, err, exit] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (exit !== 0 || !out.trim()) throw new Error(`${agent} exited ${exit}: ${(err || out).slice(-400)}`);
    return out.trim();
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
