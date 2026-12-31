import { expect, test } from 'bun:test';

import { DunlinError } from '../../src/ast';
import { explore, type Input } from '../../src/explore';
import { parse } from '../../src/parser';
import { type Fields, Runtime } from '../../src/runtime';
import { codeSamples } from '../helpers/codeSamples';

const tick = { action: 'tick', args: [] };
const counter = parse(`
  pub machine Counter {
    state { n: Nat } init { n: 0 }
    action tick() { next { n: n + 1 } }
    action jump(amount: Nat) { requires amount > 0; next { n: n + amount } }
    invariant bounded { n <= 3 }
  }
`);

test('breadth-first exploration returns a replayable path including the failing call', () => {
  const jump = { action: 'jump', args: [2n] };
  const result = explore(counter, 'Counter', [tick, jump]);
  expect(result).toEqual({
    status: 'VIOLATION',
    reason: 'INVARIANT',
    states: 4,
    trace: [jump, jump],
  });
  if (result.status !== 'VIOLATION') throw new Error('Missing violation');
  const runtime = new Runtime(counter);
  let state = runtime.init('Counter');
  expect(() => {
    for (const input of result.trace) {
      state = runtime.step('Counter', state, input.action, input.args)!;
    }
  }).toThrow("Invariant 'bounded' failed");
});

test('a terminal state ends the search even if a further step would violate an invariant', () => {
  const machine = parse(`
    pub machine M {
      state { n: Nat } init { n: 0 }
      action tick() { next { n: n + 1 } }
      terminal { n == 1 }
      invariant safe { n <= 1 }
    }
  `);
  expect(explore(machine, 'M', [tick], 2)).toEqual({ status: 'EXHAUSTIVE', states: 2 });
});

test('deadlocks are relative to the supplied inputs and self loops are enabled', () => {
  const machine = parse(`
    pub machine M {
      state { ready: Bool } init { ready: false }
      action tick() { requires !ready; next { ready: true } }
      action wait() { next {} }
    }
  `);
  expect(explore(machine, 'M', [])).toEqual({
    status: 'VIOLATION',
    reason: 'DEADLOCK',
    states: 1,
    trace: [],
  });
  expect(explore(machine, 'M', [tick])).toEqual({
    status: 'VIOLATION',
    reason: 'DEADLOCK',
    states: 2,
    trace: [tick],
  });
  expect(explore(machine, 'M', [tick, { action: 'wait', args: [] }], 2)).toEqual({
    status: 'EXHAUSTIVE',
    states: 2,
  });
});

test('initial failure, terminal evaluation errors and transition errors have distinct traces', () => {
  for (const [body, reason, states, trace] of [
    ['invariant bad { false }', 'INVARIANT', 0, []],
    ['terminal { n - 1 == 0 }', 'UNDERFLOW', 1, []],
    ['action tick() { next { n: n - 1 } }', 'UNDERFLOW', 1, [tick]],
  ] as const) {
    const machine = parse(`pub machine M { state { n: Nat } init { n: 0 } ${body} }`);
    const inputs = trace.length > 0 ? [tick] : [];
    expect(explore(machine, 'M', inputs)).toEqual({ status: 'VIOLATION', reason, states, trace: [...trace] });
  }
});

test('validation covers even inputs unreachable from a terminal initial state', () => {
  const machine = parse(`
    pub machine M {
      state {} init {} terminal { true }
      action run(n: Nat) { next {} }
    }
  `);
  /* oxlint-disable unicorn/no-null -- Invalid external inputs must include JSON null values. */
  for (const inputs of [
    [tick],
    [{ action: 'run', args: [] }],
    [{ action: 'run', args: [-1n] }],
    [{ action: 'run', args: null }],
    [null],
    null,
  ]) {
    expect(() => explore(machine, 'M', inputs as Input[])).toThrow(DunlinError);
  }
  /* oxlint-enable unicorn/no-null */
  for (const budget of [0, -1, 2.5, 100_001, Number.NaN, Infinity]) {
    expect(() => explore(machine, 'M', [], budget)).toThrow(DunlinError);
  }
  expect(() => explore(machine, 'missing', [])).toThrow(DunlinError);
});

