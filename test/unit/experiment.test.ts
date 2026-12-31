import { expect, test } from 'bun:test';

import { getEncoding } from 'js-tiktoken';

import { prompt } from '../../benchmarks/agentSyntax/prompts';
import { summarize } from '../../benchmarks/agentSyntax/summary';
import { tasks } from '../../benchmarks/agentSyntax/tasks';
import { compile } from '../../src';
import { topics } from '../../src/help';
import { codeSamples } from '../helpers/codeSamples';

test('the short reference stays executable and fits in 500 tokens', async () => {
  const text = await Bun.file(new URL('../../docs/agent.md', import.meta.url)).text();
  expect(getEncoding('o200k_base').encode(text).length).toBeLessThan(500);
  const runtime = compile(codeSamples(text, 'dunlin').join('\n'));
  expect(runtime.call('spend', [5n, 3n])).toBe(2n);
  expect(runtime.step('Meter', runtime.init('Meter'), 'tick', [])).toEqual({ n: 1n, old: 0n });
});

test('focused references fit the prompt budget and present native signatures', () => {
  const encoding = getEncoding('o200k_base');
  for (const guide of Object.values(topics)) expect(encoding.encode(guide).length).toBeLessThan(300);
  for (const task of tasks) {
    const source = prompt(task, 'J');
    expect(source).toContain(topics[task.topic]);
    expect(source).toContain(') -> ');
    expect(source).not.toContain('): ');
    expect(source).not.toContain('undefined');
  }
});

function row(id: string, ...verdicts: string[]): string {
  return JSON.stringify({
    id,
    agent: 'test',
    model: 'test',
    variant: 'F',
    split: 'dev',
    repetition: 0,
    ms: 1,
    attempts: verdicts.map((verdict) => ({ input: 100, output: 20, verdict })),
  });
}

test('aggregate cost includes failed attempts and preserves the denominator', () => {
  const first = row('one', 'pass');
  const failure = row('three', 'behavior');
  expect(summarize([first, row('two', 'syntax', 'pass'), failure].join('\n'))).toMatchObject([
    {
      trials: 3,
      initial: 1,
      passed: 2,
      repairs: 1,
      semantic: 1,
      inputPerSuccess: 200,
      output: 80,
    },
  ]);
  expect(summarize(failure)[0]!.inputPerSuccess).toBe('Infinity');
  expect(() => summarize(first + '\n' + first)).toThrow('Duplicate');
  expect(() => summarize(row('four', 'behavior', 'pass'))).toThrow('Unexpected repair');
});
