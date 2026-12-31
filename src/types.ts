import { DunlinError, type Named, type Position, type Program, type Type } from './ast';

export function fail(code: string, message: string, at: Position, topic?: string): never {
  throw new DunlinError(code, message, { line: at.line, column: at.column }, undefined, topic);
}

export function byName<T extends Named>(items: T[]): Map<string, T> {
  const index = new Map<string, T>();
  for (const item of items) {
    if (index.has(item.name)) fail('DUPLICATE', `Duplicate declaration '${item.name}'`, item);
    index.set(item.name, item);
  }
  return index;
}

export function arity(name: string, count: number, expected: number, at: Position, topic?: string): void {
  if (count !== expected) fail('ARITY', `${name} expects ${expected} argument(s), got ${count}`, at, topic);
}

// The parser removes whitespace. Split only commas at the outermost level.
export function splitType(type: Type): [string, Type[]] {
  const index = type.indexOf('<');
  if (index === -1) return [type, []];
  let start = index + 1;
  let depth = 0;
  const args: Type[] = [];
  for (let i = start; i < type.length - 1; i++) {
    if (type[i] === '<') depth++;
    if (type[i] === '>') depth--;
    if (type[i] === ',' && depth === 0) {
      args.push(type.slice(start, i));
      start = i + 1;
    }
  }
  args.push(type.slice(start, -1));
  return [type.slice(0, index), args];
}

export function shortName(name: string): string {
  return name.split('::').at(-1)!;
}

export function variants(program: Program, type: Type): Map<string, Type[]> {
  const [name, args] = splitType(type);
  if (name === 'Option')
    return new Map([
      ['Some', [args[0]!]],
      ['None', []],
    ]);
  if (name === 'Result')
    return new Map([
      ['Ok', [args[0]!]],
      ['Err', [args[1]!]],
    ]);
  const decl = program.enums.find((item) => item.name === type);
  return new Map(decl?.variants.map((item) => [item.name, item.types]));
}
