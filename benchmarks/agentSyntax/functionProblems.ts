import type { Value } from '../../src/runtime';
import type { FunctionProblem } from './tasks';

const point = (x: bigint, y: bigint): Value => ({ struct: 'Point', fields: { x, y } });
const variant = (tag: string, ...args: Value[]): Value => ({ tag, args });

export const functionProblems: FunctionProblem[] = [
  {
    id: 'clamp',
    group: 'functions',
    signature: 'clamp(x: Int, a: Int, b: Int): Int',
    description: 'Return x clipped to the closed interval between a and b. Endpoints may arrive in either order.',
    examples: [
      [[0n, -2n, 4n], 0n],
      [[-8n, -2n, 4n], -2n],
      [[7n, -2n, 4n], 4n],
      [[-1n, 2n, -5n], -1n],
      [[9n, -3n, -4n], -3n],
      [[1n, 2n, 2n], 2n],
      [[3n, 8n, 4n], 4n],
    ],
  },
  {
    id: 'leap',
    group: 'functions',
    signature: 'leap(start: Nat, jump: Nat, gap: Nat, end: Nat): Bool',
    description:
      'A forward jump succeeds exactly when it starts strictly before the gap and lands strictly beyond it without passing end.',
    examples: [
      [[2n, 4n, 5n, 6n], true],
      [[2n, 3n, 5n, 6n], false],
      [[0n, 8n, 1n, 9n], true],
      [[2n, 5n, 5n, 6n], false],
      [[5n, 1n, 5n, 6n], false],
      [[6n, 1n, 5n, 9n], false],
      [[1n, 0n, 2n, 8n], false],
    ],
  },
  {
    id: 'taxi',
    group: 'functions',
    signature: 'taxi(x: Int, y: Int, u: Int, v: Int): Int',
    description: 'Compute the shortest number of unit horizontal and vertical moves from (x,y) to (u,v).',
    examples: [
      [[1n, 1n, 1n, 1n], 0n],
      [[-2n, 4n, 1n, -5n], 12n],
      [[2n, -8n, -6n, 1n], 17n],
      [[5n, 0n, 1n, -4n], 8n],
      [[-1n, -4n, 0n, 3n], 8n],
      [[0n, 0n, 0n, -12n], 12n],
    ],
  },
  {
    id: 'median',
    group: 'functions',
    signature: 'median(a: Int, b: Int, c: Int): Int',
    description: 'Return the middle value after sorting the three arguments. Count duplicate values separately.',
    examples: [
      [[-3n, 0n, 7n], 0n],
      [[1n, 7n, 3n], 3n],
      [[7n, -3n, -1n], -1n],
      [[5n, 2n, 8n], 5n],
      [[6n, 9n, 0n], 6n],
      [[9n, 7n, -1n], 7n],
      [[4n, 4n, 3n], 4n],
      [[-5n, 7n, -5n], -5n],
      [[1n, 6n, 6n], 6n],
    ],
  },
  {
    id: 'billing',
    group: 'functions',
    signature: 'billing(units: Nat, member: Bool): Nat',
    description:
      'The first 3 units are free. Units 4 through 10 cost 2 each, subsequent units cost 5 each. Members receive 4 off the total with a floor of zero.',
    examples: [
      [[0n, false], 0n],
      [[3n, true], 0n],
      [[4n, false], 2n],
      [[4n, true], 0n],
      [[5n, true], 0n],
      [[9n, true], 8n],
      [[10n, false], 14n],
      [[11n, true], 15n],
      [[20n, false], 64n],
    ],
  },
  {
    id: 'overlap',
    group: 'functions',
    signature: 'overlap(a: Int, b: Int, c: Int, d: Int): Int',
    description:
      'Return the length of the intersection of half-open intervals [a,b) and [c,d). A reversed or empty interval has length zero.',
    examples: [
      [[0n, 5n, 3n, 7n], 2n],
      [[-8n, 0n, -5n, -1n], 4n],
      [[1n, 6n, -2n, 4n], 3n],
      [[-2n, 0n, 0n, 4n], 0n],
      [[8n, 10n, 1n, 2n], 0n],
      [[5n, 2n, 0n, 8n], 0n],
      [[0n, 9n, 6n, 2n], 0n],
      [[-3n, 3n, -3n, 3n], 6n],
    ],
  },
  {
    id: 'point',
    group: 'data',
    signature: 'rotate(p: Point): Point',
    description:
      'Declare public record Point with fields x: Int and y: Int. Rotate p 90 degrees counterclockwise around the origin in Cartesian coordinates.',
    examples: [
      [[point(1n, 0n)], point(0n, 1n)],
      [[point(3n, -1n)], point(1n, 3n)],
      [[point(-4n, 2n)], point(-2n, -4n)],
      [[point(0n, 0n)], point(0n, 0n)],
    ],
  },
  {
    id: 'parcel',
    group: 'data',
    signature: 'fee(p: Parcel): Nat',
    description:
      'Declare public enum Parcel with variants Letter, Box(Nat), Tube(Nat,Nat). Charge 2 for a letter, 3 plus box weight, or 4 plus tube length times diameter.',
    examples: [
      [[variant('Letter')], 2n],
      [[variant('Box', 0n)], 3n],
      [[variant('Box', 9n)], 12n],
      [[variant('Tube', 3n, 5n)], 19n],
      [[variant('Tube', 0n, 2n)], 4n],
    ],
  },
  {
    id: 'queue',
    group: 'data',
    signature: 'peek(queue: List<String>, index: Nat): Option<String>',
    description: 'Return the item at zero-based index counting from the back of queue, or None if out of range.',
    examples: [
      [[[], 0n], variant('None')],
      [[['a'], 1n], variant('None')],
      [[['x', 'y', 'z'], 0n], variant('Some', 'z')],
      [[['', 'y'], 1n], variant('Some', '')],
      [[['x', 'y', 'z'], 1n], variant('Some', 'y')],
      [[['x'], 999n], variant('None')],
    ],
  },
  {
    id: 'roster',
    group: 'data',
    signature: 'attendance(roster: Set<String>, name: String, present: Bool): Nat',
    description:
      'Return the size of the roster after marking name present or absent as requested. Names are case sensitive.',
    examples: [
      [[{ set: [] }, 'A', true], 1n],
      [[{ set: [] }, 'A', false], 0n],
      [[{ set: ['A', 'B'] }, 'A', true], 2n],
      [[{ set: ['A', 'B'] }, 'B', false], 1n],
      [[{ set: ['A', 'B'] }, 'a', true], 3n],
      [[{ set: ['A', 'B'] }, 'C', false], 2n],
    ],
  },
  {
    id: 'cache',
    group: 'data',
    signature: 'lookup(cache: Map<String,Nat>, key: String, limit: Nat): Result<Nat,String>',
    description:
      'Return Err("missing") when key is absent, Err("large") when its value exceeds limit, and Ok of the stored value otherwise.',
    examples: [
      [[{ map: [] }, 'a', 0n], variant('Err', 'missing')],
      [[{ map: [['a', 0n]] }, 'a', 0n], variant('Ok', 0n)],
      [[{ map: [['a', 2n]] }, 'a', 7n], variant('Ok', 2n)],
      [
        [
          {
            map: [
              ['a', 2n],
              ['b', 6n],
            ],
          },
          'b',
          5n,
        ],
        variant('Err', 'large'),
      ],
      [
        [
          {
            map: [
              ['a', 2n],
              ['b', 6n],
            ],
          },
          'b',
          6n,
        ],
        variant('Ok', 6n),
      ],
      [[{ map: [['a', 2n]] }, 'A', 20n], variant('Err', 'missing')],
    ],
  },
  {
    id: 'route',
    group: 'data',
    signature: 'move(p: Point, direction: Move): Point',
    description:
      'Declare public record Point with x: Int and y: Int and public enum Move with Origin, East(Int), North(Int). Origin resets both coordinates to zero. East adds its offset to x, North adds its offset to y.',
    examples: [
      [[point(9n, -4n), variant('Origin')], point(0n, 0n)],
      [[point(-3n, 1n), variant('East', -2n)], point(-5n, 1n)],
      [[point(5n, -2n), variant('North', 8n)], point(5n, 6n)],
      [[point(0n, 4n), variant('North', -4n)], point(0n, 0n)],
    ],
  },
  {
    id: 'debit',
    group: 'contracts',
    signature: 'debit(balance: Nat, amount: Nat): Nat',
    description: 'Accept a positive amount no greater than balance. Return balance after deducting amount.',
    examples: [
      [[1n, 1n], 0n],
      [[12n, 5n], 7n],
      [[4n, 4n], 0n],
      [[500n, 1n], 499n],
    ],
    rejected: [
      [0n, 0n],
      [4n, 0n],
      [3n, 4n],
      [0n, 8n],
    ],
  },
  {
    id: 'successor',
    group: 'contracts',
    signature: 'successor(slot: Nat, count: Nat): Nat',
    description:
      'Accept only slot below count. Return the next zero-based slot in a ring of count slots, wrapping to zero.',
    examples: [
      [[0n, 1n], 0n],
      [[0n, 4n], 1n],
      [[2n, 4n], 3n],
      [[3n, 4n], 0n],
    ],
    rejected: [
      [0n, 0n],
      [4n, 4n],
      [8n, 3n],
    ],
  },
  {
    id: 'discount',
    group: 'contracts',
    signature: 'discount(price: Nat, coupon: Nat, active: Bool): Nat',
    description:
      'Price must be positive. Only active coupons must be at most price. Deduct the coupon when active, otherwise return price unchanged.',
    examples: [
      [[10n, 10n, true], 0n],
      [[12n, 3n, true], 9n],
      [[2n, 9n, false], 2n],
      [[1n, 0n, true], 1n],
    ],
    rejected: [
      [0n, 0n, true],
      [0n, 5n, false],
      [10n, 11n, true],
    ],
  },
  {
    id: 'interval',
    group: 'contracts',
    signature: 'distance(low: Int, high: Int, x: Int): Int',
    description:
      'Require low at most high. Return the shortest distance from x to the closed interval [low,high], zero inside.',
    examples: [
      [[-5n, -1n, -9n], 4n],
      [[1n, 5n, 6n], 1n],
      [[-2n, 9n, 0n], 0n],
      [[3n, 3n, 3n], 0n],
      [[4n, 4n, -5n], 9n],
    ],
    rejected: [
      [1n, 0n, 1n],
      [-2n, -3n, 8n],
    ],
  },
  {
    id: 'transfer',
    group: 'contracts',
    signature: 'receive(held: Nat, incoming: Nat, capacity: Nat): Nat',
    description:
      'Accept held at most capacity and strictly positive incoming. Return the amount received, taking as much of incoming as fits in the remaining capacity.',
    examples: [
      [[1n, 4n, 10n], 4n],
      [[7n, 5n, 10n], 3n],
      [[7n, 3n, 10n], 3n],
      [[5n, 1n, 5n], 0n],
      [[0n, 3n, 0n], 0n],
    ],
    rejected: [
      [5n, 0n, 8n],
      [6n, 1n, 5n],
      [0n, 0n, 0n],
    ],
  },
  {
    id: 'remainder',
    group: 'contracts',
    signature: 'remainder(total: Nat, first: Nat, second: Nat): Nat',
    description:
      'Reserve first then second from total. Accept only if both reservations are positive and their sum fits. Return the unreserved amount.',
    examples: [
      [[2n, 1n, 1n], 0n],
      [[9n, 2n, 4n], 3n],
      [[9n, 8n, 1n], 0n],
      [[17n, 5n, 1n], 11n],
    ],
    rejected: [
      [10n, 0n, 2n],
      [9n, 1n, 0n],
      [5n, 4n, 2n],
      [2n, 3n, 1n],
      [0n, 0n, 0n],
    ],
  },
  {
    id: 'shipping',
    group: 'edits',
    signature: 'shipping(weight: Nat, rush: Bool): Nat',
    description: 'Charge 5 through weight 3 inclusive, then 2 per additional unit. Rush always adds 7.',
    examples: [
      [[0n, true], 12n],
      [[2n, false], 5n],
      [[3n, true], 12n],
      [[4n, false], 7n],
      [[8n, true], 22n],
    ],
  },
  {
    id: 'mirror',
    group: 'edits',
    signature: 'mirror(p: Point): Point',
    description: 'Keep public record Point with x: Int and y: Int. Reflect the point across the vertical axis.',
    examples: [
      [[point(3n, 0n)], point(-3n, 0n)],
      [[point(-2n, 7n)], point(2n, 7n)],
      [[point(0n, -4n)], point(0n, -4n)],
    ],
  },
  {
    id: 'bounds',
    group: 'edits',
    signature: 'offset(base: Nat, index: Nat, limit: Nat): Nat',
    description:
      'Accept base at most index and index strictly below limit. Return the zero-based offset of index relative to base.',
    examples: [
      [[0n, 0n, 1n], 0n],
      [[3n, 3n, 8n], 0n],
      [[5n, 8n, 9n], 3n],
      [[1n, 4n, 8n], 3n],
    ],
    rejected: [
      [3n, 2n, 8n],
      [3n, 8n, 8n],
      [0n, 0n, 0n],
      [1n, 5n, 4n],
    ],
  },
];
