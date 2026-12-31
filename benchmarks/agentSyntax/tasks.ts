import { isDeepStrictEqual as equal } from 'node:util';

import { type Dialect, DunlinError, type Field, type Fn, type Program } from '../../src/ast';
import { type Fields, Runtime, type Value } from '../../src/runtime';
import { functionProblems } from './functionProblems';
import { machineProblems } from './machineProblems';
import { editStarter } from './starters';

export interface Task {
  id: string;
  group: string;
  topic: 'functions' | 'data' | 'machines' | 'contracts' | 'edits';
  holdout: boolean;
  prompt: (dialect: Dialect) => string;
  nativePrompt: (dialect?: 'next' | 'inline') => string;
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
  topic: problem.group === 'scenarios' ? 'machines' : problem.group,
  holdout: holdouts.has(problem.id),
  prompt: (dialect) => taskPrompt(problem, dialect),
  nativePrompt: (dialect = 'next') => taskPrompt(problem, dialect, nativeSignature),
  grade: grader(problem),
}));

export function grader(problem: FunctionProblem | MachineProblem): Task['grade'] {
  return (p, r) => {
    if ([...p.functions, ...p.machines].filter((item) => item.pub).length !== 1) return false;
    try {
      return 'signature' in problem ? gradeFunction(problem, p, r) : gradeMachine(problem, p, r);
    } catch (error) {
      if (error instanceof DunlinError) return false;
      throw error;
    }
  };
}

function taskPrompt(
  problem: FunctionProblem | MachineProblem,
  dialect: Dialect,
  formatSignature: (signature: string) => string = (signature) => signature
): string {
  const spec =
    'signature' in problem
      ? functionPrompt(problem, formatSignature(problem.signature))
      : machinePrompt(problem, formatSignature(problem.view));
  if (problem.group !== 'edits') return spec;
  return `Fix the following program and return the entire corrected source. ${spec}\n\n${editStarter(problem.id, dialect)}`;
}

function nativeSignature(signature: string): string {
  return signature.replace('): ', ') -> ');
}

function functionPrompt(problem: FunctionProblem, signature: string): string {
  const contract = problem.rejected
    ? ' Write requires for exactly the allowed inputs and ensures specifying the exact result. Use only Bool, Nat, Int, their operators, if, local bindings and result so the postcondition can be proved symbolically.'
    : '';
  return `Implement one public function with signature ${signature}. ${problem.description}${contract}`;
}

function machinePrompt(problem: MachineProblem, view: string): string {
  const state = Object.entries(problem.initial).map(
    ([key, value]) => `${key}: ${scalarType(value)} = ${typeof value === 'string' ? JSON.stringify(value) : value}`
  );
  return `Implement one public machine ${problem.name} with exactly these fields and initial values (${state.join(', ')}). Actions are ${problem.actions.join(', ')}. Provide one public view ${view}. Use requires to reject disallowed actions. Preserve unspecified fields. Include a named invariant and a terminal condition. ${problem.description}`;
}

function gradeFunction(problem: FunctionProblem, program: Program, runtime: Runtime): boolean {
  const fn = program.functions.find((item) => item.pub);
  if (!fn || signature(fn) !== problem.signature || !matchesDataDeclarations(problem.id, program)) return false;
  for (const [args, result] of problem.examples) {
    if (!equal(runtime.call(fn.name, args), result)) return false;
  }
  if (!problem.rejected) return true;
  if (fn.requires.length === 0 || fn.ensures.length === 0) return false;
  for (const args of problem.rejected) {
    if (!failsWith('PRECONDITION', () => runtime.call(fn.name, args))) return false;
  }
  return problem.examples.every(([args, result]) => rejectsWrongResults(program, fn, args, result));
}

function matchesDataDeclarations(id: string, program: Program): boolean {
  if (id === 'timesheet') return hasStruct(program, 'Shift', ['hours: Nat', 'paid: Bool']);
  if (['point', 'route', 'mirror'].includes(id) && !hasStruct(program, 'Point', ['x: Int', 'y: Int'])) return false;
  if (id !== 'parcel' && id !== 'route') return true;
  const name = id === 'parcel' ? 'Parcel' : 'Move';
  const decl = program.enums.find((item) => item.name === name);
  if (!decl?.pub) return false;
  const expected =
    id === 'parcel' ? ['Box(Nat)', 'Letter()', 'Tube(Nat,Nat)'] : ['East(Int)', 'North(Int)', 'Origin()'];
  return equal(decl.variants.map((v) => `${v.name}(${v.types.join(',')})`).toSorted(), expected);
}

function hasStruct(program: Program, name: string, expected: string[]): boolean {
  const struct = program.structs.find((item) => item.name === name);
  return !!struct?.pub && equal(struct.fields.map((field) => `${field.name}: ${field.type}`).toSorted(), expected);
}

function rejectsWrongResults(program: Program, fn: Fn, args: Value[], result: Value): boolean {
  if (typeof result !== 'bigint') throw new Error('Expected a numeric contract');
  const wrong = [result + 1n, result === 0n ? 2n : result - 1n, 0n];
  for (const value of wrong) {
    if (value === result) continue;
    const body = { kind: 'literal' as const, line: fn.line, column: fn.column, value };
    const functions = program.functions.map((item) => (item === fn ? { ...fn, body } : item));
    const mutant = new Runtime({ ...program, functions });
    if (!failsWith('POSTCONDITION', () => mutant.call(fn.name, args))) return false;
  }
  return true;
}

function gradeMachine(problem: MachineProblem, program: Program, runtime: Runtime): boolean {
  const machine = program.machines.find((item) => item.pub);
  if (!machine || machine.name !== problem.name || machine.invariants.length === 0 || !machine.terminal) return false;
  if (!matchesStateFields(problem, machine.state)) return false;
  if (!equal(machine.actions.map(signature).toSorted(), problem.actions.toSorted())) return false;
  const publicViews = machine.views.filter((view) => view.pub);
  const view = publicViews[0];
  if (!view || publicViews.length !== 1 || signature(view) !== problem.view) return false;
  for (const invalid of problem.invalid) {
    if (!failsWith('INVARIANT', () => runtime.terminal(problem.name, stateFromColumns(problem, invalid)))) return false;
  }
  if (!gradeTrace(problem, runtime, view.name, problem.trace)) return false;
  return !problem.alternative || gradeTrace(problem, runtime, view.name, problem.alternative);
}

function matchesStateFields(problem: MachineProblem, fields: Field[]): boolean {
  const names = Object.keys(problem.initial);
  return (
    names.length === fields.length &&
    fields.every((field) => names.includes(field.name) && scalarType(problem.initial[field.name]!) === field.type)
  );
}

function gradeTrace(problem: MachineProblem, runtime: Runtime, view: string, trace: Transition[]): boolean {
  const { name } = problem;
  let current = runtime.init(name);
  if (!equal(current, problem.initial) || runtime.terminal(name, current)) return false;
  if (runtime.view(name, current, view, []) !== problem.initialView) return false;
  for (const [action, args, expected, output, done = false] of trace) {
    const next = runtime.step(name, current, action, args);
    if (!expected) {
      if (next !== undefined) return false;
      continue;
    }
    if (!next || !equal(next, stateFromColumns(problem, expected))) return false;
    if (runtime.terminal(name, next) !== done || runtime.view(name, next, view, []) !== output) return false;
    current = next;
  }
  return true;
}

function stateFromColumns(problem: MachineProblem, values: Scalar[]): Fields {
  return Object.fromEntries(Object.keys(problem.initial).map((key, i) => [key, values[i]!]));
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
