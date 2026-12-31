const expressions =
  'Rust expressions. Immutable let, final expression, no return, loops or recursion. Nat unsigned, Int signed, Bool, String. No mixing types. Operators + - * == != < <= > >= ! && ||.';
const example = 'pub fn lower(a: Nat, b: Nat) -> Nat { let pick = a < b; if pick { a } else { b } }';

const operations =
  'List<T> .at(i) .append(x), Set<T> .add(x) .contains(x), Map<K,V> .get(k) .put(k,v). All have .size(). Sets and maps have .remove(k). Lookups yield Option. Updates return new values.';

export const examples = {
  functions: `${expressions}
${example}`,
  data: `Rust syntax. No return, mutation or imports. Nat unsigned, Int signed, Bool. Quoted text is String.
Declare records with struct.
pub struct Pair { x: Int, y: Int }
pub fn swap(p: Pair) -> Pair { Pair { x: p.y, y: p.x } }
pub enum Item { Empty, Full(Nat) }
match v { Item::Empty => 0, Item::Full(n) => n }
Option<T> has Some(x), None. Result<T,E> has Ok(x), Err(e).
${operations}`,
  edits:
    'Keep the given Dunlin syntax. Rust expressions, no return. Nat subtraction must stay nonnegative. Every next field reads the old state.',
  syntax: `Functions use Rust-style signatures, immutable let bindings and a final expression.
pub fn lower(a: Nat, b: Nat) -> Nat { if a < b { a } else { b } }
No mut, loops, return or recursion. Int and Nat never mix. Operators are + - * == != < <= > >= ! && ||.
pub enum Box { Nothing, Item(Int) }
pub fn read(b: Box) -> Int { match b { Box::Nothing => 0, Box::Item(n) => n } }`,
  contracts: `${expressions}
pub fn spend(n: Nat, fee: Nat) -> Nat
  requires n >= fee;
  ensures result + fee == n;
{ n - fee }
Use if b { x } else { y }. Nat subtraction must stay nonnegative, including in contracts.`,
  machines: `Rust expression syntax. No return or conversions. "" is String. Nat unsigned. + - * == != < <= > >= ! && ||.
pub machine Meter {
  state { x: Nat = 0, old: Nat = 0 }
  action add(n: Nat) { requires n > 0; let k = x + n; next { x: if k > 10 { 10 } else { k }, old: x } }
  pub view read() -> Nat { x }
  invariant ordered { x >= old }
  terminal { x >= 10 }
}
End with one next using old fields. Omitted fields persist. "Add only if positive" means requires n > 0; reject via guards. Terminal rejects all. Encode all state constraints in invariants.`,
  collections: `Collections are immutable. Use List<T> with [], .at(index), .append(x), .contains(x). Use Set<T> with emptySet(), .add(x), .remove(x), .contains(x). Use Map<K,V> with emptyMap(), .get(k), .put(k,v), .remove(k). Use .size() on strings and collections. Both .at and .get return Option<T>. Supply a type for empty values.
pub fn first(ns: List<Nat>) -> Nat { match ns.at(0) { Some(n) => n, None => 0 } }`,
};

const constructors =
  'List<T> [a,b], Set<T> emptySet(), Map<K,V> emptyMap(). Empty values need a type, e.g. xs: List<Nat> = [].';

export const topics = {
  ...examples,
  contracts: `${examples.contracts}
--prove checks public functions with ensures. Use only Nat, Int, Bool, operators, let and if. No calls, match or records. Require PROVED. VACUOUS means no input meets the preconditions.`,
  data: `${examples.data}
${constructors}`,
  machines: `${examples.machines}
${constructors}
${operations}
match m.get(k) { Some(v) => v, None => 0 }`,
};
