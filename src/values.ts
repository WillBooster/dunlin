import type { Field, Position, Program, Type } from './ast';
import { fail, splitType, variants } from './types';

export interface Fields {
  [name: string]: Value;
}
export interface Variant {
  tag: string;
  args: Value[];
}
export interface Struct {
  struct: string;
  fields: Fields;
}
export type Value =
  | boolean
  | bigint
  | string
  | Value[]
  | Variant
  | Struct
  | { set: Value[] }
  | { map: [Value, Value][] };

const maxInteger = 1n << 4096n;
const origin = { line: 1, column: 1 };

export function equal(a: Value, b: Value): boolean {
  return new Budget().same(a, b);
}

export class Budget {
  private remaining = 100_000;
  private depth = 0;

  spend(at: Position, amount = 1): void {
    this.remaining -= amount;
    if (this.remaining < 0) fail('LIMIT', 'Evaluation budget exhausted', at);
  }

  enter(at: Position): void {
    this.spend(at);
    if (++this.depth > 256) fail('LIMIT', 'Evaluation nesting exceeds 256 levels', at);
  }

  leave(): void {
    this.depth--;
  }

  scalar(value: Value, at: Position): void {
    if (typeof value === 'bigint' && (value >= maxInteger || value <= -maxInteger)) {
      fail('LIMIT', 'Integer exceeds 4096 bits', at);
    }
    if (typeof value === 'string') this.spend(at, value.length);
  }

  same(a: Value, b: Value, at = origin): boolean {
    this.enter(at);
    const result = this.compare(a, b, at);
    this.leave();
    return result;
  }

  private compare(a: Value, b: Value, at: Position): boolean {
    if (typeof a === 'string') this.spend(at, a.length);
    if (a === b) return true;
    if (typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a)) {
      return Array.isArray(b) && a.length === b.length && a.every((v, i) => this.same(v, b[i]!, at));
    }
    if (Array.isArray(b)) return false;
    if ('tag' in a) return 'tag' in b && a.tag === b.tag && this.same(a.args, b.args, at);
    if ('struct' in a) {
      return (
        'struct' in b &&
        a.struct === b.struct &&
        Object.keys(a.fields).length === Object.keys(b.fields).length &&
        Object.entries(a.fields).every(([k, v]) => Object.hasOwn(b.fields, k) && this.same(v, b.fields[k]!, at))
      );
    }
    if ('set' in a) {
      return 'set' in b && a.set.length === b.set.length && a.set.every((v) => b.set.some((w) => this.same(v, w, at)));
    }
    return (
      'map' in b &&
      a.map.length === b.map.length &&
      a.map.every((pair) => b.map.some((other) => this.same(pair, other, at)))
    );
  }
}

export class Validator extends Budget {
  constructor(private readonly program: Program) {
    super();
  }

  fields(value: Fields, fields: Field[], at: Position): void {
    if (!object(value) || Object.keys(value).length !== fields.length) fail('TYPE', 'Invalid fields', at);
    for (const field of fields) {
      if (!Object.hasOwn(value, field.name)) fail('TYPE', `Missing field '${field.name}'`, field);
      this.value(value[field.name]!, field.type, field);
    }
  }

  value(value: Value, type: Type, at: Position, topic?: string): void {
    this.enter(at);
    this.scalar(value, at);
    if (!this.matches(value, type, at)) fail('TYPE', `Invalid value for ${type}`, at, topic);
    this.leave();
  }

  private matches(value: Value, type: Type, at: Position): boolean {
    const [name, [key, item]] = splitType(type);
    switch (name) {
      case 'Bool': {
        return typeof value === 'boolean';
      }
      case 'String': {
        return typeof value === 'string';
      }
      case 'Int': {
        return typeof value === 'bigint';
      }
      case 'Nat': {
        return typeof value === 'bigint' && value >= 0n;
      }
      case 'List': {
        if (!Array.isArray(value)) return false;
        for (const entry of value) this.value(entry, key!, at);
        return true;
      }
      case 'Set':
      case 'Map': {
        return this.collection(value, key!, item, at);
      }
      default: {
        return this.named(value, type, at);
      }
    }
  }

  private collection(value: Value, key: Type, item: Type | undefined, at: Position): boolean {
    if (!object(value) || Object.keys(value).length !== 1) return false;
    const entries = item ? 'map' in value && value.map : 'set' in value && value.set;
    if (!Array.isArray(entries)) return false;
    const keys: Value[] = [];
    for (const entry of entries) {
      let k = entry;
      if (item) {
        if (!Array.isArray(entry) || entry.length !== 2) return false;
        k = entry[0]!;
        this.value(entry[1]!, item, at);
      }
      this.value(k, key, at);
      if (keys.some((other) => this.same(k, other, at))) return false;
      keys.push(k);
    }
    return true;
  }

  private named(value: Value, type: Type, at: Position): boolean {
    if (!object(value) || Object.keys(value).length !== 2) return false;
    const decl = this.program.structs.find((s) => s.name === type);
    if (decl) {
      if (!('struct' in value) || value.struct !== type) return false;
      this.fields(value.fields, decl.fields, at);
      return true;
    }
    if (!('tag' in value) || !Array.isArray(value.args)) return false;
    const types = variants(this.program, type).get(value.tag);
    if (!types || types.length !== value.args.length) return false;
    for (const [i, arg] of types.entries()) this.value(value.args[i]!, arg, at);
    return true;
  }
}

function object(value: unknown): value is object {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}
