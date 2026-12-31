import { isDeepStrictEqual as equal } from 'node:util';

import { DunlinError, type Program } from '../../src/ast';
import type { Struct, Variant } from '../../src/values';
import { type FunctionProblem, gradeFunction, gradeMachine, type MachineProblem, type Task } from './tasks';

const none: Variant = { tag: 'None', args: [] };
const timesheet = {
  map: [
    ['Kai', shift(5n, false)],
    ['Ada', shift(3n, true)],
    ['Jo', shift(0n, false)],
  ] satisfies [string, Struct][],
};

const functions: FunctionProblem[] = [
  {
    id: 'timesheet',
    group: 'data',
    signature: 'wages(sheet: Map<String,Shift>, worker: String, rate: Nat): Option<Nat>',
    description:
      'Declare public struct Shift with exactly hours: Nat and paid: Bool. Look up worker in sheet. Return None for an unknown worker. For a known worker return Some of the outstanding wages, zero if already paid, otherwise hours times rate.',
    examples: [
      [[timesheet, 'Kai', 9n], some(45n)],
      [[timesheet, 'Ada', 6n], some(0n)],
      [[timesheet, 'Jo', 2n], some(0n)],
      [[timesheet, 'kai', 9n], none],
      [[{ map: [] }, '', 0n], none],
      [[{ map: [['', shift(8n, false)]] }, '', 2n], some(16n)],
    ],
  },
  {
    id: 'readings',
    group: 'data',
    signature: 'drift(samples: List<Nat>, i: Nat, j: Nat): Option<Nat>',
    description:
      'Compare two sensor readings at zero-based indices i and j. Return None if either index is missing. Otherwise return Some of their absolute difference. Both indices may refer to the same reading. Handle either order of values without subtracting a larger Nat from a smaller one.',
    examples: [
      [[[3n, 12n, 5n], 1n, 2n], some(7n)],
      [[[3n, 12n, 5n], 0n, 1n], some(9n)],
      [[[8n], 0n, 0n], some(0n)],
      [[[7n, 7n], 0n, 1n], some(0n)],
      [[[0n], 0n, 1n], none],
      [[[3n, 0n], 9n, 1n], none],
      [[[], 0n, 0n], none],
    ],
  },
  {
    id: 'allowance',
    group: 'contracts',
    signature: 'grant(cap: Nat, used: Nat, request: Nat): Nat',
    description:
      'Use requires to accept exactly inputs where used is at most cap and request is positive. Grant the smaller of request and the unused allowance (cap minus used), including zero when exhausted. Use ensures to specify this result exactly. Write a Z3-provable contract using scalar operators and conditionals only.',
    examples: [
      [[20n, 5n, 4n], 4n],
      [[20n, 5n, 17n], 15n],
      [[8n, 3n, 5n], 5n],
      [[7n, 7n, 1n], 0n],
      [[0n, 0n, 3n], 0n],
      [[4n, 0n, 7n], 4n],
    ],
    rejected: [
      [10n, 11n, 1n],
      [8n, 0n, 0n],
      [0n, 0n, 0n],
    ],
  },
  {
    id: 'postage',
    group: 'edits',
    signature: 'postage(weight: Nat, express: Bool): Nat',
    description: `Repair the program and return the entire corrected source. Shipping an empty package costs zero even for express. Positive weights up to and including three cost five. Each unit above three adds two. Express adds a flat four to any nonempty shipment.

pub fn postage(weight: Nat, express: Bool) -> Nat {
  let extra = weight - 3;
  let price = 5 + extra * 2;
  if express { price * 4 } else { price }
}`,
    examples: [
      [[0n, false], 0n],
      [[0n, true], 0n],
      [[1n, false], 5n],
      [[2n, true], 9n],
      [[3n, true], 9n],
      [[4n, false], 7n],
      [[9n, true], 21n],
    ],
  },
];

