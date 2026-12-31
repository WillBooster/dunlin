import { describe, expect, test } from 'bun:test';

import { tasks } from '../../benchmarks/agentSyntax/tasks';
import { parse } from '../../src/parser';
import { Runtime } from '../../src/runtime';
import { taskAnswer } from './taskAnswers';

test('distinct tasks, six per group, last two held out', () => {
  expect(new Set(tasks.map((task) => task.id)).size).toBe(36);
  for (const group of ['functions', 'data', 'contracts', 'machines', 'scenarios', 'edits']) {
    expect(tasks.filter((task) => task.group === group).map((task) => task.holdout)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
  }
});

for (const dialect of ['next', 'classic', 'rust', 'typescript'] as const) {
  describe(dialect, () => {
    for (const task of tasks) {
      test(task.id, () => {
        const answer = parse(taskAnswer(task.id, dialect), dialect);
        expect(task.grade(answer, new Runtime(answer))).toBe(true);
        const prompt = task.prompt(dialect);
        if (task.group === 'edits') {
          const starter = parse(prompt.slice(prompt.indexOf('\n\n') + 2), dialect);
          expect(task.grade(starter, new Runtime(starter))).toBe(false);
        }
      });
    }
  });
}

test('grades require one public entry point and meaningful clauses', () => {
  for (const task of tasks) {
    const program = parse(taskAnswer(task.id, 'next'));
    const entry = [...program.functions, ...program.machines].find((item) => item.pub)!;
    entry.pub = false;
    expect(task.grade(program, new Runtime(program))).toBe(false);
    entry.pub = true;
    const vacuous = { kind: 'literal' as const, value: true, line: 1, column: 1 };
    if ('invariants' in entry) {
      entry.invariants = [{ ...vacuous, name: 'always', value: vacuous }];
      expect(task.grade(program, new Runtime(program))).toBe(false);
    } else if (entry.ensures.length > 0) {
      entry.ensures = [vacuous];
      expect(task.grade(program, new Runtime(program))).toBe(false);
    }
  }
});
