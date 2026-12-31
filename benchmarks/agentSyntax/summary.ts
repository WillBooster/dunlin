import { z } from 'zod';

const attempt = z.object({
  input: z.int().nonnegative(),
  output: z.int().nonnegative(),
  verdict: z.enum(['pass', 'syntax', 'type', 'proof', 'behavior']),
});

const trial = z.object({
  agent: z.string().min(1),
  model: z.string().min(1),
  variant: z.string().min(1),
  id: z.string().min(1),
  split: z.enum(['dev', 'holdout', 'transfer']),
  repetition: z.int().nonnegative(),
  attempts: z.array(attempt).min(1).max(4),
  ms: z.int().nonnegative(),
});

type Trial = z.infer<typeof trial>;

export function summarize(lines: string) {
  const groups = new Map<string, Trial[]>();
  const seen = new Set<string>();
  for (const line of lines.split('\n')) {
    if (!line.trim()) continue;
    const row = trial.parse(JSON.parse(line));
    const key = JSON.stringify([row.split, row.agent, row.model, row.variant]);
    const id = JSON.stringify([key, row.id, row.repetition]);
    if (seen.has(id)) throw new Error('Duplicate trial ' + id);
    seen.add(id);
    if (row.attempts.slice(0, -1).some((a) => a.verdict !== 'syntax' && a.verdict !== 'type')) {
      throw new Error('Unexpected repair ' + id);
    }
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  if (seen.size === 0) throw new Error('No trials');
  return [...groups.keys()].toSorted().map((key) => score(groups.get(key)!));
}

function score(rows: Trial[]) {
  const { agent, model, variant, split } = rows[0]!;
  const attempts = rows.flatMap((r) => r.attempts);
  const input = attempts.reduce((sum, a) => sum + a.input, 0);
  const last = rows.map((r) => r.attempts.at(-1)!.verdict);
  const passed = last.filter((v) => v === 'pass').length;
  return {
    split,
    agent,
    model,
    variant,
    trials: rows.length,
    initial: rows.filter((r) => r.attempts[0]!.verdict === 'pass').length,
    passed,
    semantic: last.filter((v) => v === 'behavior' || v === 'proof').length,
    repairs: attempts.length - rows.length,
    input,
    output: attempts.reduce((sum, a) => sum + a.output, 0),
    inputPerSuccess: passed ? input / passed : 'Infinity',
    ms: rows.reduce((sum, r) => sum + r.ms, 0),
  };
}

if (import.meta.main) {
  for (const row of summarize(await Bun.stdin.text())) console.log(JSON.stringify(row));
}
