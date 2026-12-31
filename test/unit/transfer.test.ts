import { expect, test } from 'bun:test';

import { evaluate, type Grade } from '../../benchmarks/agentSyntax/evaluate';
import { transferTasks } from '../../benchmarks/agentSyntax/transfer';

const solutions = {
  timesheet: `pub struct Shift { paid: Bool, hours: Nat }
pub fn wages(sheet: Map<String, Shift>, worker: String, rate: Nat) -> Option<Nat> {
  match sheet.get(worker) {
    Some(s) => Some(if s.paid { 0 } else { s.hours * rate }),
    None => None,
  }
}`,
  readings: `pub fn drift(samples: List<Nat>, i: Nat, j: Nat) -> Option<Nat> {
  match samples.at(i) {
    None => None,
    Some(x) => match samples.at(j) {
      None => None,
      Some(y) => Some(if x > y { x - y } else { y - x }),
    },
  }
}`,
  allowance: `pub fn grant(cap: Nat, used: Nat, request: Nat) -> Nat
  requires used <= cap && request > 0;
  ensures result == if used + request > cap { cap - used } else { request };
{
  let left = cap - used;
  if request < left { request } else { left }
}`,
  lift: `pub machine Lift {
  state { floor: Nat = 0, previous: Nat = 0, trips: Nat = 0 }
  action ride(to: Nat, key: Bool) {
    requires to != floor && to <= 4;
    requires key || to != 4;
    next { floor: to, previous: floor, trips: trips + 1 }
  }
  pub view distance() -> Nat {
    if floor >= previous { floor - previous } else { previous - floor }
  }
  invariant bounds { floor <= 4 && previous <= 4 && trips <= 3 }
  terminal { trips == 3 }
}`,
  printshop: `pub machine PrintShop {
  state { queued: Nat = 0, printed: Nat = 0, closed: Bool = false }
  action submit(n: Nat) {
    requires n > 0 && queued + n <= 8;
    next { queued: queued + n }
  }
  action print() {
    requires queued > 0;
    next { queued: 0, printed: printed + queued }
  }
  action close() {
    requires queued == 0 && printed > 0;
    next { closed: true }
  }
  pub view space() -> Nat { 8 - queued }
  invariant capacity { queued <= 8 }
  terminal { closed }
}`,
  postage: `pub fn postage(weight: Nat, express: Bool) -> Nat {
  let extra = if weight > 3 { weight - 3 } else { 0 };
  let fee = if express { 4 } else { 0 };
  if weight == 0 { 0 } else { 5 + extra * 2 + fee }
}`,
};

test('the transfer set has one canonical prompt per holdout', () => {
  expect(transferTasks.map((task) => task.id).toSorted()).toEqual(Object.keys(solutions).toSorted());
  for (const task of transferTasks) {
    expect(task.holdout).toBe(true);
    expect(task.prompt('inline')).toBe(task.nativePrompt('inline'));
  }
});

for (const [id, source] of Object.entries(solutions)) {
  test(`grades a complete ${id} solution`, () => {
    const needsSolver = id === 'allowance' && !Bun.which('z3');
    expect(grade(id, source)).toEqual({ verdict: needsSolver ? 'proof' : 'pass' });
    expect(grade(id, `${source}\npub fn extraEntry() -> Nat { 0 }`).verdict).toBe('behavior');
  });
}

test('checks the public record and distinguishes paid from absent workers', () => {
  expect(grade('timesheet', solutions.timesheet.replace('pub struct', 'struct')).verdict).toBe('behavior');
  expect(grade('timesheet', solutions.timesheet.replace('None => None', 'None => Some(0)')).verdict).toBe('behavior');
});

test('checks both directions of drift and missing readings', () => {
  expect(grade('readings', solutions.readings.replace('y - x', '0')).verdict).toBe('behavior');
  expect(grade('readings', solutions.readings.replace('None => None', 'None => Some(0)')).verdict).toBe('behavior');
});

test('rejects an allowance guard that counts prior usage toward a positive request', () => {
  const source = solutions.allowance.replace('request > 0', 'used + request > 0');
  expect(grade('allowance', source).verdict).toBe('behavior');
});

test('rejects weak postconditions and uses proof for unsampled inputs', () => {
  const claim = 'result == if used + request > cap { cap - used } else { request }';
  expect(grade('allowance', solutions.allowance.replace(claim, 'result <= request')).verdict).toBe('behavior');
  expect(grade('allowance', solutions.allowance.replace('ensures ', 'ensures cap != 42; ensures ')).verdict).toBe(
    'proof'
  );
});

test('checks conditional ride access and bounds on both floors', () => {
  for (const guard of [
    'true',
    'to < 3 || key',
    'key == (to == 4)',
    'key || (to != 2 && to != 4)',
    '(to != 4 || key) && (!key || to == 2 || to == 4)',
  ]) {
    expect(grade('lift', solutions.lift.replace('key || to != 4', guard)).verdict).toBe('behavior');
  }
  expect(grade('lift', solutions.lift.replace('previous <= 4', 'true')).verdict).toBe('behavior');
});

test('checks cumulative printed pages and refuses premature closure', () => {
  expect(grade('printshop', solutions.printshop.replace('printed + queued', 'queued')).verdict).toBe('behavior');
  expect(grade('printshop', solutions.printshop.replace('queued == 0 && printed', 'printed')).verdict).toBe('behavior');
});

test('rejects the postage starter and a repair that charges for empty shipments', () => {
  const starter = transferTasks
    .find((task) => task.id === 'postage')!
    .nativePrompt('inline')
    .split('\n\n')[1]!;
  expect(grade('postage', starter).verdict).toBe('behavior');
  expect(grade('postage', solutions.postage.replace('weight == 0', 'false')).verdict).toBe('behavior');
});

function grade(id: string, source: string): Grade {
  return evaluate(
    transferTasks.find((task) => task.id === id)!,
    'inline',
    source
  );
}
