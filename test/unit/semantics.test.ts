import { expect, test } from 'bun:test';

import { DunlinError } from '../../src/ast';
import { check } from '../../src/check';
import { compile } from '../../src/index';
import { parse } from '../../src/parser';
import { equal } from '../../src/runtime';

test('checks every declaration, expression branch and contract before evaluation', () => {
  for (const [code, source] of [
    ['TYPE', 'fn f() -> Bool { if true { true } else { 0 } }'],
    ['TYPE', 'fn f() -> Bool requires 1; { true }'],
    ['TYPE', 'struct Pair { left: List<Unknown> }'],
    ['TYPE', 'struct P { x: Nat } fn f() -> P { P {} }'],
    ['ARITY', 'fn f(x: Map<String>) -> Bool { true }'],
    ['ARITY', 'fn f() -> Bool { g() } fn g(x: Nat) -> Bool { true }'],
    ['DUPLICATE', 'fn f(x: Nat, x: Nat) -> Nat { x }'],
    ['NAME', 'fn f() -> Nat { missing }'],
    ['RECURSION', 'fn f() -> Bool ensures g(); { true } fn g() -> Bool { f() }'],
    ['MATCH', 'fn f(x: Option<Nat>) -> Nat { match x { Some(n) => n } }'],
    ['MATCH', 'fn f(x: Option<Nat>) -> Nat { match x { None => 0, None => 1 } }'],
    ['MATCH', 'enum E { A } enum F { A } fn f(e: E) -> Nat { match e { F::A => 1 } }'],
    ['ARITY', 'enum E { A(Nat) } fn f(e: E) -> Nat { match e { A => 1 } }'],
    ['TYPE', 'machine M { state { x: Nat } init {} }'],
    ['NAME', 'machine M { state { x: Nat } init { x: 0 } action f() { next { y: 2 } } }'],
  ] as const)
    fails(code, () => check(parse(source, 'next')));
});

test('a shared expression cannot erase Nat underflow checks in a second type context', () => {
  const program = parse(`
    fn natural() -> Nat { 0 - 1 }
    fn signed() -> Int { 0 - 1 }
    pub fn negative() -> Bool { natural() < 0 }
  `);
  program.functions[1]!.body = program.functions[0]!.body;
  fails('TYPE', () => check(program));
});

test('list access respects length even for host properties outside the index range', () => {
  const run = compile('pub fn read(xs: List<Nat>, index: Nat) -> Option<Nat> { xs.at(index) }');
  const xs = [1n];
  xs[4_294_967_296] = 2n;
  expect(run.call('read', [xs, 0n])).toEqual({ tag: 'Some', args: [1n] });
  expect(run.call('read', [xs, 4_294_967_296n])).toEqual({ tag: 'None', args: [] });
});

test('private calls enforce contracts, short circuiting avoids Nat underflow', () => {
  const run = compile(`
    fn dec(x: Nat) -> Nat requires x > 0; ensures result + 1 == x; { x - 1 }
    pub fn apply(x: Nat) -> Nat { dec(x) }
    pub fn wrong() -> Nat ensures result == 1; { 0 }
    pub fn safe(x: Nat) -> Bool { x == 0 || x - 1 < x }
    pub fn unsafe(x: Nat) -> Nat { x - 1 }
    pub fn signed(x: Int) -> Int { x - 1 }
  `);
  expect(run.call('apply', [2n])).toBe(1n);
  expect(run.call('safe', [0n])).toBe(true);
  expect(run.call('signed', [0n])).toBe(-1n);
  fails('UNDERFLOW', () => run.call('unsafe', [0n]));
  fails('NAME', () => run.call('dec', [1n]));
  fails('PRECONDITION', () => run.call('apply', [0n]));
  fails('POSTCONDITION', () => run.call('wrong', []));
  fails('ARITY', () => run.call('apply', []));
  fails('TYPE', () => run.call('apply', [-1n]));
});

