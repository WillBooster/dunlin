import { expect, test } from 'bun:test';

import { type Dialect, DunlinError } from '../../src/ast';
import { parse } from '../../src/parser';
import { Runtime } from '../../src/runtime';
import { codeSamples } from '../helpers/codeSamples';

const programs: Record<Dialect, string> = {
  next: counterProgram('state {x: Nat, y: Nat} init {x: 0, y: 1}'),
  inline: counterProgram('state {x: Nat = 0, y: Nat = 1,}'),
  rust: `
    pub struct Pair { x: Nat, y: Nat }
    pub enum Step { Stop, By(Nat) }
    pub fn amount(s: Step) -> Nat requires true; ensures result >= 0; {
      let k = match s { Step::Stop => 0, Step::By(n) => n };
      k
    }
    pub machine Counter {
      state {x: Nat, y: Nat} init {x: 0, y: 1}
      action bump(k: Nat) { requires k > 0; let n = x + k; x = n; y = x; }
      pub view read() -> Nat {x}
      invariant ok {x >= 0} terminal {false}
    }`,
  classic: `
    core 1;
    pub type Pair = { x: Nat, y: Nat }
    pub enum Step { Stop, By(Nat) }
    pub fn amount(s: Step) -> Nat
      requires true
      ensures result >= 0
    {
      let k = match s { Step.Stop => 0, Step.By(n) => n }
      k
    }
    pub machine Counter {
      state {x: Nat, y: Nat}
      init {
        x = 0
        y = 1
      }
      action bump(k: Nat) {
        requires k > 0
        let n = x + k
        x = n
        y = x
      }
      pub view read() -> Nat {x}
      invariant ok {x >= 0} terminal {false}
    }`,
  typescript: `
    export type Pair = { x: Nat; y: Nat };
    export enum Step { Stop, By(Nat) }
    export function amount(s: Step): Nat requires true; ensures result >= 0; {
      const k = match s { Step.Stop => 0, Step.By(n) => n };
      return k;
    }
    export machine Counter {
      state {x: Nat, y: Nat} init {x: 0, y: 1}
      action bump(k: Nat) { requires k > 0; const n = x + k; x = n; y = x; }
      export view read(): Nat {return x;}
      invariant ok {x >= 0} terminal {false}
    }`,
};

test('all dialects yield equivalent declarations, contracts, matches and machines', () => {
  const canonical = normalized('inline');
  expect(normalized('next')).toEqual(canonical);
  expect(normalized('rust')).toEqual(canonical);
  expect(normalized('classic')).toEqual(canonical);
  expect(normalized('typescript')).toEqual(canonical);
});

test('contextual keywords can name fields and bindings, including next inside an update', () => {
  const runtime = new Runtime(
    parse(`
    struct Item { if: Bool, true: Nat }
    pub machine M {
      state { item: Item = Item { if: true, true: 01 }, next: Nat = 2 }
      action step() {
        let state = item;
        next { next: if state.if { state.true } else { next } }
      }
    }
  `)
  );
  expect(runtime.step('M', runtime.init('M'), 'step', [])?.next).toBe(1n);
});

test('record literals in conditions and match subjects leave the following braces for their branches', () => {
  const runtime = new Runtime(
    parse(`
    struct Flag { enabled: Bool }
    pub fn read(flag: Bool) -> Nat {
      if Flag { enabled: flag }.enabled {
        match Some(Flag { enabled: flag }) { Some(f) => if f.enabled { 1 } else { 0 }, None => 0 }
      } else { 2 }
    }
  `)
  );
  expect(runtime.call('read', [true])).toBe(1n);
  expect(runtime.call('read', [false])).toBe(2n);
});

test('inline fields accept closed expressions, nested types and empty state', () => {
  const machine = parse(`
    pub machine Empty { state {} }
    pub machine M { state { xs: List<Option<Nat>>=[Some(1 + 2)], ready: Bool = true } }
  `);
  const runtime = new Runtime(machine);
  expect(runtime.init('Empty')).toEqual({});
  expect(runtime.init('M')).toEqual({ xs: [{ tag: 'Some', args: [3n] }], ready: true });
});

