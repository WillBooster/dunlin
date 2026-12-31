import { isDeepStrictEqual as equal } from 'node:util';

import { type Dialect, DunlinError, type Program } from '../../src/ast';
import { type Fields, Runtime, type Value } from '../../src/runtime';
import { functionProblems } from './functionProblems';
import { machineProblems } from './machineProblems';
import { editStarter } from './starters';

export interface Task {
  id: string;
  group: string;
  holdout: boolean;
  prompt: (dialect: Dialect) => string;
  grade: (p: Program, r: Runtime) => boolean;
}

export interface FunctionProblem {
  id: string;
  group: 'functions' | 'data' | 'contracts' | 'edits';
  signature: string;
  description: string;
  examples: [args: Value[], result: Value][];
  rejected?: Value[][];
}

type Scalar = bigint | boolean | string;
// State columns follow initial's key order. Omitted output means rejection.
type Transition =
  | [action: string, args: Scalar[]]
  | [action: string, args: Scalar[], state: Scalar[], view: Scalar, terminal?: boolean];

export interface MachineProblem {
  id: string;
  group: 'machines' | 'scenarios' | 'edits';
  name: string;
  initial: Record<string, Scalar>;
  actions: string[];
  view: string;
  initialView: Scalar;
  description: string;
  invalid: Scalar[][];
  trace: Transition[];
  alternative?: Transition[];
}

const holdouts = new Set([
  'billing',
  'overlap',
  'cache',
  'route',
  'transfer',
  'remainder',
  'race',
  'vault',
  'auction',
  'greenhouse',
  'stock',
  'wallet',
]);

export const tasks: Task[] = [...functionProblems, ...machineProblems].map((problem) => ({
  id: problem.id,
  group: problem.group,
  holdout: holdouts.has(problem.id),
  prompt: (dialect) => {
    const spec = 'signature' in problem ? functionPrompt(problem) : machinePrompt(problem);
    if (problem.group !== 'edits') return spec;
    return `Fix the following program and return the entire corrected source. ${spec}\n\n${editStarter(problem.id, dialect)}`;
  },
  grade: (p, r) => {
    if ([...p.functions, ...p.machines].filter((item) => item.pub).length !== 1) return false;
    try {
      return 'signature' in problem ? gradeFunction(problem, p, r) : gradeMachine(problem, p, r);
    } catch (error) {
      if (error instanceof DunlinError) return false;
      throw error;
    }
  },
}));

function functionPrompt(problem: FunctionProblem): string {
  const contract = problem.rejected
    ? ' Write requires for exactly the allowed inputs and ensures specifying the exact result. Use only Bool, Nat, Int, their operators, if, local bindings and result so the postcondition can be proved symbolically.'
    : '';
  return `Implement one public function with signature ${problem.signature}. ${problem.description}${contract}`;
}

function machinePrompt(problem: MachineProblem): string {
  const state = Object.entries(problem.initial).map(
    ([key, value]) => `${key}: ${scalarType(value)} = ${typeof value === 'string' ? JSON.stringify(value) : value}`
  );
  return [
    `Implement one public machine ${problem.name} with exactly these fields and initial values (${state.join(', ')}).`,
    `Actions are ${problem.actions.join(', ')}. Provide one public view ${problem.view}.`,
    'Use requires to reject disallowed actions. Preserve unspecified fields. Include a named invariant and a terminal condition.',
    problem.description,
  ].join(' ');
}