const machines: MachineProblem[] = [
  {
    id: 'lift',
    group: 'machines',
    name: 'Lift',
    initial: { floor: 0n, previous: 0n, trips: 0n },
    actions: ['ride(to: Nat, key: Bool)'],
    view: 'distance(): Nat',
    initialView: 0n,
    description:
      'State is floor: Nat = 0, previous: Nat = 0, trips: Nat = 0. A named invariant bounds both floors at 4 and trips at 3. Accept ride(to: Nat, key: Bool) only to a different floor through 4 inclusive. Floor 4 requires a key to enter. Save the old floor in previous, move to the destination and count one trip. Terminal at three trips. Public view distance() -> Nat returns the absolute difference between floor and previous.',
    invalid: [
      [5n, 0n, 1n],
      [0n, 5n, 2n],
      [0n, 2n, 4n],
    ],
    trace: [
      ['ride', [0n, true]],
      ['ride', [5n, true]],
      ['ride', [4n, false]],
      ['ride', [2n, false], [2n, 0n, 1n], 2n],
      ['ride', [2n, false]],
      ['ride', [4n, true], [4n, 2n, 2n], 2n],
      ['ride', [1n, false], [1n, 4n, 3n], 3n, true],
      ['ride', [3n, true]],
    ],
    alternative: [
      ['ride', [3n, true], [3n, 0n, 1n], 3n],
      ['ride', [4n, false]],
      ['ride', [0n, false], [0n, 3n, 2n], 3n],
      ['ride', [4n, true], [4n, 0n, 3n], 4n, true],
    ],
  },
  {
    id: 'printshop',
    group: 'machines',
    name: 'PrintShop',
    initial: { queued: 0n, printed: 0n, closed: false },
    actions: ['submit(n: Nat)', 'print()', 'close()'],
    view: 'space(): Nat',
    initialView: 8n,
    description:
      'State is queued: Nat = 0, printed: Nat = 0, closed: Bool = false. A named invariant caps queued at 8. Action submit(n: Nat) adds n to queued only for positive n that fit. Action print() requires a nonempty queue, adds the whole queue to printed and clears queued. Action close() sets closed only when the queue is empty and something has been printed. Terminal exactly when closed. Public view space() -> Nat returns unused queue capacity.',
    invalid: [[9n, 0n, false]],
    trace: [
      ['close', []],
      ['print', []],
      ['submit', [0n]],
      ['submit', [3n], [3n, 0n, false], 5n],
      ['submit', [6n]],
      ['submit', [5n], [8n, 0n, false], 0n],
      ['submit', [1n]],
      ['print', [], [0n, 8n, false], 8n],
      ['print', []],
      ['submit', [2n], [2n, 8n, false], 6n],
      ['close', []],
      ['print', [], [0n, 10n, false], 8n],
      ['close', [], [0n, 10n, true], 8n, true],
      ['submit', [1n]],
    ],
    alternative: [
      ['submit', [9n]],
      ['submit', [1n], [1n, 0n, false], 7n],
      ['close', []],
      ['print', [], [0n, 1n, false], 8n],
      ['close', [], [0n, 1n, true], 8n, true],
    ],
  },
];

export const transferTasks: Task[] = [...functions, ...machines].map(transferTask);

function transferTask(problem: FunctionProblem | MachineProblem): Task {
  const instruction =
    'signature' in problem
      ? `Provide one public function ${problem.signature.replace('): ', ') -> ')}.`
      : `Provide one public machine ${problem.name} with exactly the given fields, actions and public view. Reject disallowed actions with requires. Preserve unspecified fields.`;
  const prompt = () => `${instruction} ${problem.description}`;
  return {
    id: problem.id,
    group: problem.group,
    topic: problem.group === 'scenarios' ? 'machines' : problem.group,
    holdout: true,
    prompt,
    nativePrompt: prompt,
    grade(program, runtime) {
      if ([...program.functions, ...program.machines].filter((item) => item.pub).length !== 1) return false;
      if (problem.id === 'timesheet' && !hasShift(program)) return false;
      try {
        return 'signature' in problem
          ? gradeFunction(problem, program, runtime)
          : gradeMachine(problem, program, runtime);
      } catch (error) {
        if (error instanceof DunlinError) return false;
        throw error;
      }
    },
  };
}

function hasShift(program: Program): boolean {
  const decl = program.structs.find((item) => item.name === 'Shift');
  return (
    !!decl?.pub &&
    equal(decl.fields.map((field) => `${field.name}: ${field.type}`).toSorted(), ['hours: Nat', 'paid: Bool'])
  );
}

function shift(hours: bigint, paid: boolean): Struct {
  return { struct: 'Shift', fields: { hours, paid } };
}

function some(value: bigint): Variant {
  return { tag: 'Some', args: [value] };
}