test('state, evaluator and encoding limits never report exhaustion of the search space', () => {
  expect(explore(counter, 'Counter', [tick], 2)).toEqual({
    status: 'LIMIT',
    reason: 'State budget exhausted',
    states: 2,
    trace: [tick, tick],
  });
  const machine = parse(`
    pub machine M {
      state { n: Nat } init { n: 1 }
      action tick() { next { n: n * n + 1 } }
      action stay(s: String) { next { n: n + 1 } }
    }
  `);
  expect(explore(machine, 'M', [tick])).toMatchObject({ status: 'LIMIT', reason: 'Integer exceeds 4096 bits' });
  const large = { action: 'stay', args: ['a'.repeat(50_000)] };
  expect(explore(machine, 'M', [large])).toMatchObject({ status: 'LIMIT', reason: 'Encoding budget exhausted' });
});

test('unordered containers and reordered records share a state, list order and contents stay distinct', () => {
  const machine = parse(`
    struct Item { entries: Map<String, Nat>, tags: Set<Nat>, words: List<String> }
    pub machine M {
      state { data: Option<Item> } init { data: None }
      action put(value: Item) { next { data: Some(value) } }
    }
  `);
  const a: Fields = {
    entries: {
      map: [
        ['a', 0n],
        ['b', 1n],
      ],
    },
    tags: { set: [1n, 2n] },
    words: ['a', 'b'],
  };
  const b: Fields = {
    words: ['a', 'b'],
    tags: { set: [2n, 1n] },
    entries: {
      map: [
        ['b', 1n],
        ['a', 0n],
      ],
    },
  };
  const records: Fields[] = [
    a,
    b,
    { ...a, words: ['b', 'a'] },
    { ...b, words: ['aS1:b'] },
    {
      ...a,
      entries: {
        map: [
          ['a', 1n],
          ['b', 0n],
        ],
      },
    },
  ];
  const inputs = records.map((fields) => ({ action: 'put', args: [{ struct: 'Item', fields }] }));
  expect(explore(machine, 'M', inputs)).toEqual({ status: 'EXHAUSTIVE', states: 5 });
});

test('a large domain with duplicate calls consumes the transition budget', () => {
  const machine = parse('pub machine M { state { n: Nat } init { n: 0 } action tick() { next { n: n + 1 } } }');
  expect(
    explore(
      machine,
      'M',
      Array.from({ length: 500 }, () => tick)
    )
  ).toMatchObject({
    status: 'LIMIT',
    reason: 'Transition budget exhausted',
    states: 201,
  });
});

test('the exploration guide reproduces the counterexample and the narrower domains', async () => {
  const guide = await Bun.file(new URL('../../docs/exploration.md', import.meta.url)).text();
  const program = parse(codeSamples(guide, 'dunlin')[0]!);
  const domain = JSON.parse(codeSamples(guide, 'json')[0]!) as {
    machine: string;
    inputs: { action: string; args: number[] }[];
    budget: number;
  };
  const inputs = domain.inputs.map(({ action, args }) => ({ action, args: args.map(BigInt) }));
  expect(explore(program, domain.machine, inputs, domain.budget)).toEqual({
    status: 'VIOLATION',
    reason: 'INVARIANT',
    states: 4,
    trace: [inputs[1]!, inputs[1]!],
  });
  expect(explore(program, domain.machine, [inputs[0]!])).toEqual({ status: 'EXHAUSTIVE', states: 4 });
  expect(explore(program, domain.machine, [{ action: 'bump', args: [0n] }])).toMatchObject({
    status: 'VIOLATION',
    reason: 'DEADLOCK',
    trace: [],
  });
  expect(explore(program, domain.machine, [inputs[0]!], 2).status).toBe('LIMIT');
});
