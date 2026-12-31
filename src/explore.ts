import { z } from 'zod';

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
const inputSchema = z.object({ action: z.string(), args: z.custom(Array.isArray) });

export function explore(program: Program, machine: string, inputs: Input[], budget = 10_000): Exploration {
  const runtime = new Runtime(program);
  const decl = program.machines.find((item) => item.pub && item.name === machine);
  if (!decl) fail('NAME', `Unknown public machine '${machine}'`, { line: 1, column: 1 }, 'verification');
  const queue = new StateQueue(decl, budget);
  let current: Node | undefined;
  let attempted: Input | undefined;
  try {
    validateInputs(program, decl, inputs);
    queue.enqueue({ state: runtime.init(machine) });
    for (current of queue.nodes.values()) {
      if (runtime.terminal(machine, current.state)) continue;
      let enabled = false;
      for (const input of inputs) {
        queue.chargeInput(input);
        attempted = input;
        const state = runtime.step(machine, current.state, input.action, input.args);
        if (state !== undefined) {
          enabled = true;
          queue.enqueue({ state, via: { parent: current, input } });
        }
        attempted = undefined;
      }
      if (!enabled) return { status: 'VIOLATION', reason: 'DEADLOCK', states: queue.nodes.size, trace: path(current) };
    }
    return { status: 'EXHAUSTIVE', states: queue.nodes.size };
  } catch (error) {
    return failure(error, queue.nodes.size, current, attempted);
  }
}

function failure(error: unknown, states: number, current?: Node, attempted?: Input): Exploration {
  if (!(error instanceof DunlinError) || ['TYPE', 'ARITY', 'NAME'].includes(error.code)) throw error;
  const trace = path(current);
  if (attempted) trace.push(attempted);
  if (error.code === 'LIMIT') return { status: 'LIMIT', reason: error.message, states, trace };
  return { status: 'VIOLATION', reason: error.code, states, trace };
}

function validateInputs(program: Program, machine: Machine, inputs: Input[]): void {
  if (!Array.isArray(inputs)) fail('TYPE', 'Expected an array of inputs', machine);
  const validator = new Validator(program);
  const actions = byName(machine.actions);
  for (const input of inputs) {
    validator.spend(machine, 1);
    if (!inputSchema.safeParse(input).success) {
      fail('TYPE', 'Each input needs an action name and an argument array', machine);
    }
    const action = actions.get(input.action);
    if (!action) fail('NAME', `Unknown action '${input.action}'`, machine, 'verification');
    arity(action.name, input.args.length, action.params.length, action, 'verification');
    for (const [i, param] of action.params.entries())
      validator.value(input.args[i]!, param.type, param, 'verification');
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

class StateQueue {
  readonly nodes = new Map<string, Node>();
  private remaining = 8_000_000;
  private attempts = 0;

  constructor(
    private readonly machine: Machine,
    private readonly budget: number
  ) {
    if (!Number.isSafeInteger(budget) || budget < 1 || budget > maxStates) {
      fail('BUDGET', `State budget must be an integer from 1 to ${maxStates}`, machine);
    }
  }

  enqueue(node: Node): void {
    const key = this.fields(node.state);
    if (this.nodes.has(key)) return;
    if (this.nodes.size >= this.budget) fail('LIMIT', 'State budget exhausted', this.machine);
    this.nodes.set(key, node);
  }

  chargeInput(input: Input): void {
    if (++this.attempts > maxAttempts) fail('LIMIT', 'Transition budget exhausted', this.machine);
    this.charge(input.action);
    this.value(input.args);
  }

  private fields(fields: Fields): string {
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
    if ('set' in value) return this.unordered('U', value.set);
    return this.unordered('M', value.map);
  }

  private unordered(tag: 'U' | 'M', values: Value[]): string {
    const items = values.map((item) => this.value(item)).toSorted();
    return this.charge(tag + '[' + items.join('') + ']');
  }

  private charge(text: string): string {
    this.remaining -= text.length;
    if (this.remaining < 0) fail('LIMIT', 'Encoding budget exhausted', this.machine);
    return text;
  }
}
