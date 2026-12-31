import type { Binding, Expr, Field, Fn, Machine, Named, Position, Program, Type } from './ast';
import { arity, byName, fail, shortName, splitType, variants } from './types';

type Scope = Map<string, Type>;
type Call = Extract<Expr, { kind: 'call' }>;
const primitives = ['Bool', 'Nat', 'Int', 'String'];
const generics = ['List', 'Set', 'Map', 'Option', 'Result'];
const constructors = ['Some', 'None', 'Ok', 'Err'];
const builtins = new Set(['size', 'contains', 'get', 'at', 'put', 'add', 'remove', 'append', 'emptySet', 'emptyMap']);
const reserved = new Set([...primitives, ...generics, ...constructors]);

export function check(program: Program): void {
  analyze(program);
}

export function analyze(program: Program): Map<Expr, Type> {
  return new Checker(program).run();
}

export function callsBuiltin(call: Call, functions: Map<string, Fn>): boolean {
  return builtins.has(call.name) && (call.receiver !== undefined || !functions.has(call.name));
}

class Checker {
  private readonly types = new Map<Expr, Type>();
  private readonly calls = new Map<Fn, Set<Fn>>();
  private readonly functions: Map<string, Fn>;
  private readonly structs: Map<string, Program['structs'][number]>;
  private readonly enums: Map<string, Program['enums'][number]>;
  private current?: Fn;
  private depth = 0;

  constructor(private readonly program: Program) {
    this.functions = byName(program.functions);
    this.structs = byName(program.structs);
    this.enums = byName(program.enums);
  }

  run(): Map<Expr, Type> {
    const { structs, enums, functions, machines } = this.program;
    for (const decl of byName<Named>([...structs, ...enums, ...functions, ...machines]).values()) {
      if (reserved.has(decl.name)) {
        fail('DUPLICATE', `Reserved name '${decl.name}'`, decl);
      }
    }
    for (const decl of structs) this.fields(decl.fields);
    for (const decl of enums) {
      if (decl.variants.length === 0) fail('TYPE', 'An enum must have at least one variant', decl);
      for (const variant of byName(decl.variants).values()) {
        if (variant.name === '_') fail('NAME', 'The wildcard cannot be a variant name', variant);
        for (const type of variant.types) this.validate(type, variant);
      }
    }
    for (const fn of functions) {
      this.current = fn;
      this.calls.set(fn, new Set());
      this.fn(fn, new Map());
    }
    this.current = undefined;
    for (const machine of machines) this.machine(machine);
    rejectCycles(this.calls);
    return this.types;
  }

  private machine(machine: Machine): void {
    const state = this.fields(machine.state);
    this.bind(machine.init, state, new Map(), true, machine);
    byName<Named>([...machine.actions, ...machine.views]);
    for (const action of machine.actions) {
      const env = this.fields(action.params, state);
      for (const guard of action.requires) this.expr(guard, env, 'Bool');
      this.lets(action.lets, env);
      this.bind(action.updates, state, env, false, action);
    }
    for (const view of machine.views) this.fn(view, state);
    for (const inv of byName(machine.invariants).values()) this.expr(inv.value, state, 'Bool');
    if (machine.terminal) this.expr(machine.terminal, state, 'Bool');
  }

  private fn(fn: Fn, outer: Scope): void {
    this.validate(fn.result, fn);
    const env = this.fields(fn.params, outer);
    for (const pre of fn.requires) this.expr(pre, env, 'Bool');
    this.expr(fn.body, env, fn.result);
    if (fn.ensures.length > 0) {
      define(env, 'result', fn.result, fn);
      for (const post of fn.ensures) this.expr(post, env, 'Bool');
    }
  }

  private fields(fields: Field[], outer?: Scope): Scope {
    const env = new Map(outer);
    for (const field of fields) {
      this.validate(field.type, field);
      define(env, field.name, field.type, field);
    }
    return env;
  }

  private validate(type: Type, at: Position, depth = 0): void {
    if (depth > 64) fail('LIMIT', 'Type nesting exceeds 64 levels', at);
    const [name, args] = splitType(type);
    if (!primitives.includes(name) && !generics.includes(name) && !this.structs.has(name) && !this.enums.has(name)) {
      fail('TYPE', `Unknown type '${name}'`, at);
    }
    arity(name, args.length, ['Map', 'Result'].includes(name) ? 2 : generics.includes(name) ? 1 : 0, at);
    for (const arg of args) this.validate(arg, at, depth + 1);
  }

  private bind(bindings: Binding[], fields: Scope, env: Scope, all: boolean, at: Position): void {
    const present = byName(bindings);
    for (const item of bindings) {
      const type = fields.get(item.name);
      if (!type) fail('NAME', `Unknown field '${item.name}'`, item);
      this.expr(item.value, env, type);
    }
    if (all) {
      for (const name of fields.keys()) {
        if (!present.has(name)) fail('TYPE', `Missing field '${name}'`, at);
      }
    }
  }

