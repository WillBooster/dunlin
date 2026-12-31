import type { Expr, Fn, Program, Type } from './ast';
import { analyze } from './check';

export interface Proof {
  target: string;
  status: 'PROVED' | 'COUNTEREXAMPLE' | 'VACUOUS' | 'UNKNOWN';
  reason?: string;
}

export function prove(program: Program): Proof[] {
  const types = analyze(program);
  return program.functions
    .filter((f) => f.pub && f.ensures.length > 0)
    .map((fn) => {
      try {
        return proveOne(fn, types);
      } catch (error) {
        return { target: fn.name, status: 'UNKNOWN', reason: error instanceof Error ? error.message : String(error) };
      }
    });
}

function proveOne(fn: Fn, types: Map<Expr, Type>): Proof {
  const model = new Formula(types);
  const env = new Map<string, string>();
  if (!['Nat', 'Int', 'Bool'].includes(fn.result)) throw new Error('Expected a scalar result');
  for (const [i, param] of fn.params.entries()) {
    const variable = 'p' + i;
    env.set(param.name, variable);
    model.commands.push(`(declare-const ${variable} ${sort(param.type)})`);
    if (param.type === 'Nat') model.commands.push(`(assert (>= ${variable} 0))`);
  }
  let guard = 'true';
  for (const expr of fn.requires) {
    const test = model.translate(expr, env, guard);
    guard = model.define('Bool', `(and ${guard} ${test})`);
  }
  const value = model.translate(fn.body, env, guard);
  env.set('result', value);
  for (const post of fn.ensures) {
    const claim = model.translate(post, env, guard);
    model.bad.push(`(and ${guard} (not ${claim}))`);
  }
  return solve(
    fn.name,
    `(set-option :timeout 2000)
${model.commands.join('\n')}
(push)
(assert ${guard})
(check-sat)
(pop)
(assert (or ${model.bad.join(' ')}))
(check-sat)
`
  );
}

function solve(target: string, input: string): Proof {
  const response = Bun.spawnSync(['z3', '-in', '-smt2'], {
    stdin: Buffer.from(input),
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 6000,
  });
  const result = response.stdout.toString().trim();
  if (response.exitCode === 0) {
    if (result === 'sat\nunsat') return { target, status: 'PROVED' };
    if (['sat\nsat', 'unsat\nsat'].includes(result)) return { target, status: 'COUNTEREXAMPLE' };
    if (result === 'unsat\nunsat') return { target, status: 'VACUOUS' };
  }
  return { target, status: 'UNKNOWN', reason: response.stderr.toString() || result || 'Z3 did not return a decision' };
}

const operators = new Map(
  Object.entries({
    '+': '+',
    '-': '-',
    '*': '*',
    '==': '=',
    '!=': 'distinct',
    '<': '<',
    '>': '>',
    '<=': '<=',
    '>=': '>=',
    '&&': 'and',
    '||': 'or',
  })
);

class Formula {
  readonly commands: string[] = [];
  readonly bad: string[] = [];
  constructor(private readonly types: Map<Expr, Type>) {}

  translate(e: Expr, env: Map<string, string>, path: string): string {
    const type = this.types.get(e);
    const smt = sort(type);
    switch (e.kind) {
      case 'literal': {
        return String(e.value);
      }
      case 'name': {
        const id = env.get(e.name);
        if (!id) throw new Error('Unknown binding');
        return id;
      }
      case 'block': {
        const local = new Map(env);
        for (const binding of e.lets) local.set(binding.name, this.translate(binding.value, local, path));
        return this.translate(e.value, local, path);
      }
      case 'if': {
        const test = this.translate(e.condition, env, path);
        const yes = this.translate(e.then, env, this.define('Bool', `(and ${path} ${test})`));
        const no = this.translate(e.else, env, this.define('Bool', `(and ${path} (not ${test}))`));
        return this.define(smt, `(ite ${test} ${yes} ${no})`);
      }
      case 'unary': {
        const operand = this.translate(e.value, env, path);
        return this.define(smt, `(${e.op === '!' ? 'not' : '-'} ${operand})`);
      }
      case 'binary': {
        return this.binary(e, env, path);
      }
      default: {
        throw new Error('Unsupported expression: ' + e.kind);
      }
    }
  }

  private binary(e: Extract<Expr, { kind: 'binary' }>, env: Map<string, string>, path: string): string {
    const op = operators.get(e.op);
    if (!op) throw new Error('Unsupported operation');
    const type = this.types.get(e);
    const a = this.translate(e.left, env, path);
    let rightPath = path;
    if (op === 'and') rightPath = this.define('Bool', `(and ${path} ${a})`);
    if (op === 'or') rightPath = this.define('Bool', `(and ${path} (not ${a}))`);
    const b = this.translate(e.right, env, rightPath);
    if (op === '-' && type === 'Nat') this.bad.push(`(and ${path} (< ${a} ${b}))`);
    return this.define(sort(type), `(${op} ${a} ${b})`);
  }

  define(type: string, value: string): string {
    const id = 't' + this.commands.length;
    this.commands.push(`(define-fun ${id} () ${type} ${value})`);
    return id;
  }
}

function sort(type?: string): string {
  if (type === 'Bool') return type;
  if (type === 'Nat' || type === 'Int') return 'Int';
  throw new Error('Proofs require Nat, Int or Bool');
}
