import { DunlinError, type Machine, type Program } from './ast';
import { type Fields, Runtime, type Value } from './runtime';
import { arity, byName, fail } from './types';
import { Validator } from './values';

export interface Input {
  action: string;
  args: Value[];
}

export type Exploration =
  | { status: 'EXHAUSTIVE'; states: number }
  | { status: 'LIMIT' | 'VIOLATION'; states: number; reason: string; trace: Input[] };

interface Node {
  state: Fields;
  via?: { parent: Node; input: Input };
}

const maxStates = 100_000;
const maxAttempts = 100_000;

// Exhaustiveness and deadlocks are relative to these concrete action calls.
export function explore(program: Program, machine: string, inputs: Input[], budget = 10_000): Exploration {
  const runtime = new Runtime(program);
  const decl = program.machines.find((item) => item.pub && item.name === machine);
  if (!decl) fail('NAME', `Unknown public machine '${machine}'`, { line: 1, column: 1 });
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > maxStates) {
    fail('BUDGET', `State budget must be an integer from 1 to ${maxStates}`, decl);
  }

  const keys = new StateKeys();
  const seen = new Set<string>();
  const queue: Node[] = [];
  let attempts = 0;
  let current: Node | undefined;
  let attempted: Input | undefined;
  try {
    validateInputs(program, decl, inputs);
    const initial = runtime.init(machine);
    seen.add(keys.fields(initial));
    queue.push({ state: initial });
    for (let head = 0; head < queue.length; head++) {
      current = queue[head]!;
      attempted = undefined;
      if (runtime.terminal(machine, current.state)) continue;
      let enabled = false;
      for (const input of inputs) {
        attempted = undefined;
        if (++attempts > maxAttempts) fail('LIMIT', 'Transition budget exhausted', decl);
        keys.input(input);
        attempted = input;
        const state = runtime.step(machine, current.state, input.action, input.args);
        if (state === undefined) continue;
        enabled = true;
        const key = keys.fields(state);
        if (seen.has(key)) continue;
        if (seen.size >= budget) fail('LIMIT', 'State budget exhausted', decl);
        seen.add(key);
        queue.push({ state, via: { parent: current, input } });
      }
      if (!enabled) {
        return { status: 'VIOLATION', reason: 'DEADLOCK', states: seen.size, trace: path(current) };
      }
    }
    return { status: 'EXHAUSTIVE', states: seen.size };
  } catch (error) {
    if (!(error instanceof DunlinError)) throw error;
    if (['TYPE', 'ARITY', 'NAME'].includes(error.code)) throw error;
    const status = error.code === 'LIMIT' ? 'LIMIT' : 'VIOLATION';
    const trace = path(current);
    if (attempted) trace.push(attempted);
    return { status, reason: status === 'LIMIT' ? error.message : error.code, states: seen.size, trace };
  }
}

function validateInputs(program: Program, machine: Machine, inputs: Input[]): void {
  if (!Array.isArray(inputs)) fail('TYPE', 'Expected an array of inputs', machine);
  const validator = new Validator(program);
  const actions = byName(machine.actions);
  for (const input of inputs) {
    validator.spend(machine, 1);
    if (!input || typeof input.action !== 'string' || !Array.isArray(input.args)) {
      fail('TYPE', 'Each input needs an action name and an argument array', machine);
    }
    const action = actions.get(input.action);
    if (!action) fail('NAME', `Unknown action '${input.action}'`, machine);
    arity(action.name, input.args.length, action.params.length, action);
    for (const [i, param] of action.params.entries()) validator.value(input.args[i]!, param.type, param);
  }
}

function path(node?: Node): Input[] {
  const trace: Input[] = [];
  while (node?.via) {
    trace.push(node.via.input);
    node = node.via.parent;
  }
  return trace.toReversed();
}

// Each key is a typed, self-delimiting sequence. Only unordered values are sorted.
// Charge nested encodings and duplicate states too, bounding both work and storage.
class StateKeys {
  private remaining = 8_000_000;

  input(input: Input): void {
    // Count repeated arguments, which can occur many times in the returned trace.
    this.charge(input.action);
    this.value(input.args);
  }

  fields(fields: Fields): string {
    const entries = Object.keys(fields)
      .toSorted()
      .map((key) => this.charge(key) + '=' + this.value(fields[key]!));
    return this.charge('{' + entries.join('') + '}');
  }

  private value(value: Value): string {
    if (typeof value === 'boolean') return this.charge(value ? 'T' : 'F');
    if (typeof value === 'bigint') return this.charge('I' + value.toString(16) + ';');
    if (typeof value === 'string') return this.charge('S' + value.length + ':' + value);
    if (Array.isArray(value)) return this.charge('[' + value.map((item) => this.value(item)).join('') + ']');
    if ('struct' in value) return this.charge('R' + value.struct + this.fields(value.fields));
    if ('tag' in value) return this.charge('V' + value.tag + this.value(value.args));
    if ('set' in value)
      return this.charge(
        'U[' +
          value.set
            .map((item) => this.value(item))
            .toSorted()
            .join('') +
          ']'
      );
    return this.charge(
      'M[' +
        value.map
          .map((pair) => this.value(pair))
          .toSorted()
          .join('') +
        ']'
    );
  }

  private charge(text: string): string {
    this.remaining -= text.length;
    if (this.remaining < 0) fail('LIMIT', 'Encoding budget exhausted', { line: 1, column: 1 });
    return text;
  }
}
