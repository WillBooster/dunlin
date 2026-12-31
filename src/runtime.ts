import type { Binding, Expr, Fn, Machine, Named, Position, Program, Type } from './ast';
import { analyze, callsBuiltin } from './check';
import { arity, byName, fail, shortName } from './types';
import { type Fields, type Struct, Validator, type Value, type Variant } from './values';

export { equal, type Fields, type Value } from './values';

type Env = Map<string, Value>;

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
    if (!fn?.pub) fail('NAME', `Unknown public function '${name}'`, fn ?? origin);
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
    for (const guard of transition.requires) if (!this.expr(guard, env)) return undefined;
    this.lets(transition.lets, env);
    // All right-hand sides see the original state.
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
    arity(fn.name, args.length, fn.params.length, fn);
    const env: Env = new Map();
    for (const [i, param] of fn.params.entries()) {
      const value = args[i]!;
      this.budget.value(value, param.type, param);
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
    // Bound the expanded result as well as the amount of work used to construct it.
    if (external) this.budget.value(result, fn.result, fn);
    return result;
  }

  private bindings(bindings: Binding[], env: Env): Fields {
    return Object.fromEntries(bindings.map((item) => [item.name, this.expr(item.value, env)]));
  }

  private lets(lets: Binding[], env: Env): void {
    for (const item of lets) env.set(item.name, this.expr(item.value, env));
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
        const args = e.receiver ? [e.receiver, ...e.args] : e.args;
        const values = args.map((arg) => this.expr(arg, env));
        if (callsBuiltin(e, this.functions)) return this.builtin(e.name, values, e);
        const fn = this.functions.get(e.name);
        if (fn) return this.invoke(fn, new Map(fn.params.map((param, i) => [param.name, values[i]!])), false);
        return { tag: shortName(e.name), args: values };
      }
      case 'field': {
        return (this.expr(e.base, env) as Struct).fields[e.name]!;
      }
      case 'record': {
        const base = e.base ? (this.expr(e.base, env) as Struct).fields : {};
        this.budget.spend(e, Object.keys(base).length);
        return { struct: this.types.get(e)!, fields: { ...base, ...this.bindings(e.fields, env) } };
      }
      case 'list': {
        return e.items.map((item) => this.expr(item, env));
      }
      case 'if': {
        return this.expr(this.expr(e.condition, env) ? e.then : e.else, env);
      }
      case 'match': {
        const value = this.expr(e.value, env) as Variant;
        this.budget.spend(e, e.arms.length);
        const arm = e.arms.find((item) => shortName(item.tag) === value.tag || item.tag === '_')!;
        const local = this.local(env, e);
        for (const [i, name] of arm.names.entries()) {
          if (name !== '_') local.set(name, value.args[i]!);
        }
        return this.expr(arm.body, local);
      }
      case 'block': {
        if (e.lets.length === 0) return this.expr(e.value, env);
        const local = this.local(env, e);
        this.lets(e.lets, local);
        return this.expr(e.value, local);
      }
    }
  }

  private local(env: Env, at: Position): Env {
    this.budget.spend(at, env.size);
    return new Map(env);
  }

  private binary(e: Extract<Expr, { kind: 'binary' }>, env: Env): Value {
    const a = this.expr(e.left, env);
    if (e.op === '&&') return a && this.expr(e.right, env);
    if (e.op === '||') return a || this.expr(e.right, env);
    const b = this.expr(e.right, env);
    const left = a as bigint;
    const right = b as bigint;
    switch (e.op) {
      case '==': {
        return this.budget.same(a, b, e);
      }
      case '!=': {
        return !this.budget.same(a, b, e);
      }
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
    const [source, key, value] = args;
    const matches = (item: Value): boolean => this.budget.same(item, key!, at);
    // oxlint-disable-next-line typescript/no-misused-spread -- String size counts Unicode code points, matching the language contract.
    if (typeof source === 'string') return BigInt([...source].length);
    if (Array.isArray(source)) {
      if (name === 'size') return BigInt(source.length);
      if (name === 'at') return option(source[Number(key)]);
      if (name === 'contains') return source.some(matches);
      this.budget.spend(at, source.length);
      return [...source, key!];
    }
    if (typeof source === 'object' && 'set' in source) {
      if (name === 'size') return BigInt(source.set.length);
      if (name === 'remove') return { set: source.set.filter((item) => !matches(item)) };
      const found = source.set.some(matches);
      if (name === 'contains') return found;
      return found ? source : { set: [...source.set, key!] };
    }
    if (typeof source === 'object' && 'map' in source) {
      if (name === 'size') return BigInt(source.map.length);
      if (name === 'get') return option(source.map.find(([k]) => matches(k))?.[1]);
      const map = source.map.filter(([k]) => !matches(k));
      if (name === 'put') map.push([key!, value!]);
      return { map };
    }
    fail('TYPE', `Cannot apply ${name} to this value`, at);
  }
}

function option(value: Value | undefined): Variant {
  return value === undefined ? { tag: 'None', args: [] } : { tag: 'Some', args: [value] };
}

const origin = { line: 1, column: 1 };