test('a match needs at least one arm regardless of subject grouping', () => {
  for (const subject of ['v', '(v)', 'Item {}']) {
    expect(() => parse(`fn f(v: Item) -> Nat { match ${subject} {} }`)).toThrow(DunlinError);
  }
});

test('operators group by precedence and associate left', () => {
  const program = parse('fn check() -> Bool { !false || 9 - 5 - 2 == 1 + 1 * 1 && -3 < 0 }');
  expect(program.functions[0]?.body).toMatchObject({
    value: {
      op: '||',
      left: { op: '!', value: { value: false } },
      right: {
        op: '&&',
        left: {
          op: '==',
          left: { op: '-', left: { op: '-', left: { value: 9n } }, right: { value: 2n } },
          right: { op: '+', right: { op: '*' } },
        },
        right: { op: '<', left: { op: '-', value: { value: 3n } } },
      },
    },
  });
});

test('nested types, exact literals, method chains, record updates and conditional blocks', () => {
  const program = parse(String.raw`
    fn pick(p: Pair, ok: Bool, byName: Map<String, List<Option<Nat>>>) -> Pair {
      let xs: List<Nat> = [9007199254740993, 1,];
      let label = "line\n\u0022";
      if ok { Pair { x: xs.append(p.y).size(), ..p } }
      else if !ok { p } else { Pair { x: 0, y: 0 } }
    }`);
  expect(program.functions[0]?.params[2]?.type).toBe('Map<String,List<Option<Nat>>>');
  expect(program.functions[0]?.body).toMatchObject({
    lets: [
      { type: 'List<Nat>', value: { items: [{ value: 9_007_199_254_740_993n }, { value: 1n }] } },
      { value: { value: 'line\n"' } },
    ],
    value: {
      kind: 'if',
      // oxlint-disable-next-line unicorn/no-thenable -- Assert the conditional AST branch shape.
      then: {
        value: {
          kind: 'record',
          base: { name: 'p' },
          fields: [
            {
              name: 'x',
              value: {
                name: 'size',
                receiver: { name: 'append', args: [{ kind: 'field', name: 'y' }] },
              },
            },
          ],
        },
      },
      else: { kind: 'if' },
    },
  });
});

test('source positions include comments, CRLF and end of input', () => {
  for (const [source, line, column] of [
    ['// head\r\n/* a\r\nb */ fn f() -> Nat { @ }', 3, 22],
    ['fn f() -> Nat {\n  let x = 1\n  x\n}', 3, 3],
    ['fn f() -> Nat {\n  42', 2, 5],
    [String.raw`fn f() -> String { "\q" }`, 1, 20],
    ['/* unfinished', 1, 1],
    ['"unfinished', 1, 1],
  ] as const) {
    expect(parseError(source)).toMatchObject({ code: 'PARSE', at: { line, column } });
  }
});

test('malformed syntax suggests a local repair', () => {
  expect(parseError('fn f() -> Nat { 0; }').hint).toContain('Remove the semicolon');
  expect(parseError('fn f() -> Nat { if true { 1 } }').hint).toContain('Both branches');
  expect(parseError('fn f(x: Nat -> Nat { x }').message).toContain('Expected "," or ")"');
  expect(parseError('machine M { state {} action f() {} }').hint).toContain('next {}');
  expect(parseError('machine M { state {x: Nat} }').hint).toContain('initial value');
  expect(parseError('machine M { state {} init {} }').hint).toContain('Remove the init block');
  expect(parseError('💡').message).toContain('💡');
});

test('dialect boundaries and malformed constructs are rejected', () => {
  for (const [source, dialect] of [
    [programs.inline, 'next'],
    [programs.next, 'inline'],
    ['machine M { state {} action f() { next {} requires true; } }', 'inline'],
    ['machine M { state {} action f() { next {} next {} } }', 'inline'],
    ['machine M { state {} init {} action f() { let a = 0; requires a == 0; next {} } }', 'next'],
    [programs.rust, 'next'],
    [programs.next, 'rust'],
    ['fn f() -> Nat { 0 }', 'classic'],
    ['core 1; fn f() -> Nat { let x = 1 x }', 'classic'],
    ['core 1; fn f() -> Nat { let x = 1; x }', 'classic'],
    ['function f(): Nat { 1 }', 'typescript'],
    ['fn f() -> Nat { if true { 0 } }', 'next'],
    ['fn f() -> Nat { let x = 1; x = 2; x }', 'next'],
    ['fn f() -> Nat { match x { Some(y) => y None => 0 } }', 'next'],
    ['machine M { state {} init {} terminal {true} terminal {false} }', 'next'],
  ] as const) {
    expect(() => parse(source, dialect)).toThrow(DunlinError);
  }
});

