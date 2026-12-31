# Dunlin language guide

A program declares functions, structs, enums and machines. Put `pub` before a declaration to expose it. Functions compute values. Machines describe how actions transform state.

## Functions and contracts

```dunlin
pub fn remaining(stock: Nat, sold: Nat) -> Nat
  requires sold <= stock;
  ensures result + sold == stock;
{
  let left = stock - sold;
  left
}
```

A block contains zero or more immutable `let` bindings and ends with an expression. The final expression gives the block its value. Terminate each binding and contract clause with a semicolon. Use a type annotation when inference needs help, as in `let price: Int = 10;`. Local names cannot shadow existing bindings.

Every `requires` clause must hold before evaluation. Each `ensures` clause can use the parameters and `result`. Calling `remaining(7, 3)` yields `4`. Calling `remaining(2, 3)` raises `PRECONDITION` before the subtraction. A failed postcondition raises `POSTCONDITION`.

## Expressions and types

- `Nat` holds nonnegative integers. Subtracting a larger value raises `UNDERFLOW`. `Int` holds signed integers. Decimal literals default to `Nat` unless the context expects `Int`. Unary minus produces `Int`. Arithmetic operands must have the same type.
- `Bool` has two literals, `true` and `false`. `String` uses double quotes and JSON escapes.
- Both branches of `if ready { 1 } else { 0 }` must have the same type. Only the chosen branch runs.
- Write calls as `f(x, y)` or `x.f(y)`. If a function shares a name with a built-in operation, the plain call selects the function and the method call selects the built-in operation. Use parentheses to group expressions.

Operators in decreasing precedence are shown below. Binary operators at the same level group from left to right.

| Level                    | Operators         |
| ------------------------ | ----------------- |
| Field access and calls   | `.` and `()`      |
| Unary                    | `!` and `-`       |
| Multiplication           | `*`               |
| Addition and subtraction | `+` and `-`       |
| Numeric comparison       | `<` `<=` `>` `>=` |
| Structural equality      | `==` `!=`         |
| Logical AND              | `&&`              |
| Logical OR               | `\|\|`            |

## Records and alternatives

```dunlin
pub struct Stock { count: Nat, label: String }
pub enum Change { Keep, Add(Nat) }

pub fn adjust(item: Stock, change: Change) -> Stock {
  match change {
    Change::Keep => item,
    Change::Add(n) => Stock { count: item.count + n, ..item },
  }
}
```

Construct a complete value with `Stock { count: 3, label: "pens" }`. A final `..item` copies any omitted fields from the original value. For example, applying `Change::Add(2)` to that stock produces five pens and leaves the input unchanged.

A `match` must cover every variant exactly once. All arms yield the same type. Bind payloads by name, ignore individual payloads with `_`, or use a final `_ => expression` for the remaining variants.

- `Option<T>` holds `Some(value)` or `None`.
- `Result<T, E>` holds `Ok(value)` or `Err(error)`.

## Collections

```dunlin
pub fn firstOrZero(values: List<Nat>) -> Nat {
  match values.at(0) {
    Some(n) => n,
    None => 0,
  }
}

pub fn scores() -> Map<String, Nat> {
  let initial: Map<String, Nat> = emptyMap();
  initial.put("blue", 2)
}
```

Updates return a new collection. Give empty collections an expected type through a binding, field, parameter or return type.

| Type        | Construction   | Operations                                       |
| ----------- | -------------- | ------------------------------------------------ |
| `List<T>`   | `[1, 2]`, `[]` | `append(value)`, `contains(value)`, `at(index)`  |
| `Set<T>`    | `emptySet()`   | `add(value)`, `remove(value)`, `contains(value)` |
| `Map<K, V>` | `emptyMap()`   | `put(key, value)`, `remove(key)`, `get(key)`     |

List indices start at zero. Both `at` and `get` return an `Option` with `None` for missing entries. `size()` returns a `Nat` for any collection or string. It counts Unicode code points in strings. Equality ignores insertion order for sets and maps.

## Machines

```dunlin
pub machine Counter {
  state { current: Nat, previous: Nat, limit: Nat }
  init { current: 0, previous: 0, limit: 10 }

  action bump(amount: Nat) {
    requires amount > 0;
    let total = current + amount;
    next {
      current: if total > limit { limit } else { total },
      previous: current,
    }
  }

  pub view read() -> Nat { current }
  invariant bounded { previous <= current && current <= limit }
  terminal { current == limit }
}
```

Declare `state` first, then give every field an initial value in `init`. Initializers cannot read the other state fields. Actions check their guards and compute all `next` values from the same input state. Omitted fields retain their values. Each field may appear at most once per update.

Starting from zero, `bump(3)` sets `current` to 3 and `previous` to 0. A second action `bump(8)` sets them to 10 and 3. The limit stays at 10. The terminal condition now holds, so further actions are rejected. A false action guard also rejects the action. A view reads state without changing it. The runtime exposes views declared with `pub view`.

Named invariants must hold after initialization, on input states and after every accepted action. A violation raises `INVARIANT`. A machine may omit `terminal` or supply one Boolean condition. See [Exploring a machine](exploration.md) to check a finite set of action inputs.

## Source conventions and limits

Identifiers start with an ASCII letter or underscore and may also contain digits. Use `//` for line comments and `/* ... */` for block comments. Comma-separated lists allow a trailing comma. Diagnostics count lines and columns from one.

Programs have no loops, recursive calls or I/O. Evaluation limits include 4,096 bits of integer magnitude, 256 levels of expression nesting and a budget of 100,000 units per public operation. Exceeding a limit raises `LIMIT`.
