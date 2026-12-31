import type { Binding, Expr, Fn, Machine, Named, Position, Program, Type } from './ast';
import { analyze, callsBuiltin } from './check';
import { arity, byName, fail, shortName } from './types';
import { type Fields, type Struct, Validator, type Value, type Variant } from './values';

export { equal, type Fields, type Value } from './values';

type Env = Map<string, Value>;
type Node<K extends Expr['kind']> = Extract<Expr, { kind: K }>;
type Matches = (item: Value) => boolean;
const origin = { line: 1, column: 1 };

export class Runtime {
  private readonly types: Map<Expr, Type>;
  private readonly functions: Map<string, Fn>;
  private readonly machines: Map<string, Machine>;
  private budget: Validator;

  constructor(private readonly program: Program) {
    this.types = analyze(program);
    this.functions = byName(program.functions);
    this.machines = byName(program.machines);
    this.budget = new Validator(program);
  }

  call(name: string, args: Value[]): Value {
    this.budget = new Validator(this.program);
    const fn = this.functions.get(name);
    if (!fn?.pub) fail('NAME', `Unknown public function '${name}'`, fn ?? origin, 'diagnostics.inputs');
    return this.invoke(fn, this.parameters(fn, args), true);
  }

  init(machine: string): Fields {
    const decl = this.machine(machine);
    const state = this.bindings(decl.init, new Map());
    this.validate(decl, state);
    return state;
  }

  step(machine: string, state: Fields, action: string, args: Value[]): Fields | undefined {
    const decl = this.machine(machine);
    const env = this.validate(decl, state);
    const transition = decl.actions.find((item) => item.name === action);
    if (!transition) fail('NAME', `Unknown action '${action}'`, decl);
    const params = this.parameters(transition, args);
    if (decl.terminal && this.expr(decl.terminal, env)) return undefined;
    for (const [key, value] of params) env.set(key, value);
    for (const clause of transition.clauses) {
      const value = this.expr(clause.value, env);
      if (clause.kind === 'let') env.set(clause.name, value);
      else if (!value) return undefined;
    }
    const next = { ...state, ...this.bindings(transition.updates, env) };
    this.validate(decl, next);
    return next;
  }

  view(machine: string, state: Fields, name: string, args: Value[]): Value {
    const decl = this.machine(machine);
    const env = this.validate(decl, state);
    const view = decl.views.find((item) => item.name === name);
    if (!view?.pub) fail('NAME', `Unknown public view '${name}'`, view ?? decl);
    for (const [key, value] of this.parameters(view, args)) env.set(key, value);
    return this.invoke(view, env, true);
  }

  terminal(machine: string, state: Fields): boolean {
    const decl = this.machine(machine);
    const env = this.validate(decl, state);
    return decl.terminal ? (this.expr(decl.terminal, env) as boolean) : false;
  }

  private machine(name: string): Machine {
    this.budget = new Validator(this.program);
    const decl = this.machines.get(name);
    if (!decl?.pub) fail('NAME', `Unknown public machine '${name}'`, decl ?? origin);
    return decl;
  }

  private validate(machine: Machine, state: Fields): Env {
    this.budget.fields(state, machine.state, machine);
    const env = new Map(Object.entries(state));
    for (const inv of machine.invariants) {
      if (!this.expr(inv.value, env)) fail('INVARIANT', `Invariant '${inv.name}' failed`, inv);
    }
    return env;
  }

  private parameters(fn: Named & Pick<Fn, 'params'>, args: Value[]): Env {
    if (!Array.isArray(args)) fail('TYPE', 'Expected an argument array', fn);
    arity(fn.name, args.length, fn.params.length, fn, 'diagnostics.inputs');
    const env: Env = new Map();
    for (const [i, param] of fn.params.entries()) {
      const value = args[i]!;
      this.budget.value(value, param.type, param, 'diagnostics.inputs');
      env.set(param.name, value);
    }
    return env;
  }

  private invoke(fn: Fn, env: Env, external: boolean): Value {
    for (const pre of fn.requires) {
      if (!this.expr(pre, env)) fail('PRECONDITION', `Precondition of '${fn.name}' failed`, pre);
    }
    const result = this.expr(fn.body, env);
    env.set('result', result);
    for (const post of fn.ensures) {
      if (!this.expr(post, env)) fail('POSTCONDITION', `Postcondition of '${fn.name}' failed`, post);
    }
    if (external) this.budget.value(result, fn.result, fn);
    return result;
  }

  private bindings(bindings: Binding[], env: Env): Fields {
    return Object.fromEntries(bindings.map((item) => [item.name, this.expr(item.value, env)]));
  }

  private expr(e: Expr, env: Env): Value {
    this.budget.enter(e);
    const value = this.evaluate(e, env);
    this.budget.scalar(value, e);
    this.budget.leave();
    return value;
  }