test('a generic closing bracket before assignment is distinct from comparison', () => {
  const program = parse('fn f() -> Bool { let xs:List<Nat>=[]; xs.size()>=0 }');
  expect(program.functions[0]?.body).toMatchObject({
    lets: [{ type: 'List<Nat>', value: { kind: 'list', items: [] } }],
    value: { op: '>=' },
  });
});

test('excessive nesting reports a source error before exhausting the host stack', () => {
  for (const source of [
    `fn f() -> Bool { ${'!'.repeat(1000)}true }`,
    `fn f() -> Bool { ${'('.repeat(1000)}true${')'.repeat(1000)} }`,
    `fn f() -> ${'List<'.repeat(1000)}Nat${'>'.repeat(1000)} { [] }`,
  ]) {
    expect(() => parse(source)).toThrow(DunlinError);
  }
});

test('language guide examples execute as documented', async () => {
  const guide = await Bun.file(new URL('../../docs/language.md', import.meta.url)).text();
  const examples = codeSamples(guide, 'dunlin');
  const runtime = new Runtime(parse(examples.join('\n')));
  expect(runtime.call('remaining', [7n, 3n])).toBe(4n);
  expect(() => runtime.call('remaining', [2n, 3n])).toThrow(DunlinError);
  const stock = { struct: 'Stock', fields: { count: 3n, label: 'pens' } };
  expect(runtime.call('adjust', [stock, { tag: 'Add', args: [2n] }])).toEqual({
    struct: 'Stock',
    fields: { count: 5n, label: 'pens' },
  });
  expect(stock.fields.count).toBe(3n);
  expect(runtime.call('firstOrZero', [[]])).toBe(0n);
  expect(runtime.call('scores', [])).toEqual({ map: [['blue', 2n]] });
  const first = runtime.step('Counter', runtime.init('Counter'), 'bump', [3n])!;
  expect(first).toEqual({ current: 3n, previous: 0n, limit: 10n });
  const last = runtime.step('Counter', first, 'bump', [8n])!;
  expect(last).toEqual({ current: 10n, previous: 3n, limit: 10n });
  expect(runtime.step('Counter', last, 'bump', [1n])).toBeUndefined();
});

test('documented dialects execute simultaneous updates identically', async () => {
  const guide = await Bun.file(new URL('../../benchmarks/agentSyntax/variants.md', import.meta.url)).text();
  for (const dialect of ['next', 'classic', 'rust', 'typescript', 'inline'] as const) {
    const samples = codeSamples(guide, dialect === 'inline' ? 'dunlin' : 'dunlin-' + dialect);
    expect(samples).toHaveLength(1);
    const runtime = new Runtime(parse(samples[0]!, dialect));
    expect(runtime.step('Counter', runtime.init('Counter'), 'tick', [])).toEqual({
      count: 1n,
      previous: 0n,
    });
  }
});

function counterProgram(state: string): string {
  return `
    pub struct Pair { x: Nat, y: Nat, }
    pub enum Step { Stop, By(Nat), }
    pub fn amount(s: Step) -> Nat requires true; ensures result >= 0; {
      let k = match s { Step::Stop => 0, Step::By(n) => n, };
      k
    }
    pub machine Counter {
      ${state}
      action bump(k: Nat) { requires k > 0; let n = x + k; next {x: n, y: x} }
      pub view read() -> Nat {x}
      invariant ok {x >= 0} terminal {false}
    }`;
}

function parseError(source: string, dialect?: Dialect): DunlinError {
  try {
    parse(source, dialect);
  } catch (error) {
    if (error instanceof DunlinError) return error;
    throw error;
  }
  throw new Error('Expected invalid syntax');
}

function normalized(dialect: Dialect): string {
  return JSON.stringify(parse(programs[dialect], dialect), (key, value: unknown) => {
    if (key === 'line' || key === 'column') return;
    return typeof value === 'bigint' ? `${value}n` : value;
  });
}