  private lets(lets: Binding[], env: Scope): void {
    for (const item of lets) {
      if (item.type) this.validate(item.type, item);
      define(env, item.name, this.expr(item.value, env, item.type), item);
    }
  }

  private expr(e: Expr, env: Scope, expected?: Type): Type {
    if (++this.depth > 256) fail('LIMIT', 'Expression nesting exceeds 256 levels', e);
    const type = this.infer(e, env, expected);
    this.depth--;
    if (expected && type !== expected) fail('TYPE', `Expected ${expected}, got ${type}`, e);
    this.types.set(e, type);
    return type;
  }

  private infer(e: Expr, env: Scope, expected?: Type): Type {
    switch (e.kind) {
      case 'literal': {
        if (typeof e.value === 'boolean') return 'Bool';
        if (typeof e.value === 'string') return 'String';
        return expected === 'Int' || e.value < 0n ? 'Int' : 'Nat';
      }
      case 'name': {
        return env.get(e.name) ?? this.construct(e.name, [], env, e, expected);
      }
      case 'unary': {
        if (e.op === '!') return this.expr(e.value, env, 'Bool');
        if (e.op !== '-') fail('TYPE', `Unknown operator '${e.op}'`, e);
        numeric(this.expr(e.value, env), e);
        return 'Int';
      }
      case 'binary': {
        return this.binary(e, env, expected);
      }
      case 'call': {
        const args = e.receiver ? [e.receiver, ...e.args] : e.args;
        if (callsBuiltin(e, this.functions)) return this.builtin(e, args, env, expected);
        const fn = this.functions.get(e.name);
        if (fn) {
          if (this.current) this.calls.get(this.current)!.add(fn);
          arity(fn.name, args.length, fn.params.length, e);
          for (const [i, arg] of args.entries()) this.expr(arg, env, fn.params[i]!.type);
          return fn.result;
        }
        if (e.receiver) fail('NAME', `Unknown method '${e.name}'`, e);
        return this.construct(e.name, args, env, e, expected);
      }
      case 'field': {
        const base = this.expr(e.base, env);
        const field = this.structs.get(base)?.fields.find((item) => item.name === e.name);
        if (!field) fail('NAME', `Unknown field '${e.name}' on ${base}`, e);
        return field.type;
      }
      case 'record': {
        const name = e.name || (e.base ? this.expr(e.base, env) : expected);
        const decl = name && this.structs.get(name);
        if (!decl) fail('TYPE', `Unknown struct '${name ?? ''}'`, e);
        if (e.name && e.base) this.expr(e.base, env, e.name);
        this.bind(e.fields, this.fields(decl.fields), env, !e.base, e);
        return decl.name;
      }
      case 'list': {
        let element = expected?.startsWith('List<') ? splitType(expected)[1][0] : undefined;
        for (const item of e.items) element = this.expr(item, env, element);
        if (!element) fail('TYPE', 'An empty list needs an expected List type', e);
        return `List<${element}>`;
      }
      case 'if': {
        this.expr(e.condition, env, 'Bool');
        const type = this.expr(e.then, env, expected);
        return this.expr(e.else, env, type);
      }
      case 'match': {
        const type = this.expr(e.value, env);
        const cases = variants(this.program, type);
        if (cases.size === 0 || e.arms.length === 0)
          fail('MATCH', `Expected match arms for an enum, Option or Result, got ${type}`, e);
        let result = expected;
        for (const arm of e.arms) {
          const local = new Map(env);
          if (arm.tag === '_' && cases.size > 0) {
            arity('_', arm.names.length, 0, arm);
            cases.clear();
          } else {
            const tag = shortName(arm.tag);
            const types = cases.get(tag);
            if (!types || !qualifies(arm.tag, type))
              fail('MATCH', `Unexpected or duplicate arm '${arm.tag}' for ${type}`, arm);
            cases.delete(tag);
            arity(arm.tag, arm.names.length, types.length, arm);
            for (const [i, name] of arm.names.entries()) {
              if (name !== '_') define(local, name, types[i]!, arm);
            }
          }
          result = this.expr(arm.body, local, result);
        }
        if (cases.size > 0) fail('MATCH', `Missing match arms for ${[...cases.keys()].join(', ')}`, e);
        return result!;
      }
      case 'block': {
        const local = new Map(env);
        this.lets(e.lets, local);
        return this.expr(e.value, local, expected);
      }
    }
  }

