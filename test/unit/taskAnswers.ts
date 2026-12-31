// Local calibration programs. The benchmark imports neither these examples nor this module.
import { renderExample } from '../../benchmarks/agentSyntax/starters';
import type { Dialect } from '../../src/ast';

export function taskAnswer(id: string, dialect: Dialect): string {
  const source = answers[id];
  if (!source) throw new Error(`Missing reference program for ${id}`);
  return renderExample(source, dialect);
}

const point = 'pub struct Point { x: Int, y: Int }';
const answers: Record<string, string> = {
  clamp: `fn clip(x: Int, lo: Int, hi: Int) -> Int { if x < lo { lo } else if x > hi { hi } else { x } }
pub fn clamp(x: Int, a: Int, b: Int) -> Int { if a < b { clip(x, a, b) } else { clip(x, b, a) } }`,
  leap: 'pub fn leap(start: Nat, jump: Nat, gap: Nat, end: Nat) -> Bool { start < gap && start + jump > gap && start + jump <= end }',
  taxi: `fn abs(n: Int) -> Int { if n < 0 { -n } else { n } }
pub fn taxi(x: Int, y: Int, u: Int, v: Int) -> Int { abs(u - x) + abs(v - y) }`,
  median: `fn between(x: Int, a: Int, b: Int) -> Bool { (a <= x && x <= b) || (b <= x && x <= a) }
pub fn median(a: Int, b: Int, c: Int) -> Int { if between(a,b,c) { a } else if between(b,a,c) { b } else { c } }`,
  billing: `fn cost(n: Nat) -> Nat { if n <= 3 { 0 } else if n <= 10 { (n - 3) * 2 } else { 14 + (n - 10) * 5 } }
pub fn billing(units: Nat, member: Bool) -> Nat { if !member { cost(units) } else if units <= 5 { 0 } else { cost(units) - 4 } }`,
  overlap: `fn length(lo: Int, hi: Int) -> Int { if hi > lo { hi - lo } else { 0 } }
pub fn overlap(a: Int, b: Int, c: Int, d: Int) -> Int { length(if a > c { a } else { c }, if b < d { b } else { d }) }`,
  point: `${point}
pub fn rotate(p: Point) -> Point { Point { x: -p.y, y: p.x } }`,
  parcel: `pub enum Parcel { Letter, Box(Nat), Tube(Nat, Nat) }
pub fn fee(p: Parcel) -> Nat { match p { Parcel::Letter => 2, Parcel::Box(w) => 3 + w, Parcel::Tube(l,d) => 4 + l * d } }`,
  queue:
    'pub fn peek(queue: List<String>, index: Nat) -> Option<String> { if index >= size(queue) { None } else { at(queue, size(queue) - index - 1) } }',
  roster:
    'pub fn attendance(roster: Set<String>, name: String, present: Bool) -> Nat { if present { size(add(roster, name)) } else { size(remove(roster, name)) } }',
  cache:
    'pub fn lookup(cache: Map<String,Nat>, key: String, limit: Nat) -> Result<Nat,String> { match get(cache, key) { None => Err("missing"), Some(n) => if n > limit { Err("large") } else { Ok(n) } } }',
  route: `${point}
pub enum Move { Origin, East(Int), North(Int) }
pub fn move(p: Point, direction: Move) -> Point { match direction { Move::Origin => Point { x: 0, y: 0 }, Move::East(e) => Point { x: p.x + e, ..p }, Move::North(n) => Point { y: p.y + n, ..p } } }`,
  debit:
    'pub fn debit(balance: Nat, amount: Nat) -> Nat requires amount > 0 && amount <= balance; ensures result + amount == balance; { balance - amount }',
  successor:
    'pub fn successor(slot: Nat, count: Nat) -> Nat requires slot < count; ensures (slot + 1 == count && result == 0) || (slot + 1 < count && result == slot + 1); { if slot + 1 == count { 0 } else { slot + 1 } }',
  discount:
    'pub fn discount(price: Nat, coupon: Nat, active: Bool) -> Nat requires price > 0 && (!active || coupon <= price); ensures (active && result + coupon == price) || (!active && result == price); { if active { price - coupon } else { price } }',
  interval:
    'pub fn distance(low: Int, high: Int, x: Int) -> Int requires low <= high; ensures (x < low && x + result == low) || (x > high && high + result == x) || (x >= low && x <= high && result == 0); { if x < low { low - x } else if x > high { x - high } else { 0 } }',
  transfer:
    'pub fn receive(held: Nat, incoming: Nat, capacity: Nat) -> Nat requires held <= capacity && incoming > 0; ensures result <= incoming && held + result <= capacity && (result == incoming || held + result == capacity); { if held + incoming <= capacity { incoming } else { capacity - held } }',
  remainder:
    'pub fn remainder(total: Nat, first: Nat, second: Nat) -> Nat requires first > 0 && second > 0 && first + second <= total; ensures result + first + second == total; { total - first - second }',
  dial: `pub machine Dial {
  state { position: Nat }
  init { position: 0 }
  action up() { requires position < 4; next { position: position + 1 } }
  action down() { requires position > 0; next { position: position - 1 } }
  pub view remaining() -> Nat { 4 - position }
  invariant bounded { position <= 4 }
  terminal { false }
}`,
  gate: `pub machine Gate {
  state { open: Bool, passes: Nat }
  init { open: false, passes: 0 }
  action unlock() { requires !open; next { open: true } }
  action cross() { requires open; next { passes: passes + 1, open: false } }
  pub view ready() -> Bool { open }
  invariant bounded { passes <= 2 && (!open || passes < 2) }
  terminal { passes == 2 }
}`,
  lamp: `pub machine Lamp {
  state { lit: Bool, charge: Nat }
  init { lit: false, charge: 2 }
  action toggle() { next { lit: !lit } }
  action tick() { requires lit; next { charge: charge - 1, lit: charge > 1 } }
  pub view light() -> Nat { if lit { charge } else { 0 } }
  invariant bounded { charge <= 2 && (!lit || charge > 0) }
  terminal { charge == 0 }
}`,
  tank: `pub machine Tank {
  state { level: Nat }
  init { level: 3 }
  action fill(n: Nat) { requires n > 0 && level + n <= 10; next { level: level + n } }
  action drain(n: Nat) { requires n > 0 && n <= level; next { level: level - n } }
  pub view space() -> Nat { 10 - level }
  invariant bounded { level <= 10 }
  terminal { false }
}`,
  race: `pub machine Race {
  state { red: Nat, blue: Nat, redTurn: Bool }
  init { red: 0, blue: 0, redTurn: true }
  action run(isRed: Bool, n: Nat) { requires isRed == redTurn && n >= 1 && n <= 2 && (if isRed { red } else { blue }) + n <= 4; next { red: if isRed { red + n } else { red }, blue: if isRed { blue } else { blue + n }, redTurn: !redTurn } }
  pub view lead() -> Bool { red > blue }
  invariant bounded { red <= 4 && blue <= 4 }
  terminal { red == 4 || blue == 4 }
}`,
  vault: `pub machine Vault {
  state { misses: Nat, unlocked: Bool }
  init { misses: 0, unlocked: false }
  action guess(code: Nat) { next { misses: if code == 42 { misses } else { misses + 1 }, unlocked: code == 42 } }
  action clear() { requires misses > 0; next { misses: 0 } }
  pub view left() -> Nat { 3 - misses }
  invariant bounded { misses <= 3 && (!unlocked || misses < 3) }
  terminal { misses == 3 || unlocked }
}`,
  elevator: `pub machine Lift {
  state { floor: Nat, doors: Bool }
  init { floor: 0, doors: false }
  action go(to: Nat) { requires !doors && to <= 3 && to != floor; next { floor: to } }
  action open() { requires !doors; next { doors: true } }
  action close() { requires doors; next { doors: false } }
  pub view atLobby() -> Bool { doors && floor == 0 }
  invariant served { floor <= 3 }
  terminal { false }
}`,
  cart: `pub machine Cart {
  state { count: Nat, coupon: Bool, paid: Bool }
  init { count: 0, coupon: false, paid: false }
  action addItem() { requires count < 3; next { count: count + 1 } }
  action apply() { requires count > 0 && !coupon; next { coupon: true } }
  action pay() { requires count > 0; next { paid: true } }
  pub view total() -> Nat { count * 5 - (if coupon { 2 } else { 0 }) }
  invariant bounded { count <= 3 && (count > 0 || (!paid && !coupon)) }
  terminal { paid }
}`,
  poll: `pub machine Poll {
  state { yes: Nat, no: Nat, closed: Bool }
  init { yes: 0, no: 0, closed: false }
  action vote(agree: Bool) { requires yes + no < 4; next { yes: if agree { yes + 1 } else { yes }, no: if agree { no } else { no + 1 } } }
  action close() { requires yes + no >= 2; next { closed: true } }
  pub view winning() -> Bool { yes > no }
  invariant bounded { yes + no <= 4 && (!closed || yes + no >= 2) }
  terminal { closed }
}`,
  library: `pub machine Loan {
  state { borrowed: Bool, days: Nat, renewed: Bool }
  init { borrowed: false, days: 0, renewed: false }
  action borrow() { requires !borrowed; next { borrowed: true, days: 2 } }
  action tick() { requires borrowed && days > 0; next { days: days - 1 } }
  action renew() { requires borrowed && !renewed && days > 0; next { renewed: true, days: 2 } }
  action giveBack() { requires borrowed; next { borrowed: false, days: 0, renewed: false } }
  pub view late() -> Bool { borrowed && days == 0 }
  invariant bounded { days <= 2 && (borrowed || (days == 0 && !renewed)) }
  terminal { false }
}`,
  auction: `pub machine Auction {
  state { high: Nat, bidder: String, sold: Bool }
  init { high: 0, bidder: "", sold: false }
  action bid(who: String, amount: Nat) { requires who != "" && who != bidder && amount > high; next { high: amount, bidder: who } }
  action sell() { requires high >= 10; next { sold: true } }
  pub view winner() -> String { if sold { bidder } else { "" } }
  invariant legal { (high == 0) == (bidder == "") && (!sold || high >= 10) }
  terminal { sold }
}`,
  greenhouse: `pub machine Garden {
  state { water: Nat, growth: Nat, shade: Bool }
  init { water: 1, growth: 0, shade: false }
  action pour(n: Nat) { requires n > 0 && water + n <= 4; next { water: water + n } }
  action cover() { next { shade: !shade } }
  action day() { requires water >= (if shade { 1 } else { 2 }); next { water: water - (if shade { 1 } else { 2 }), growth: growth + 1 } }
  pub view dry() -> Bool { water < (if shade { 1 } else { 2 }) }
  invariant capped { water <= 4 && growth <= 3 }
  terminal { growth == 3 }
}`,
  shipping:
    'pub fn shipping(weight: Nat, rush: Bool) -> Nat { 5 + (if weight > 3 { (weight - 3) * 2 } else { 0 }) + (if rush { 7 } else { 0 }) }',
  mirror: `${point}
pub fn mirror(p: Point) -> Point { Point { x: -p.x, y: p.y } }`,
  bounds:
    'pub fn offset(base: Nat, index: Nat, limit: Nat) -> Nat requires base <= index && index < limit; ensures result + base == index; { index - base }',
  timer: `pub machine Timer {
  state { seconds: Nat, paused: Bool }
  init { seconds: 3, paused: false }
  action pause() { requires !paused; next { paused: true } }
  action resume() { requires paused; next { paused: false } }
  action tick() { requires !paused; next { seconds: seconds - 1 } }
  pub view running() -> Bool { !paused && seconds > 0 }
  invariant bounded { seconds <= 3 && (!paused || seconds > 0) }
  terminal { seconds == 0 }
}`,
  stock: `pub machine Stock {
  state { total: Nat, held: Nat }
  init { total: 5, held: 0 }
  action reserve(n: Nat) { requires n > 0 && held + n <= total; next { held: held + n } }
  action release(n: Nat) { requires n > 0 && n <= held; next { held: held - n } }
  action ship(n: Nat) { requires n > 0 && n <= held; next { total: total - n, held: held - n } }
  pub view free() -> Nat { total - held }
  invariant bounded { held <= total && total <= 5 }
  terminal { total == 0 }
}`,
  wallet: `pub machine Wallet {
  state { cash: Nat, spent: Nat, frozen: Bool }
  init { cash: 6, spent: 0, frozen: false }
  action pay(n: Nat) { requires !frozen && n > 0 && n <= cash; next { cash: cash - n, spent: spent + n } }
  action refund(n: Nat) { requires n > 0 && n <= spent; next { cash: cash + n, spent: spent - n } }
  action freeze() { next { frozen: !frozen } }
  pub view available() -> Nat { if frozen { 0 } else { cash } }
  invariant conserved { cash + spent == 6 }
  terminal { false }
}`,
};
