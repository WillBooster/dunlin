import type { Action, Arm, Binding, Expr, Field, Fn, Machine, Named, Position, Program, Type } from './ast';
import { arity, byName, fail, shortName, splitType, variants } from './types';

type Scope = Map<string, Type>;
type Node<K extends Expr['kind']> = Extract<Expr, { kind: K }>;
const primitives = ['Bool', 'Nat', 'Int', 'String'];
const generics = ['List', 'Set', 'Map', 'Option', 'Result'];
const constructors = ['Some', 'None', 'Ok', 'Err'];
const receivers = new Map([
  ['size', ['List', 'String', 'Set', 'Map']],
  ['contains', ['List', 'Set']],
  ['at', ['List']],
  ['append', ['List']],
  ['get', ['Map']],
  ['put', ['Map']],
  ['add', ['Set']],
  ['remove', ['Set', 'Map']],
]);
const emptyTypes = new Map([
  ['emptySet', 'Set'],
  ['emptyMap', 'Map'],
]);
const reserved = new Set([...primitives, ...generics, ...constructors]);

export function check(program: Program): void {
  analyze(program);
}

export function analyze(program: Program): Map<Expr, Type> {
  return new Checker(program).run();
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
    for (const decl of enums) this.checkEnum(decl);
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

  private checkEnum(decl: Program['enums'][number]): void {
    if (decl.variants.length === 0) fail('TYPE', 'An enum must have at least one variant', decl, 'data');
    for (const variant of byName(decl.variants).values()) {
      if (variant.name === '_') fail('NAME', 'The wildcard cannot be a variant name', variant, 'data.match');
      for (const type of variant.types) this.validate(type, variant);
    }
  }

  private machine(machine: Machine): void {
    const state = this.fields(machine.state);
    this.bind(machine.init, state, new Map(), true, machine);
    byName<Named>([...machine.actions, ...machine.views]);
    for (const action of machine.actions) {
      const env = this.fields(action.params, state);
      for (const clause of action.clauses) {
        if (clause.kind === 'requires') this.expr(clause.value, env, 'Bool');
        else this.local(clause, env);
      }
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
      fail('TYPE', `Unknown type '${name}'`, at, args.length > 0 ? 'collections' : 'types');
    }
    arity(
      name,
      args.length,
      ['Map', 'Result'].includes(name) ? 2 : generics.includes(name) ? 1 : 0,
      at,
      typeTopic(name)
    );
    for (const arg of args) this.validate(arg, at, depth + 1);
  }

  private bind(
    bindings: Binding[],
    fields: Scope,
    env: Scope,
    all: boolean,
    at: Action | Machine | Node<'record'>
  ): void {
    const topic = 'kind' in at ? 'data' : 'updates' in at ? 'machines.next' : 'machines';
    const present = byName(bindings);
    for (const item of bindings) {
      const type = fields.get(item.name);
      if (!type) fail('NAME', `Unknown field '${item.name}'`, item, topic);
      this.expr(item.value, env, type);
    }
    if (all) {
      for (const name of fields.keys()) {
        if (!present.has(name)) fail('TYPE', `Missing field '${name}'`, at, topic);
      }
    }
  }

  private local(item: Binding, env: Scope): void {
    if (item.type) this.validate(item.type, item);
    define(env, item.name, this.expr(item.value, env, item.type), item);
  }

  private expr(e: Expr, env: Scope, expected?: Type): Type {
    if (++this.depth > 256) fail('LIMIT', 'Expression nesting exceeds 256 levels', e);
    const type = this.infer(e, env, expected);
    this.depth--;
    if (expected && type !== expected) {
      fail('TYPE', `Expected ${expected}, got ${type}`, e, typeTopic(type, expected));
    }
    const prior = this.types.get(e);
    if (prior && type !== prior) fail('TYPE', `Shared expression has conflicting types ${prior} and ${type}`, e);
    this.types.set(e, type);
    return type;
  }

  private infer(e: Expr, env: Scope, expected?: Type): Type {
    switch (e.kind) {
      case 'literal': {
        return this.literal(e, expected);
      }
      case 'name': {
        return env.get(e.name) ?? this.construct(e.name, [], env, e, expected);
      }
      case 'unary': {
        return this.unary(e, env);
      }
      case 'binary': {
        return this.binary(e, env, expected);
      }
      case 'call': {
        return this.call(e, env, expected);
      }
      case 'field': {
        return this.field(e, env);
      }
      case 'record': {
        return this.record(e, env, expected);
      }
      case 'list': {
        return this.list(e, env, expected);
      }
      case 'if': {
        this.expr(e.condition, env, 'Bool');
        const type = this.expr(e.then, env, expected);
        return this.expr(e.else, env, type);
      }
      case 'match': {
        return this.match(e, env, expected);
      }
      case 'block': {
        const local = new Map(env);
        for (const item of e.lets) this.local(item, local);
        return this.expr(e.value, local, expected);
      }
    }
  }

  private literal(e: Node<'literal'>, expected?: Type): Type {
    if (typeof e.value === 'boolean') return 'Bool';
    if (typeof e.value === 'string') return 'String';
    return expected === 'Int' || e.value < 0n ? 'Int' : 'Nat';
  }

  private unary(e: Node<'unary'>, env: Scope): Type {
    if (e.op === '!') return this.expr(e.value, env, 'Bool');
    if (e.op !== '-') fail('TYPE', `Unknown operator '${e.op}'`, e);
    numeric(this.expr(e.value, env), e);
    return 'Int';
  }

  private call(e: Node<'call'>, env: Scope, expected?: Type): Type {
    const args = e.receiver ? [e.receiver, ...e.args] : e.args;
    if (callsBuiltin(e, this.functions)) return this.builtin(e, args, env, expected);
    const fn = this.functions.get(e.name);
    if (fn) {
      if (this.current) this.calls.get(this.current)!.add(fn);
      arity(fn.name, args.length, fn.params.length, e);
      for (const [i, arg] of args.entries()) this.expr(arg, env, fn.params[i]!.type);
      return fn.result;
    }
    if (e.receiver) {
      const base = this.expr(e.receiver, env);
      fail('NAME', `Unknown method '${e.name}'`, e, typeTopic(base));
    }
    return this.construct(e.name, args, env, e, expected);
  }

  private field(e: Node<'field'>, env: Scope): Type {
    const base = this.expr(e.base, env);
    const field = this.structs.get(base)?.fields.find((item) => item.name === e.name);
    if (!field) fail('NAME', `Unknown field '${e.name}' on ${base}`, e, typeTopic(base));
    return field.type;
  }

  private record(e: Node<'record'>, env: Scope, expected?: Type): Type {
    const name = e.name || (e.base ? this.expr(e.base, env) : expected);
    const decl = name && this.structs.get(name);
    if (!decl) fail('TYPE', `Unknown struct '${name ?? ''}'`, e, 'data');
    if (e.name && e.base) this.expr(e.base, env, e.name);
    this.bind(e.fields, this.fields(decl.fields), env, !e.base, e);
    return decl.name;
  }

  private list(e: Node<'list'>, env: Scope, expected?: Type): Type {
    let element = expected?.startsWith('List<') ? splitType(expected)[1][0] : undefined;
    for (const item of e.items) element = this.expr(item, env, element);
    if (!element) fail('TYPE', 'An empty list needs an expected List type', e, 'collections');
    return `List<${element}>`;
  }

  private match(e: Node<'match'>, env: Scope, expected?: Type): Type {
    const type = this.expr(e.value, env);
    const remaining = variants(this.program, type);
    if (remaining.size === 0 || e.arms.length === 0) {
      fail('MATCH', `Expected match arms for an enum, Option or Result, got ${type}`, e);
    }
    let result = expected;
    for (const arm of e.arms) {
      const local = new Map(env);
      bindPattern(arm, type, remaining, local);
      result = this.expr(arm.body, local, result);
    }
    if (remaining.size > 0) fail('MATCH', `Missing match arms for ${[...remaining.keys()].join(', ')}`, e);
    return result!;
  }

  private binary(e: Node<'binary'>, env: Scope, expected?: Type): Type {
    if (['&&', '||'].includes(e.op)) {
      this.expr(e.left, env, 'Bool');
      return this.expr(e.right, env, 'Bool');
    }
    const arithmetic = ['+', '-', '*'].includes(e.op);
    const equality = ['==', '!='].includes(e.op);
    if (!arithmetic && !equality && !['<', '>', '<=', '>='].includes(e.op)) {
      fail('TYPE', `Unknown operator '${e.op}'`, e);
    }
    const reverse =
      e.left.kind === 'literal' ||
      e.left.kind === 'list' ||
      (e.left.kind === 'name' && shortName(e.left.name) === 'None');
    const type = this.expr(reverse ? e.right : e.left, env, arithmetic ? expected : undefined);
    this.expr(reverse ? e.left : e.right, env, type);
    if (!equality) numeric(type, e);
    return arithmetic ? type : 'Bool';
  }

  private construct(name: string, args: Expr[], env: Scope, at: Node<'call' | 'name'>, expected?: Type): Type {
    const tag = shortName(name);
    if (constructors.includes(tag) && (qualifies(name, 'Option') || qualifies(name, 'Result'))) {
      return this.genericConstructor(name, tag, args, env, at, expected);
    }
    const matches = this.program.enums.filter(
      (decl) => qualifies(name, decl.name) && decl.variants.some((item) => item.name === tag)
    );
    const decl = matches.find((item) => item.name === expected) ?? (matches.length === 1 ? matches[0] : undefined);
    if (!decl) {
      const topic = matches.length > 0 ? 'data' : this.unresolvedTopic(at);
      fail('NAME', `Unknown or ambiguous name '${name}'`, at, topic);
    }
    const types = variants(this.program, decl.name).get(tag)!;
    arity(name, args.length, types.length, at, 'data');
    for (const [i, arg] of args.entries()) this.expr(arg, env, types[i]!);
    return decl.name;
  }

  private unresolvedTopic(at: Node<'call' | 'name'>): string {
    if (at.name.includes('::')) {
      const owner = at.name.split('::')[0]!;
      if (reserved.has(owner) || this.structs.has(owner) || this.enums.has(owner)) return typeTopic(owner);
      return at.kind === 'call' ? 'collections' : 'data';
    }
    if (at.kind === 'call') return 'functions';
    return this.current ? 'syntax.names' : 'machines';
  }

  private genericConstructor(name: string, tag: string, args: Expr[], env: Scope, at: Position, expected?: Type): Type {
    const base = tag === 'Some' || tag === 'None' ? 'Option' : 'Result';
    if (!qualifies(name, base)) fail('NAME', `Unknown constructor '${name}'`, at, 'data');
    arity(tag, args.length, tag === 'None' ? 0 : 1, at, 'data');
    if (expected?.startsWith(`${base}<`)) {
      const [arg] = variants(this.program, expected).get(tag)!;
      if (arg) this.expr(args[0]!, env, arg);
      return expected;
    }
    if (tag === 'Some') return `Option<${this.expr(args[0]!, env)}>`;
    fail('TYPE', `${tag} needs an expected ${base} type`, at, 'data');
  }

  private builtin(e: Node<'call'>, args: Expr[], env: Scope, expected?: Type): Type {
    const { name } = e;
    const empty = emptyTypes.get(name);
    if (empty) return emptyCollection(e, empty, expected);
    const params = name === 'size' ? 0 : name === 'put' ? 2 : 1;
    arity(name, e.args.length, e.receiver ? params : params + 1, e, 'collections');
    const update = ['append', 'add', 'put', 'remove'].includes(name);
    const type = this.expr(args[0]!, env, update ? expected : undefined);
    const [kind, [key, value]] = splitType(type);
    if (!receivers.get(name)?.includes(kind)) fail('TYPE', `Cannot apply ${name} to ${type}`, e, 'collections');
    if (name === 'size') return 'Nat';
    this.expr(args[1]!, env, name === 'at' ? 'Nat' : key);
    if (name === 'at') return `Option<${key}>`;
    if (name === 'get') return `Option<${value}>`;
    if (name === 'contains') return 'Bool';
    if (name === 'put') this.expr(args[2]!, env, value);
    return type;
  }
}