  private binary(e: Extract<Expr, { kind: 'binary' }>, env: Scope, expected?: Type): Type {
    if (['&&', '||'].includes(e.op)) {
      this.expr(e.left, env, 'Bool');
      return this.expr(e.right, env, 'Bool');
    }
    const arithmetic = ['+', '-', '*'].includes(e.op);
    const equality = ['==', '!='].includes(e.op);
    if (!arithmetic && !equality && !['<', '>', '<=', '>='].includes(e.op)) {
      fail('TYPE', `Unknown operator '${e.op}'`, e);
    }
    // Infer the other operand first when a literal needs context.
    const reverse =
      e.left.kind === 'literal' ||
      e.left.kind === 'list' ||
      (e.left.kind === 'name' && shortName(e.left.name) === 'None');
    const type = this.expr(reverse ? e.right : e.left, env, arithmetic ? expected : undefined);
    this.expr(reverse ? e.left : e.right, env, type);
    if (!equality) numeric(type, e);
    return arithmetic ? type : 'Bool';
  }

  private construct(name: string, args: Expr[], env: Scope, at: Position, expected?: Type): Type {
    const tag = shortName(name);
    if (
      constructors.includes(tag) &&
      (!name.includes('::') || name.startsWith('Option::') || name.startsWith('Result::'))
    ) {
      const base = tag === 'Some' || tag === 'None' ? 'Option' : 'Result';
      if (!qualifies(name, base)) fail('NAME', `Unknown constructor '${name}'`, at);
      arity(tag, args.length, tag === 'None' ? 0 : 1, at);
      if (expected?.startsWith(`${base}<`)) {
        const [arg] = variants(this.program, expected).get(tag)!;
        if (arg) this.expr(args[0]!, env, arg);
        return expected;
      }
      if (tag === 'Some') return `Option<${this.expr(args[0]!, env)}>`;
      fail('TYPE', `${tag} needs an expected ${base} type`, at);
    }
    const matches = this.program.enums.filter(
      (decl) => qualifies(name, decl.name) && decl.variants.some((item) => item.name === tag)
    );
    const decl = matches.find((item) => item.name === expected) ?? (matches.length === 1 ? matches[0] : undefined);
    if (!decl) fail('NAME', `Unknown or ambiguous name '${name}'`, at);
    const types = variants(this.program, decl.name).get(tag)!;
    arity(name, args.length, types.length, at);
    for (const [i, arg] of args.entries()) this.expr(arg, env, types[i]!);
    return decl.name;
  }

  private builtin(e: Call, args: Expr[], env: Scope, expected?: Type): Type {
    const name = e.name;
    if (name === 'emptySet' || name === 'emptyMap') {
      arity(name, args.length, 0, e);
      const kind = name.slice(5);
      if (!expected?.startsWith(`${kind}<`)) fail('TYPE', `${name} needs an expected ${kind} type`, e);
      return expected;
    }
    arity(name, args.length, name === 'size' ? 1 : name === 'put' ? 3 : 2, e);
    const update = ['append', 'add', 'put', 'remove'].includes(name);
    const type = this.expr(args[0]!, env, update ? expected : undefined);
    const [kind, [key, value]] = splitType(type);
    if (name === 'size' && ['List', 'String', 'Set', 'Map'].includes(kind)) return 'Nat';
    if (name === 'at' && kind === 'List') {
      this.expr(args[1]!, env, 'Nat');
      return `Option<${key}>`;
    }
    if (
      (kind === 'List' && ['append', 'contains'].includes(name)) ||
      (kind === 'Set' && ['add', 'contains', 'remove'].includes(name)) ||
      (kind === 'Map' && ['put', 'get', 'remove'].includes(name))
    ) {
      this.expr(args[1]!, env, key);
      if (name === 'contains') return 'Bool';
      if (name === 'get') return `Option<${value}>`;
      if (name === 'put') this.expr(args[2]!, env, value);
      return type;
    }
    fail('TYPE', `Cannot apply ${name} to ${type}`, e);
  }
}

function qualifies(name: string, type: Type): boolean {
  return !name.includes('::') || name === `${splitType(type)[0]}::${shortName(name)}`;
}

function numeric(type: Type, at: Position): void {
  if (type !== 'Nat' && type !== 'Int') fail('TYPE', `Expected Nat or Int, got ${type}`, at);
}

function define(env: Scope, name: string, type: Type, at: Position): void {
  if (env.has(name)) fail('DUPLICATE', `Duplicate binding '${name}'`, at);
  env.set(name, type);
}

function rejectCycles(graph: Map<Fn, Set<Fn>>): void {
  const visiting = new Set<Fn>();
  const done = new Set<Fn>();
  function visit(fn: Fn): void {
    if (done.has(fn)) return;
    if (visiting.has(fn)) fail('RECURSION', `Recursive call to '${fn.name}'`, fn);
    if (visiting.size > 256) fail('LIMIT', 'Call graph exceeds 256 levels', fn);
    visiting.add(fn);
    for (const callee of graph.get(fn)!) visit(callee);
    visiting.delete(fn);
    done.add(fn);
  }
  for (const fn of graph.keys()) visit(fn);
}
