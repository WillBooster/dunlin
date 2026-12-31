import { expect, test } from 'bun:test';

import { type Dialect, DunlinError } from '../../src/ast';
import { parse } from '../../src/parser';
import { Runtime } from '../../src/runtime';
import { codeSamples } from '../helpers/codeSamples';

const programs: Record<Dialect, string> = {
  next: `
    pub struct Pair { x: Nat, y: Nat, }
    pub enum Step { Stop, By(Nat), }
    pub fn amount(s: Step) -> Nat requires true; ensures result >= 0; {
      let k = match s { Step::Stop => 0, Step::By(n) => n, };
      k
    }
    pub machine Counter {
      state {x: Nat, y: Nat} init {x: 0, y: 1}
      action bump(k: Nat) { requires k > 0; let n = x + k; next {x: n, y: x} }
      pub view read() -> Nat {x}
      invariant ok {x >= 0} terminal {false}
    }`,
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

test('four dialects yield equivalent declarations, contracts, matches and machines', () => {
  const canonical = normalized('next');
  expect(normalized('rust')).toEqual(canonical);
  expect(normalized('classic')).toEqual(canonical);
  expect(normalized('typescript')).toEqual(canonical);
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
    expect(() => parse(source)).toThrow(DunlinError);
    try {
      parse(source);
    } catch (error) {
      expect(error).toMatchObject({ code: 'PARSE', at: { line, column } });
    }
  }
});

test('dialect boundaries and malformed constructs are rejected', () => {
  for (const [source, dialect] of [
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
  for (const dialect of ['next', 'classic', 'rust', 'typescript'] as const) {
    const samples = codeSamples(guide, dialect === 'next' ? 'dunlin' : 'dunlin-' + dialect);
    expect(samples).toHaveLength(1);
    const runtime = new Runtime(parse(samples[0]!, dialect));
    expect(runtime.step('Counter', runtime.init('Counter'), 'tick', [])).toEqual({
      count: 1n,
      previous: 0n,
    });
  }
});

function normalized(dialect: Dialect): string {
  return JSON.stringify(parse(programs[dialect], dialect), (key, value: unknown) => {
    if (key === 'line' || key === 'column') return;
    return typeof value === 'bigint' ? `${value}n` : value;
  });
}