test('plain calls prefer user functions while collection methods keep their meaning', () => {
  const run = compile(`
    pub fn add(x: Nat, y: Nat) -> Nat { x + y }
    fn size() -> Nat { 4 }
    pub fn count(xs: Set<Nat>) -> Nat { add(size(), xs.add(1).size()) }
  `);
  expect(run.call('add', [1n, 2n])).toBe(3n);
  expect(run.call('count', [{ set: [2n] }])).toBe(6n);
});

test('record spreads, enum payloads and Result preserve nested values', () => {
  const run = compile(`
    struct Point { x: Nat, y: Nat }
    enum Payload { Text(String), Points(List<Point>) }
    pub fn move(p: Point) -> Payload { Payload::Points([Point { x: p.x + 1, ..p }]) }
    pub fn read(data: Payload) -> Result<Nat,String> {
      match data {
        Payload::Text(s) => Err(s),
        Payload::Points(ps) => match ps.at(0) { Some(p) => Ok(p.y), None => Err("empty") },
      }
    }
  `);
  const p = { struct: 'Point', fields: { x: 1n, y: 2n } };
  const moved = run.call('move', [p]);
  expect(p.fields.x).toBe(1n);
  expect(moved).toEqual({ tag: 'Points', args: [[{ struct: 'Point', fields: { x: 2n, y: 2n } }]] });
  expect(run.call('read', [moved])).toEqual({ tag: 'Ok', args: [2n] });
  expect(run.call('read', [{ tag: 'Points', args: [[]] }])).toEqual({ tag: 'Err', args: ['empty'] });
  fails('TYPE', () => run.call('read', [{ tag: 'Points', args: [[1n]] }]));
});

test('collections are immutable and use structural keys and unordered equality', () => {
  const run = compile(`
    pub fn lookup() -> Option<List<Nat>> {
      let m: Map<Set<String>,List<Nat>> = emptyMap();
      let key: Set<String> = emptySet().add("a").add("b").add("b");
      let reverse: Set<String> = emptySet().add("b").add("a");
      let updated = m.put(key, [0]).put(reverse, [1].append(2));
      if size(m) == 0 && updated.size() == 1 && key.contains("a") && updated.remove(key) == m {
        updated.get(key)
      } else { None }
    }
    pub fn count(xs: Set<Nat>) -> Nat { xs.size() }
    pub fn same(a: Map<Nat,Bool>, b: Map<Nat,Bool>) -> Bool { a == b }
  `);
  expect(run.call('lookup', [])).toEqual({ tag: 'Some', args: [[1n, 2n]] });
  expect(
    run.call('same', [
      {
        map: [
          [1n, true],
          [2n, false],
        ],
      },
      {
        map: [
          [2n, false],
          [1n, true],
        ],
      },
    ])
  ).toBe(true);
  expect(equal([1n, 2n], [2n, 1n])).toBe(false);
  fails('TYPE', () => run.call('count', [{ set: [1n, 1n] }]));
  fails('TYPE', () =>
    run.call('same', [
      {
        map: [
          [1n, true],
          [1n, false],
        ],
      },
      { map: [] },
    ])
  );
});

test('machine invariants cover inputs, init and simultaneous updates, with terminal rejection', () => {
  const source = `
    pub machine Pair {
      state { x: Nat = 1, y: Nat = 2, label: String = "pair" }
      invariant total { x + y == 3 }
      action swap(ok: Bool) { requires ok; let other = y; next { x: other, y: x } }
      action broken() { next { x: 0 } }
      pub view first() -> Nat { x }
      view hidden() -> Nat { y }
      terminal { x == 2 }
    }
  `;
  const run = compile(source);
  const state = run.init('Pair');
  expect(run.step('Pair', state, 'swap', [false])).toBeUndefined();
  fails('INVARIANT', () => run.step('Pair', state, 'broken', []));
  const next = run.step('Pair', state, 'swap', [true])!;
  expect(next).toEqual({ x: 2n, y: 1n, label: 'pair' });
  expect(run.view('Pair', state, 'first', [])).toBe(1n);
  fails('NAME', () => run.view('Pair', state, 'hidden', []));
  expect(run.terminal('Pair', next)).toBe(true);
  expect(run.step('Pair', next, 'swap', [true])).toBeUndefined();
  fails('INVARIANT', () => run.terminal('Pair', { ...state, y: 1n }));
  fails('INVARIANT', () => compile(source.replace('x: Nat = 1', 'x: Nat = 2')).init('Pair'));
});