function gradeFunction(problem: FunctionProblem, p: Program, r: Runtime): boolean {
  const fn = p.functions.find((item) => item.pub);
  if (!fn || signature(fn) !== problem.signature) return false;
  if (['point', 'route', 'mirror'].includes(problem.id)) {
    const point = p.structs.find((item) => item.name === 'Point');
    if (
      !point?.pub ||
      !equal(point.fields.map((field) => `${field.name}: ${field.type}`).toSorted(), ['x: Int', 'y: Int'])
    )
      return false;
  }
  if (problem.id === 'parcel' || problem.id === 'route') {
    const parcel = problem.id === 'parcel';
    const decl = p.enums.find((item) => item.name === (parcel ? 'Parcel' : 'Move'));
    const expected = parcel ? ['Box(Nat)', 'Letter()', 'Tube(Nat,Nat)'] : ['East(Int)', 'North(Int)', 'Origin()'];
    if (!decl?.pub || !equal(decl.variants.map((v) => `${v.name}(${v.types.join(',')})`).toSorted(), expected))
      return false;
  }
  for (const [args, result] of problem.examples) {
    if (!equal(r.call(fn.name, args), result)) return false;
  }
  if (!problem.rejected) return true;
  if (fn.requires.length === 0 || fn.ensures.length === 0) return false;
  for (const args of problem.rejected) {
    if (!failsWith('PRECONDITION', () => r.call(fn.name, args))) return false;
  }
  // A proof of a weak postcondition can succeed. Probe it independently of the body.
  for (const [args, result] of problem.examples) {
    if (typeof result !== 'bigint') throw new Error('Expected a numeric contract');
    const wrong = [result + 1n, result === 0n ? 2n : result - 1n, 0n];
    for (const value of wrong) {
      if (value === result) continue;
      const body = { kind: 'literal' as const, line: fn.line, column: fn.column, value };
      const functions = p.functions.map((item) => (item === fn ? { ...fn, body } : item));
      const mutant = new Runtime({ ...p, functions });
      if (!failsWith('POSTCONDITION', () => mutant.call(fn.name, args))) return false;
    }
  }
  return true;
}

function gradeMachine(problem: MachineProblem, p: Program, r: Runtime): boolean {
  const m = p.machines.find((item) => item.pub);
  if (!m || m.name !== problem.name || m.invariants.length === 0 || !m.terminal) return false;
  const fields = Object.keys(problem.initial);
  if (
    m.state.length !== fields.length ||
    m.state.some((field) => !fields.includes(field.name) || scalarType(problem.initial[field.name]!) !== field.type)
  )
    return false;
  if (!equal(m.actions.map(signature).toSorted(), [...problem.actions].toSorted())) return false;
  const view = m.views[0];
  if (!view?.pub || m.views.length !== 1 || signature(view) !== problem.view) return false;
  const state = (values: Scalar[]): Fields => Object.fromEntries(fields.map((key, i) => [key, values[i]!]));
  for (const invalid of problem.invalid) {
    if (!failsWith('INVARIANT', () => r.terminal(m.name, state(invalid)))) return false;
  }
  for (const trace of [problem.trace, problem.alternative]) {
    if (!trace) continue;
    let current = r.init(m.name);
    if (
      !equal(current, problem.initial) ||
      r.terminal(m.name, current) ||
      r.view(m.name, current, view.name, []) !== problem.initialView
    )
      return false;
    for (const [action, args, expected, output, done = false] of trace) {
      const next = r.step(m.name, current, action, args);
      if (!expected) {
        if (next !== undefined) return false;
        continue;
      }
      if (
        !next ||
        !equal(next, state(expected)) ||
        r.terminal(m.name, next) !== done ||
        r.view(m.name, next, view.name, []) !== output
      )
        return false;
      current = next;
    }
  }
  return true;
}

function signature(item: { name: string; params: { name: string; type: string }[]; result?: string }): string {
  const params = item.params.map((param) => `${param.name}: ${param.type}`).join(', ');
  return `${item.name}(${params})${item.result ? `: ${item.result}` : ''}`;
}

function scalarType(value: Scalar): string {
  if (typeof value === 'bigint') return 'Nat';
  return typeof value === 'boolean' ? 'Bool' : 'String';
}

function failsWith(code: string, run: () => unknown): boolean {
  try {
    run();
    return false;
  } catch (error) {
    return error instanceof DunlinError && error.code === code;
  }
}