export function callsBuiltin(call: Node<'call'>, functions: Map<string, Fn>): boolean {
  const builtin = receivers.has(call.name) || emptyTypes.has(call.name);
  return builtin && (call.receiver !== undefined || !functions.has(call.name));
}

function typeTopic(...types: Type[]): string {
  const names = types.map((type) => splitType(type)[0]);
  if (names.every((name) => name === 'Nat' || name === 'Int')) return 'types.numeric';
  const compound = names.filter((name) => !primitives.includes(name));
  if (compound.some((name) => !['List', 'Map', 'Set'].includes(name))) return 'data';
  return compound.length > 0 ? 'collections' : 'types';
}

function emptyCollection(e: Node<'call'>, type: string, expected?: Type): Type {
  if (e.receiver) fail('ARITY', `Call ${e.name}() without a receiver`, e, 'collections');
  arity(e.name, e.args.length, 0, e, 'collections');
  if (!expected?.startsWith(`${type}<`)) fail('TYPE', `${e.name} needs an expected ${type} type`, e, 'collections');
  return expected;
}

function bindPattern(arm: Arm, type: Type, remaining: Map<string, Type[]>, env: Scope): void {
  if (arm.tag === '_' && remaining.size > 0) {
    arity('_', arm.names.length, 0, arm, 'data.match');
    remaining.clear();
    return;
  }
  const tag = shortName(arm.tag);
  const types = remaining.get(tag);
  if (!types || !qualifies(arm.tag, type)) fail('MATCH', `Unexpected or duplicate arm '${arm.tag}' for ${type}`, arm);
  remaining.delete(tag);
  arity(arm.tag, arm.names.length, types.length, arm, 'data.match');
  for (const [i, name] of arm.names.entries()) {
    if (name !== '_') define(env, name, types[i]!, arm);
  }
}

function qualifies(name: string, type: Type): boolean {
  return !name.includes('::') || name === `${splitType(type)[0]}::${shortName(name)}`;
}

function numeric(type: Type, at: Position): void {
  if (type !== 'Nat' && type !== 'Int') fail('TYPE', `Expected Nat or Int, got ${type}`, at, typeTopic(type));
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