test('actions evaluate bindings and guards in order and stop at the first rejection', () => {
  const run = compile(`
    pub machine Garden {
      state { water: Nat = 4 }
      action grow(n: Nat) {
        let cost: Nat = n * 2;
        requires water >= cost;
        let remaining = water - cost;
        requires remaining > 0;
        next { water: remaining - 1 }
      }
      action unsafe() {
        let bad = 0 - 1;
        requires false;
        next {}
      }
    }
  `);
  const state = run.init('Garden');
  expect(run.step('Garden', state, 'grow', [3n])).toBeUndefined();
  expect(run.step('Garden', state, 'grow', [2n])).toBeUndefined();
  expect(run.step('Garden', state, 'grow', [1n])).toEqual({ water: 1n });
  fails('UNDERFLOW', () => run.step('Garden', state, 'unsafe', []));
  expect(state).toEqual({ water: 4n });
});

test('guards see only earlier bindings and all clauses are type checked', () => {
  for (const [code, clauses] of [
    ['NAME', 'requires ready; let ready = true;'],
    ['TYPE', 'let count = 1; requires count;'],
    ['TYPE', 'requires false; let invalid: Nat = true;'],
    ['DUPLICATE', 'let ready = true; requires ready; let ready = false;'],
  ] as const) {
    fails(code, () => compile(`machine M { state {} action step() { ${clauses} next {} } }`));
  }
});

test('inspection preserves action clause order, binding names and expressions', () => {
  const proc = Bun.spawnSync([process.execPath, 'src/cli.ts', '--inspect', 'examples/stock.dunlin']);
  expect(proc.exitCode).toBe(0);
  expect(JSON.parse(proc.stdout.toString())).toMatchObject({
    machines: [
      {
        actions: [
          {
            name: 'order',
            clauses: [
              { kind: 'requires', value: { op: '<=' } },
              { kind: 'let', name: 'remaining', value: { kind: 'call', name: 'sell' } },
              { kind: 'requires', value: { op: '<', left: { name: 'remaining' } } },
            ],
          },
        ],
      },
    ],
  });
});

test('bounds arithmetic, nested work and expanded results independently per call', () => {
  const run = compile(`
    pub fn square(x: Nat) -> Nat { x * x }
    ${Array.from({ length: 18 }, (_, i) => `fn f${i}() -> Nat { ${i ? `f${i - 1}() + f${i - 1}()` : '1'} }`).join('\n')}
    pub fn large() -> Nat { f17() }
    pub fn repeated(s: String) -> List<String> { [s, s, s] }
  `);
  fails('LIMIT', () => run.call('square', [1n << 2048n]));
  fails('LIMIT', () => run.call('large', []));
  fails('LIMIT', () => run.call('repeated', ['a'.repeat(16_000)]));
  expect(run.call('square', [9n])).toBe(81n);
});

function fails(code: string, run: () => unknown): void {
  try {
    run();
  } catch (error) {
    if (!(error instanceof DunlinError)) throw error;
    expect(error.code).toBe(code);
    expect(error.at.line).toBeGreaterThan(0);
    expect(error.at.column).toBeGreaterThan(0);
    return;
  }
  throw new Error(`Expected ${code}`);
}
