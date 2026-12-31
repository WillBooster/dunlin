# Dunlin

Use Rust syntax for function signatures, immutable `let` bindings, `if`, and trailing expressions. No `return`, imports or conversions. Quoted text is `String`.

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

Types include `Nat` (unsigned), `Int` (signed), `Bool`, `Option<T>` (`Some(x)`, `None`), `Result<T,E>` (`Ok(x)`, `Err(e)`). No mixing numeric types. Operators include `+ - * == != < <= > >= ! && ||`. No loops, mutation or recursion.

`List<T>` supports `.at(i)` and `.append(x)`. `Set<T>` supports `.add(x)`, `.remove(x)` and `.contains(x)`. `Map<K,V>` supports `.get(k)`, `.put(k,v)` and `.remove(k)`. Lookups yield `Option`. All support `.size()`. Updates return new values.

```dunlin
pub machine Meter {
  state { n: Nat = 0, old: Nat = 0 }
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

Use bare fields. Evaluate `let` and `requires` in order. A false guard rejects the action. One `next` reads old values. Omitted fields persist. Terminal states reject all actions.

Check with `bun run dunlinc --check FILE`. Get just one example with `--help-topic machines`.
