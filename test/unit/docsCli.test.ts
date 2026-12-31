import { expect, test } from 'bun:test';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

import { z } from 'zod';

import { docs, docsIndex } from '../../src/docs';
import { topics } from '../../src/help';

const response = z.object({
  ok: z.boolean(),
  guide: z.string().optional(),
  docs: z.string().optional(),
  usage: z.string().optional(),
  diagnostics: z
    .array(z.object({ code: z.string(), message: z.string(), docs: z.string(), hint: z.string().optional() }))
    .optional(),
});

test('finds a topic without dumping the reference or depending on the working directory', () => {
  expect(cli(['--help']).usage).toContain('dunlinc docs [TOPIC]');
  expect(cli(['docs']).guide).toBe(docsIndex);
  expect(cli(['docs', 'machines']).guide).toContain('dunlinc docs machines.next');
  expect(cli(['docs', 'machines.next']).guide).toBe(docs.get('machines.next'));
  expect(cli(['--help-topic', 'machines']).guide).toBe(topics.machines);
});

test('invalid lookups lead to a valid parent or the index', () => {
  for (const [argv, command] of [
    [['machines.foo'], 'dunlinc docs machines'],
    [['machines', 'next'], 'dunlinc docs'],
    [['constructor'], 'dunlinc docs'],
    [[''], 'dunlinc docs'],
  ] as const) {
    expect(cli(['docs', ...argv], 1).diagnostics).toMatchObject([{ code: 'INPUT', docs: command }]);
  }
});

test('compiler errors identify a topic that the CLI can open', () => {
  for (const [source, code, topic] of [
    ['fn f() -> Nat { f() }', 'RECURSION', 'syntax'],
    ['fn f(x: Int) -> Nat { x }', 'TYPE', 'types.numeric'],
    ['fn f() -> List<Nat> { Vec::new() }', 'NAME', 'collections'],
    ['fn f() -> Option<Nat> { Option::Missing() }', 'NAME', 'data'],
    ['fn f(n: Nat) -> Nat { n.min(1) }', 'NAME', 'types.numeric'],
    ['fn f(n: Nat) -> Nat { min(n, 1) }', 'NAME', 'functions'],
    ['fn f(xs: List<Nat>) -> Nat { xs.len() }', 'NAME', 'collections'],
    ['fn f(xs: List<Nat>) -> Nat { xs.length }', 'NAME', 'collections'],
    ['fn f(s: String) -> Nat { s.length }', 'NAME', 'types'],
    ['fn f(xs: Vec<Nat>) -> Nat { 0 }', 'TYPE', 'collections'],
    ['fn f(xs: List<Nat>) -> Nat { xs.at(0) }', 'TYPE', 'data'],
    ['fn f() -> Nat { let x = None; 0 }', 'TYPE', 'data'],
    ['struct P { x: Nat } fn f(p: P) -> Nat { p.y }', 'NAME', 'data'],
    ['struct P { x: Nat, y: Nat } fn f() -> P { P { x: 1 } }', 'TYPE', 'data'],
    ['machine M { state { a: Nat = 0 } action b() { next { a: state.a } } }', 'NAME', 'machines'],
    ['fn f() -> Nat { let x = []; 0 }', 'TYPE', 'collections'],
    ['fn f(v: Option<Nat>) -> Nat { match v { None => 0 } }', 'MATCH', 'data.match'],
    ['machine M { state {} action a() {} }', 'PARSE', 'machines.next'],
    ['fn f() -> Bool { true;', 'PARSE', 'syntax'],
  ] as const) {
    const diagnostic = cli(['--check', '-'], 1, source).diagnostics?.[0];
    expect(diagnostic).toMatchObject({ code, docs: `dunlinc docs ${topic}` });
    expect(cli(['docs', topic]).guide).toBeTruthy();
  }
});

test('collection arity counts visible arguments and keeps same-named user functions distinct', () => {
  const source = 'fn get(x: Nat) -> Nat { x } fn f(m: Map<String,Nat>) -> Nat';
  for (const [call, message, topic] of [
    ['m.get("a", 0)', 'get expects 1 argument(s), got 2', 'collections'],
    ['emptySet(1)', 'emptySet expects 0 argument(s), got 1', 'collections'],
    ['m.emptySet()', 'Call emptySet() without a receiver', 'collections'],
    ['m.emptyMap()', 'Call emptyMap() without a receiver', 'collections'],
    ['m.size(1)', 'size expects 0 argument(s), got 1', 'collections'],
    ['get(1, 2)', 'get expects 1 argument(s), got 2', 'functions'],
    ['size(m, 1)', 'size expects 1 argument(s), got 2', 'collections'],
  ]) {
    expect(cli(['--check', '-'], 1, `${source} { ${call} }`).diagnostics).toMatchObject([
      { code: 'ARITY', message, docs: `dunlinc docs ${topic}` },
    ]);
  }
});

test('failed verification points to report interpretation and failures during execution to the broken contract', () => {
  const domain = resolve(import.meta.dir, '../../examples/orders.json');
  const source = 'pub machine Shelf { state {} action order(n: Nat) { requires false; next {} } }';
  expect(cli(['--verify', '-', domain], 1, source).docs).toBe('dunlinc docs verification.report');
  const fn = 'pub fn f(n: Nat) -> Nat requires n > 0; { n }';
  expect(cli(['--call', '-', 'f', '[0]'], 1, fn).diagnostics).toMatchObject([
    { code: 'PRECONDITION', docs: 'dunlinc docs contracts' },
  ]);
});

test('invalid arguments point to the input format while source errors keep their topic', () => {
  const domain = resolve(import.meta.dir, '../../examples/orders.json');
  const source = 'pub machine Shelf { state {} action order(n: String) { next {} } }';
  expect(cli(['--verify', '-', domain], 1, source).diagnostics).toMatchObject([
    { code: 'TYPE', docs: 'dunlinc docs verification' },
  ]);
  const call = ['--call', '-', 'f', '["1"]'];
  expect(cli(call, 1, 'pub fn f(n: Nat) -> Nat { n }').diagnostics).toMatchObject([
    { code: 'TYPE', docs: 'dunlinc docs diagnostics.inputs' },
  ]);
  expect(cli(call, 1, 'pub fn f(n: Nat) -> Int { n }').diagnostics).toMatchObject([
    { code: 'TYPE', docs: 'dunlinc docs types.numeric' },
  ]);
});

test('unsupported complex CLI arguments get a short actionable error', () => {
  const source = 'pub fn f(x: Map<String,Nat>) -> Nat { x.size() }';
  const message = cli(['--call', '-', 'f', '[{"stock":3}]'], 1, source);
  expect(message.diagnostics).toMatchObject([
    { code: 'INPUT', docs: 'dunlinc docs diagnostics.inputs', message: expect.stringContaining('JSON array') },
  ]);
  expect(cli(['docs', 'diagnostics.inputs']).guide).toContain('collections');
});

function cli(args: string[], status = 0, input = ''): z.infer<typeof response> {
  const result = Bun.spawnSync([process.execPath, resolve(import.meta.dir, '../../src/cli.ts'), ...args], {
    cwd: tmpdir(),
    stdin: Buffer.from(input),
  });
  expect(result.exitCode).toBe(status);
  const message = response.parse(JSON.parse(result.stdout.toString()));
  expect(message.ok).toBe(status === 0);
  return message;
}
