import type { MachineProblem } from './tasks';

export const machineProblems: MachineProblem[] = [
  {
    id: 'dial', group: 'machines', name: 'Dial', initial: { position: 0n },
    actions: ['up()', 'down()'], view: 'remaining(): Nat', initialView: 4n,
    description: 'Move one notch up or down, keeping position at most 4 and never below zero. Show distance to 4. Never terminal.',
    invalid: [[5n], [90n]],
    trace: [
      ['down', []], ['up', [], [1n], 3n], ['down', [], [0n], 4n], ['up', [], [1n], 3n],
      ['up', [], [2n], 2n], ['up', [], [3n], 1n], ['up', [], [4n], 0n], ['up', []], ['down', [], [3n], 1n],
    ],
  },
  {
    id: 'gate', group: 'machines', name: 'Gate', initial: { open: false, passes: 0n },
    actions: ['unlock()', 'cross()'], view: 'ready(): Bool', initialView: false,
    description: 'Unlock only when closed. Cross only when open, closing the gate and counting one pass. Show whether open. Terminal at 2 passes. Invariant limits passes to 2 and forbids an open gate at 2.',
    invalid: [[true, 2n], [false, 3n]],
    trace: [
      ['cross', []], ['unlock', [], [true, 0n], true], ['unlock', []], ['cross', [], [false, 1n], false],
      ['cross', []], ['unlock', [], [true, 1n], true], ['cross', [], [false, 2n], false, true], ['unlock', []],
    ],
  },
  {
    id: 'lamp', group: 'machines', name: 'Lamp', initial: { lit: false, charge: 2n },
    actions: ['toggle()', 'tick()'], view: 'light(): Nat', initialView: 0n,
    description: 'Toggle flips lit. Tick only while lit and consume one charge, switching off on the last tick. Show charge while lit, zero otherwise. Terminal at zero charge. Charge is at most 2 and a lit lamp has positive charge.',
    invalid: [[true, 0n], [false, 3n]],
    trace: [
      ['tick', []], ['toggle', [], [true, 2n], 2n], ['tick', [], [true, 1n], 1n], ['toggle', [], [false, 1n], 0n],
      ['tick', []], ['toggle', [], [true, 1n], 1n], ['tick', [], [false, 0n], 0n, true], ['toggle', []],
    ],
  },
  {
    id: 'tank', group: 'machines', name: 'Tank', initial: { level: 3n },
    actions: ['fill(n: Nat)', 'drain(n: Nat)'], view: 'space(): Nat', initialView: 7n,
    description: 'Capacity is 10. Fill adds n and drain removes n. Reject zero amounts, overflow and underflow. Show free capacity. Never terminal.',
    invalid: [[11n], [101n]],
    trace: [
      ['fill', [0n]], ['drain', [0n]], ['fill', [8n]], ['drain', [4n]], ['drain', [3n], [0n], 10n],
      ['drain', [1n]], ['fill', [10n], [10n], 0n], ['fill', [1n]], ['drain', [6n], [4n], 6n], ['fill', [3n], [7n], 3n],
    ],
  },
  {
    id: 'race', group: 'machines', name: 'Race', initial: { red: 0n, blue: 0n, redTurn: true },
    actions: ['run(isRed: Bool, n: Nat)'], view: 'lead(): Bool', initialView: false,
    description: 'Only the current runner can move. Advance that runner by 1 or 2 and switch turns even at the finish. Neither distance can exceed 4. Terminal when either reaches 4. Show whether red is strictly ahead.',
    invalid: [[5n, 0n, true], [1n, 5n, false]],
    trace: [
      ['run', [false, 1n]], ['run', [true, 0n]], ['run', [true, 3n]], ['run', [true, 1n], [1n, 0n, false], true],
      ['run', [true, 2n]], ['run', [false, 2n], [1n, 2n, true], false], ['run', [true, 2n], [3n, 2n, false], true],
      ['run', [false, 1n], [3n, 3n, true], false], ['run', [true, 2n]], ['run', [true, 1n], [4n, 3n, false], true, true],
      ['run', [false, 1n]],
    ],
    alternative: [
      ['run', [true, 1n], [1n, 0n, false], true], ['run', [false, 2n], [1n, 2n, true], false],
      ['run', [true, 1n], [2n, 2n, false], false], ['run', [false, 2n], [2n, 4n, true], false, true],
    ],
  },
  {
    id: 'vault', group: 'machines', name: 'Vault', initial: { misses: 0n, unlocked: false },
    actions: ['guess(code: Nat)', 'clear()'], view: 'left(): Nat', initialView: 3n,
    description: 'Guess 42 unlocks without changing misses. Other guesses increment misses. Clear only after a miss and reset misses to zero. Show remaining attempts out of 3. Terminal when unlocked or out of attempts. Misses cannot exceed 3 or reach 3 while unlocked.',
    invalid: [[4n, false], [3n, true]],
    trace: [
      ['clear', []], ['guess', [41n], [1n, false], 2n], ['clear', [], [0n, false], 3n],
      ['guess', [0n], [1n, false], 2n], ['guess', [42n], [1n, true], 2n, true], ['clear', []],
    ],
    alternative: [
      ['guess', [43n], [1n, false], 2n], ['guess', [43n], [2n, false], 1n],
      ['guess', [43n], [3n, false], 0n, true], ['guess', [42n]], ['clear', []],
    ],
  },
  {
    id: 'elevator', group: 'scenarios', name: 'Lift', initial: { floor: 0n, doors: false },
    actions: ['go(to: Nat)', 'open()', 'close()'], view: 'atLobby(): Bool', initialView: false,
    description: 'Serve floors 0 through 3. Go only to another valid floor with doors closed. Open only closed doors, close only open doors. Show whether doors are open on floor 0. Never terminal.',
    invalid: [[4n, false], [4n, true]],
    trace: [
      ['close', []], ['go', [0n]], ['go', [4n]], ['open', [], [0n, true], true], ['open', []], ['go', [2n]],
      ['close', [], [0n, false], false], ['go', [3n], [3n, false], false], ['open', [], [3n, true], false],
      ['go', [0n]], ['close', [], [3n, false], false], ['go', [0n], [0n, false], false],
    ],
  },
  {
    id: 'cart', group: 'scenarios', name: 'Cart', initial: { count: 0n, coupon: false, paid: false },
    actions: ['addItem()', 'apply()', 'pay()'], view: 'total(): Nat', initialView: 0n,
    description: 'Add one item up to 3. A nonempty cart can apply a coupon once or pay. A coupon or payment requires at least one item. Show 5 per item less 2 once with a coupon, including after payment. Payment sets paid and ends the session.',
    invalid: [[4n, false, false], [0n, true, false], [0n, false, true]],
    trace: [
      ['pay', []], ['apply', []], ['addItem', [], [1n, false, false], 5n], ['apply', [], [1n, true, false], 3n], ['apply', []],
      ['addItem', [], [2n, true, false], 8n], ['addItem', [], [3n, true, false], 13n], ['addItem', []],
      ['pay', [], [3n, true, true], 13n, true], ['pay', []],
    ],
    alternative: [['addItem', [], [1n, false, false], 5n], ['pay', [], [1n, false, true], 5n, true], ['addItem', []]],
  },
  {
    id: 'poll', group: 'scenarios', name: 'Poll', initial: { yes: 0n, no: 0n, closed: false },
    actions: ['vote(agree: Bool)', 'close()'], view: 'winning(): Bool', initialView: false,
    description: 'Record one yes or no per vote, up to 4 votes total. Close only after at least 2 votes. A closed poll must have at least 2 votes. Terminal exactly when closed. Show whether yes strictly outnumbers no.',
    invalid: [[3n, 2n, false], [0n, 1n, true], [5n, 0n, true]],
    trace: [
      ['close', []], ['vote', [true], [1n, 0n, false], true], ['close', []], ['vote', [false], [1n, 1n, false], false],
      ['vote', [false], [1n, 2n, false], false], ['vote', [true], [2n, 2n, false], false],
      ['vote', [false]], ['close', [], [2n, 2n, true], false, true], ['vote', [true]],
    ],
    alternative: [
      ['vote', [true], [1n, 0n, false], true], ['vote', [true], [2n, 0n, false], true],
      ['close', [], [2n, 0n, true], true, true], ['vote', [false]],
    ],
  },
  {
    id: 'library', group: 'scenarios', name: 'Loan', initial: { borrowed: false, days: 0n, renewed: false },
    actions: ['borrow()', 'tick()', 'renew()', 'giveBack()'], view: 'late(): Bool', initialView: false,
    description: 'Borrow only while available for 2 days. Other actions require a loan. Tick removes one day only if positive. Renew once before expiry, restoring 2 days. Give back resets all fields. Show whether borrowed with no days left. Never terminal. Days cannot exceed 2 and an available book has zero days and no renewal.',
    invalid: [[false, 1n, false], [false, 0n, true], [true, 3n, false]],
    trace: [
      ['tick', []], ['renew', []], ['giveBack', []], ['borrow', [], [true, 2n, false], false], ['borrow', []],
      ['tick', [], [true, 1n, false], false], ['renew', [], [true, 2n, true], false], ['renew', []],
      ['tick', [], [true, 1n, true], false], ['tick', [], [true, 0n, true], true], ['tick', []],
      ['giveBack', [], [false, 0n, false], false], ['borrow', [], [true, 2n, false], false],
      ['tick', [], [true, 1n, false], false], ['tick', [], [true, 0n, false], true], ['renew', []],
    ],
  },
  {
    id: 'auction', group: 'scenarios', name: 'Auction', initial: { high: 0n, bidder: '', sold: false },
    actions: ['bid(who: String, amount: Nat)', 'sell()'], view: 'winner(): String', initialView: '',
    description: 'Accept strictly higher bids from a nonempty name different from the current bidder. Store both amount and bidder. Sell at or above reserve 10, setting sold and ending bidding. Show the bidder only after sale, otherwise the empty string. Zero high and empty bidder must coincide. A sale requires reserve.',
    invalid: [[0n, 'A', false], [2n, '', false], [9n, 'B', true]],
    trace: [
      ['sell', []], ['bid', ['', 10n]], ['bid', ['A', 0n]], ['bid', ['A', 7n], [7n, 'A', false], ''],
      ['bid', ['A', 12n]], ['bid', ['B', 7n]], ['bid', ['B', 6n]], ['sell', []],
      ['bid', ['B', 10n], [10n, 'B', false], ''], ['sell', [], [10n, 'B', true], 'B', true], ['bid', ['C', 11n]],
    ],
    alternative: [['bid', ['Z', 27n], [27n, 'Z', false], ''], ['sell', [], [27n, 'Z', true], 'Z', true]],
  },
  {
    id: 'greenhouse', group: 'scenarios', name: 'Garden', initial: { water: 1n, growth: 0n, shade: false },
    actions: ['pour(n: Nat)', 'cover()', 'day()'], view: 'dry(): Bool', initialView: true,
    description: 'Water is capped at 4 and growth at 3. Pour adds a positive amount within capacity. Cover toggles shade. A day consumes 1 water in shade or 2 otherwise, requiring enough water, and increases growth by one. Show whether water is insufficient for a day. Terminal at growth 3.',
    invalid: [[5n, 0n, false], [2n, 4n, true]],
    trace: [
      ['day', []], ['pour', [0n]], ['pour', [4n]], ['pour', [3n], [4n, 0n, false], false], ['day', [], [2n, 1n, false], false],
      ['cover', [], [2n, 1n, true], false], ['day', [], [1n, 2n, true], false], ['cover', [], [1n, 2n, false], true],
      ['day', []], ['pour', [1n], [2n, 2n, false], false], ['day', [], [0n, 3n, false], true, true], ['cover', []],
    ],
    alternative: [['cover', [], [1n, 0n, true], false], ['day', [], [0n, 1n, true], true], ['day', []]],
  },
  {
    id: 'timer', group: 'edits', name: 'Timer', initial: { seconds: 3n, paused: false },
    actions: ['pause()', 'resume()', 'tick()'], view: 'running(): Bool', initialView: true,
    description: 'Pause only while active and resume only while paused. Tick subtracts one second only when active. Terminal at zero seconds. Show whether active, meaning unpaused with time left. Time cannot exceed 3 and paused requires time left.',
    invalid: [[4n, false], [0n, true]],
    trace: [
      ['resume', []], ['tick', [], [2n, false], true], ['pause', [], [2n, true], false], ['pause', []], ['tick', []],
      ['resume', [], [2n, false], true], ['tick', [], [1n, false], true], ['tick', [], [0n, false], false, true], ['pause', []],
    ],
  },
  {
    id: 'stock', group: 'edits', name: 'Stock', initial: { total: 5n, held: 0n },
    actions: ['reserve(n: Nat)', 'release(n: Nat)', 'ship(n: Nat)'], view: 'free(): Nat', initialView: 5n,
    description: 'Reserve available units by raising held. Release held units by lowering held. Ship held units by lowering both total and held. All amounts must be positive and fit. Held cannot exceed total and total cannot exceed 5. Show available units. Terminal when total reaches zero.',
    invalid: [[3n, 4n], [6n, 1n]],
    trace: [
      ['reserve', [0n]], ['ship', [1n]], ['release', [1n]], ['reserve', [3n], [5n, 3n], 2n],
      ['reserve', [3n]], ['release', [0n]], ['release', [4n]], ['release', [1n], [5n, 2n], 3n], ['ship', [0n]],
      ['ship', [3n]], ['ship', [2n], [3n, 0n], 3n], ['reserve', [3n], [3n, 3n], 0n], ['ship', [3n], [0n, 0n], 0n, true],
    ],
  },
  {
    id: 'wallet', group: 'edits', name: 'Wallet', initial: { cash: 6n, spent: 0n, frozen: false },
    actions: ['pay(n: Nat)', 'refund(n: Nat)', 'freeze()'], view: 'available(): Nat', initialView: 6n,
    description: 'Pay moves cash to spent. Refund reverses this even while frozen. Both require positive amounts within the source balance. Freeze toggles frozen and disables payment while frozen. Show zero while frozen, otherwise cash. Never terminal. Cash plus spent stays 6.',
    invalid: [[3n, 2n, false], [3n, 4n, true]],
    trace: [
      ['refund', [1n]], ['pay', [0n]], ['pay', [7n]], ['pay', [4n], [2n, 4n, false], 2n], ['freeze', [], [2n, 4n, true], 0n],
      ['pay', [1n]], ['refund', [0n]], ['refund', [5n]], ['refund', [2n], [4n, 2n, true], 0n], ['freeze', [], [4n, 2n, false], 4n],
      ['pay', [4n], [0n, 6n, false], 0n], ['refund', [6n], [6n, 0n, false], 6n],
    ],
  },
];
