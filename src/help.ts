export const topics = {
  syntax: `Functions use Rust-style signatures, immutable let bindings and a final expression.
pub fn lower(a: Nat, b: Nat) -> Nat { if a < b { a } else { b } }
No mut, loops, return or recursion. Int and Nat never mix. Operators are + - * == != < <= > >= ! && ||.
pub enum Box { Nothing, Item(Int) }
pub fn read(b: Box) -> Int { match b { Box::Nothing => 0, Box::Item(n) => n } }`,
  contracts: `pub fn spend(n: Nat, fee: Nat) -> Nat
  requires n >= fee;
  ensures result + fee == n;
{ n - fee }
Check all clauses at runtime. --prove checks all public functions with ensures using Z3 for Nat, Int, Bool, let and if. Check for PROVED on every target. A contradictory precondition is VACUOUS.`,
  machines: `pub machine Meter {
  state { x: Nat, old: Nat }
  init { x: 0, old: 0 }
  action add(n: Nat) { requires n > 0; next { x: x + n, old: x } }
  pub view read() -> Nat { x }
  invariant ordered { x >= old }
  terminal { x >= 10 }
}
All updates read the previous state. Unspecified fields persist. A terminal state rejects every action. False guards reject without changing state.`,
  collections: `Collections are immutable. Use List<T> with [], .at(index), .append(x), .contains(x). Use Set<T> with emptySet(), .add(x), .remove(x), .contains(x). Use Map<K,V> with emptyMap(), .get(k), .put(k,v), .remove(k). Use .size() on strings and collections. Both .at and .get return Option<T>. Supply a type for empty values.
pub fn first(ns: List<Nat>) -> Nat { match ns.at(0) { Some(n) => n, None => 0 } }`,
};
