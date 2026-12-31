import { type Dialect, DunlinError } from '../../src/ast';
import { parse } from '../../src/parser';
import { prove } from '../../src/prove';
import { Runtime } from '../../src/runtime';
import type { Task } from './tasks';

export interface Grade {
  verdict: 'pass' | 'syntax' | 'type' | 'proof' | 'behavior';
  diagnostic?: string;
}

export function evaluate(task: Task, dialect: Dialect, source: string): Grade {
  try {
    const program = parse(source, dialect);
    const runtime = new Runtime(program);
    if (!task.grade(program, runtime)) return { verdict: 'behavior' };
    if (task.group === 'contracts') {
      const [claim] = prove(program);
      if (!claim || claim.status !== 'PROVED') return { verdict: 'proof' };
    }
    return { verdict: 'pass' };
  } catch (error) {
    if (!(error instanceof DunlinError)) throw error;
    const { line, column } = error.at;
    return {
      verdict: error.code === 'PARSE' ? 'syntax' : 'type',
      diagnostic: `${error.code} ${line}:${column} ${error.message}`,
    };
  }
}
