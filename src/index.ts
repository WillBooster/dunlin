import type { Program } from './ast';
import { parse as parseVariant } from './parser';
import { Runtime } from './runtime';

export { DunlinError, type Program } from './ast';
export { type Value, type Fields, Runtime } from './runtime';
export { prove, type Proof } from './prove';
export { explore, type Input, type Exploration } from './explore';

export function compile(source: string): Runtime {
  return new Runtime(parse(source));
}

export function parse(source: string): Program {
  return parseVariant(source, 'next');
}
