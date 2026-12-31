# Dunlin

Use Rust-style functions, immutable let bindings ending in semicolons and trailing expressions. No return.

```dunlin
pub fn spend(n: Nat, cost: Nat) -> Nat
  requires n >= cost;
  ensures result + cost == n;
{
  let rest = n - cost;
  rest
}
pub struct Pair { x: Int, y: Int }
pub enum Item { Empty, Full(Nat) }
```

Construct `Pair { x: 1, y: 2 }`. Use `if b { x } else { y }` and `match v { Empty => 0, Full(n) => n }`. Qualify variants with `Item::Empty`.

Types include Nat (unsigned), Int (signed), Bool, String, Option<T> (Some(x), None), Result<T,E> (Ok(x), Err(e)). No mixing numeric types. Operators include `+ - * == != < <= > >= ! && ||`. No loops, mutation or recursion.

List<T> supports at and append. Set<T> supports add, remove and contains. Map<K,V> supports get, put and remove. Lookups yield Option. All support size. Updates return new values.

```dunlin
pub machine Meter {
  state { n: Nat, old: Nat }
  init { n: 0, old: 0 }
  action tick() {
    requires n < 10;
    let k = n + 1;
    next { n: k, old: n }
  }
  pub view read() -> Nat { n }
  invariant ordered { old <= n }
  terminal { n == 10 }
}
```

Read fields by bare name. Every update reads the pre-action state. Omitted fields persist. False guards and terminal states reject actions.

Check with `bun run dunlinc --check FILE`. Use `--help-topic collections` for more.
