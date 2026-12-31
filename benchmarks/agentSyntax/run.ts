import { parseArgs } from 'node:util';

import { getEncoding } from 'js-tiktoken';
import { z } from 'zod';

import { type Agent, agents, ask } from './agents';
import { evaluate, type Grade } from './evaluate';
import { prompt, type Variant, variants } from './prompts';
import { type Task, tasks } from './tasks';
import { transferTasks } from './transfer';

const encoding = getEncoding('o200k_base');
const settings = z.strictObject({
  agent: z.enum(['codex', 'claude', 'agy']),
  variants: z
    .string()
    .regex(/^[A-K]+$/)
    .default('K'),
  split: z.enum(['dev', 'holdout', 'transfer']).default('dev'),
  repeat: z.coerce.number().int().positive().max(3).default(1),
  tasks: z.string().optional(),
  repairs: z.coerce.number().int().min(0).max(3).default(3),
});

async function run(): Promise<void> {
  const { values } = parseArgs({
    options: {
      agent: { type: 'string' },
      variants: { type: 'string' },
      split: { type: 'string' },
      repeat: { type: 'string' },
      tasks: { type: 'string' },
      repairs: { type: 'string' },
    },
  });
  const config = settings.parse(values);
  const cases = selectTasks(config);
  const order = config.variants.split('').map((v) => z.enum(Object.keys(variants) as Variant[]).parse(v));
  if (new Set(order).size !== order.length) throw new Error('Duplicate variant');
  for (let repetition = 0; repetition < config.repeat; repetition++) {
    for (const [index, task] of cases.entries()) {
      for (let i = 0; i < order.length; i++) {
        const variant = order[(index + i + repetition) % order.length]!;
        const data = await trial(config.agent, variant, task, config.repairs);
        console.log(
          JSON.stringify({
            agent: config.agent,
            model: agents[config.agent].at(agents[config.agent].indexOf('--model') + 1),
            variant,
            id: task.id,
            split: config.split,
            repetition,
            ...data,
          })
        );
      }
    }
  }
}

function selectTasks(config: z.infer<typeof settings>): Task[] {
  if (config.split === 'transfer' && /[^IJK]/.test(config.variants))
    throw new Error('Transfer tasks require I, J or K');
  const subset = config.tasks?.split(',');
  const pool =
    config.split === 'transfer' ? transferTasks : tasks.filter((task) => task.holdout === (config.split === 'holdout'));
  const cases = pool.filter((task) => !subset || subset.includes(task.id));
  if (cases.length === 0 || (subset && cases.length !== subset.length))
    throw new Error('Unknown, repeated or out-of-split task');
  if (cases.some((task) => task.group === 'contracts') && !Bun.which('z3')) throw new Error('Please install Z3 first');
  return cases;
}

async function trial(agent: Agent, variant: Variant, task: Task, repairs: number) {
  const start = performance.now();
  const initial = prompt(task, variant);
  let input = initial;
  const attempts: { input: number; output: number; verdict: Grade['verdict'] }[] = [];
  for (let i = 0; i <= repairs; i++) {
    const answer = await ask(agent, input);
    const grade = evaluate(task, variants[variant], answer);
    attempts.push({ input: tokens(input), output: tokens(answer), verdict: grade.verdict });
    if (!grade.diagnostic) break;
    input = `${initial}

Correct this earlier attempt. Return only the full corrected source.
${answer}

Compiler diagnostic
${grade.diagnostic}`;
  }
  return { attempts, ms: Math.round(performance.now() - start) };
}

function tokens(text: string): number {
  return encoding.encode(text, [], []).length;
}

await run();
