import { expect, test } from 'bun:test';

import { parse } from '../../src/parser';
import { prove } from '../../src/prove';

test.skipIf(!Bun.which('z3'))('distinguishes reachable underflow, short circuit and empty preconditions', () => {
  const results = prove(
    parse(`
    pub fn diff(x:Nat,y:Nat)->Nat ensures result == result; { x-y }
    pub fn safe(x:Nat,y:Nat)->Bool ensures result; { x<y || x-y>=0 }
    pub fn branch(x:Nat,y:Nat)->Nat ensures result <= x; { if x<y { 0 } else { x-y } }
    pub fn impossible(x:Nat)->Nat requires x<0; ensures result==x; { x }
    pub fn wrong(x:Int)->Int ensures result>=0; { x }
    pub fn identity(x:String)->String ensures result==x; { x }
  `)
  );
  expect(results.map((item) => item.status)).toEqual([
    'COUNTEREXAMPLE',
    'PROVED',
    'PROVED',
    'VACUOUS',
    'COUNTEREXAMPLE',
    'UNKNOWN',
  ]);
});

test('CLI reports an unknown proof when Z3 is unavailable', () => {
  const proc = Bun.spawnSync([process.execPath, 'src/cli.ts', '--prove', '-'], {
    env: { PATH: '/dev/null' },
    stdin: Buffer.from('pub fn identity(x: Nat) -> Nat ensures result == x; { x }'),
  });
  expect(proc.exitCode).toBe(1);
  expect(JSON.parse(proc.stdout.toString())).toEqual({
    ok: false,
    docs: 'dunlinc docs contracts.proof',
    proofs: [{ target: 'identity', status: 'UNKNOWN', reason: expect.stringContaining('z3') }],
  });
});

test('CLI reports a failure for empty proof targets and gives positions for parse errors', () => {
  for (const [input, code] of [
    ['pub fn f()->Nat {1}', undefined],
    ['pub fn f()->Nat {', 'PARSE'],
  ] as const) {
    const proc = Bun.spawnSync([process.execPath, 'src/cli.ts', '--prove', '-'], { stdin: Buffer.from(input) });
    expect(proc.exitCode).toBe(1);
    const message = JSON.parse(proc.stdout.toString());
    if (code) expect(message).toMatchObject({ ok: false, diagnostics: [{ line: 1, column: 18, code }] });
    else expect(message).toEqual({ ok: false, proofs: [], docs: 'dunlinc docs contracts.proof' });
  }
});