  private evaluate(e: Expr, env: Env): Value {
    switch (e.kind) {
      case 'literal': {
        return e.value;
      }
      case 'name': {
        return env.get(e.name) ?? { tag: shortName(e.name), args: [] };
      }
      case 'unary': {
        const value = this.expr(e.value, env);
        return e.op === '!' ? !value : -(value as bigint);
      }
      case 'binary': {
        return this.binary(e, env);
      }
      case 'call': {
        return this.apply(e, env);
      }
      case 'field': {
        return (this.expr(e.base, env) as Struct).fields[e.name]!;
      }
      case 'record': {
        return this.record(e, env);
      }
      case 'list': {
        return e.items.map((item) => this.expr(item, env));
      }
      case 'if': {
        return this.expr(this.expr(e.condition, env) ? e.then : e.else, env);
      }
      case 'match': {
        return this.match(e, env);
      }
      case 'block': {
        return this.block(e, env);
      }
    }
  }

  private apply(e: Node<'call'>, env: Env): Value {
    const args = e.receiver ? [e.receiver, ...e.args] : e.args;
    const values = args.map((arg) => this.expr(arg, env));
    if (callsBuiltin(e, this.functions)) return this.builtin(e.name, values, e);
    const fn = this.functions.get(e.name);
    if (fn) return this.invoke(fn, new Map(fn.params.map((param, i) => [param.name, values[i]!])), false);
    return { tag: shortName(e.name), args: values };
  }

  private match(e: Node<'match'>, env: Env): Value {
    const value = this.expr(e.value, env) as Variant;
    this.budget.spend(e, e.arms.length);
    const arm = e.arms.find((item) => shortName(item.tag) === value.tag || item.tag === '_')!;
    const local = this.local(env, e);
    for (const [i, name] of arm.names.entries()) {
      if (name !== '_') local.set(name, value.args[i]!);
    }
    return this.expr(arm.body, local);
  }

  private record(e: Node<'record'>, env: Env): Value {
    const base = e.base ? (this.expr(e.base, env) as Struct).fields : {};
    this.budget.spend(e, Object.keys(base).length);
    return { struct: this.types.get(e)!, fields: { ...base, ...this.bindings(e.fields, env) } };
  }

  private block(e: Node<'block'>, env: Env): Value {
    if (e.lets.length === 0) return this.expr(e.value, env);
    const local = this.local(env, e);
    for (const item of e.lets) local.set(item.name, this.expr(item.value, local));
    return this.expr(e.value, local);
  }

  private local(env: Env, at: Position): Env {
    this.budget.spend(at, env.size);
    return new Map(env);
  }

  private binary(e: Node<'binary'>, env: Env): Value {
    const a = this.expr(e.left, env);
    if (e.op === '&&') return a && this.expr(e.right, env);
    if (e.op === '||') return a || this.expr(e.right, env);
    const b = this.expr(e.right, env);
    if (e.op === '==') return this.budget.same(a, b, e);
    if (e.op === '!=') return !this.budget.same(a, b, e);
    if (typeof a !== 'bigint' || typeof b !== 'bigint') fail('TYPE', 'Expected numeric operands', e);
    return this.numeric(e, a, b);
  }

  private numeric(e: Node<'binary'>, left: bigint, right: bigint): Value {
    switch (e.op) {
      case '<': {
        return left < right;
      }
      case '<=': {
        return left <= right;
      }
      case '>': {
        return left > right;
      }
      case '>=': {
        return left >= right;
      }
      case '+': {
        return left + right;
      }
      case '*': {
        return left * right;
      }
      case '-': {
        if (left < right && this.types.get(e) === 'Nat') fail('UNDERFLOW', 'Nat subtraction would be negative', e);
        return left - right;
      }
      default: {
        fail('TYPE', `Unknown operator '${e.op}'`, e);
      }
    }
  }

  private builtin(name: string, args: Value[], at: Position): Value {
    if (name === 'emptySet') return { set: [] };
    if (name === 'emptyMap') return { map: [] };
    const [source, key] = args;
    const matches = (item: Value): boolean => this.budget.same(item, key!, at);
    if (typeof source === 'string') return codePointCount(source);
    if (Array.isArray(source)) {
      if (name === 'size') return BigInt(source.length);
      if (name === 'at') return option(source.at(Number(key)));
      if (name === 'contains') return source.some(matches);
      this.budget.spend(at, source.length);
      return [...source, key!];
    }
    if (typeof source === 'object' && 'set' in source) return setOperation(name, source, matches, args);
    if (typeof source === 'object' && 'map' in source) return mapOperation(name, source.map, matches, args);
    fail('TYPE', `Cannot apply ${name} to this value`, at);
  }
}

function codePointCount(text: string): bigint {
  let count = 0;
  const points = text[Symbol.iterator]();
  while (!points.next().done) count++;
  return BigInt(count);
}

function setOperation(name: string, source: { set: Value[] }, matches: Matches, args: Value[]): Value {
  if (name === 'size') return BigInt(source.set.length);
  if (name === 'remove') return { set: source.set.filter((item) => !matches(item)) };
  const found = source.set.some(matches);
  if (name === 'contains') return found;
  return found ? source : { set: [...source.set, args[1]!] };
}

function mapOperation(name: string, entries: [Value, Value][], matches: Matches, args: Value[]): Value {
  if (name === 'size') return BigInt(entries.length);
  if (name === 'get') return option(entries.find(([k]) => matches(k))?.[1]);
  const map = entries.filter(([k]) => !matches(k));
  if (name === 'put') map.push([args[1]!, args[2]!]);
  return { map };
}

function option(value: Value | undefined): Variant {
  return value === undefined ? { tag: 'None', args: [] } : { tag: 'Some', args: [value] };
}
