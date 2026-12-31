# Dunlin language guide

A program declares functions, structs, enums and machines. Put `pub` before a declaration to expose it. Functions compute values. Machines describe how actions transform state.

## Using Rust as a reference

Use Rust syntax for `pub fn` signatures, immutable `let` bindings and the final expression of a block. The same conventions apply to `if` and `else` expressions, `match` arms, struct literals with `..base` and enum paths such as `Change::Keep`. Line and block comments use Rust delimiters. Block comments end at the first closing delimiter.

Dunlin has its own type and evaluation rules. Integers are `Nat` or `Int`. Quoted text has type `String`. Create empty collections with `[]`, `emptySet()` or `emptyMap()` in a typed context. There is no ownership syntax, `return`, `mut`, loop or recursion. Contracts (`requires`, `ensures`) and machines with simultaneous updates are Dunlin constructs.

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
  state { current: Nat = 0, previous: Nat = 0, limit: Nat = 10 }

  action bump(amount: Nat) {
    let total = current + amount;
    requires total > current;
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

Start each machine with a `state` block. Give every field a type and an initial expression. Initializers cannot read state fields.

An action evaluates its `let` bindings and `requires` guards in source order. Each binding is visible to all later clauses and to `next`. A false guard rejects the action immediately and skips all remaining expressions. For example, put `requires stock >= cost;` before `let remaining = stock - cost;` to prevent a natural number underflow. The type checker checks every clause, including those skipped at runtime.

End each action with one `next` block. All updates read the same input state. Each field may appear at most once. Omitted fields retain their values, so `next {}` accepts an action without changing state.

Starting from zero, `bump(3)` sets `current` to 3 and `previous` to 0. A second action `bump(8)` sets them to 10 and 3. The limit stays at 10. The terminal condition now holds, so further actions are rejected. A view reads state without changing it. The runtime exposes views declared with `pub view`.

Named invariants must hold after initialization, on input states and after every accepted action. A violation raises `INVARIANT`. A machine may omit `terminal` or supply one Boolean condition. See [Exploring a machine](exploration.md) to check a finite set of action inputs.

## Source conventions and limits

Names are case-sensitive and match `[A-Za-z_][A-Za-z_0-9]*`. Decimal integers match `[0-9]+`, including leading zeros. A minus sign is a separate operator. A string is a double-quoted JSON string on one line.

Whitespace and comments separate tokens. A `//` comment ends at the next carriage return, line feed or end of input. A `/*` comment ends at the first `*/`. Comments do not nest. Diagnostics count lines and columns from one. CR, LF and CRLF each advance one line. Columns count UTF-16 code units.

Operators use the longest matching token. Inside a type annotation the closing `>` may touch an assignment sign. For example, `let xs:List<Nat>=[];` binds an empty list. In an expression, `x>=0` compares two numbers.

Programs have no loops, recursive calls or I/O. Evaluation limits include 4,096 bits of integer magnitude, 256 levels of expression nesting and a budget of 100,000 units per public operation. Exceeding a limit raises `LIMIT`.

### Keywords and names

Keywords are contextual. The parser accepts any identifier where it expects a name, including a field after a dot. For example, `state.next` reads the field named `next` on the value named `state`. Some words have priority in specific positions.

- At the start of an expression, `if` and `match` introduce expressions, and `true` and `false` are literals. Avoid these four names for values you need to reference directly.
- At the start of a block or immediately after a local binding, `let` introduces a binding. In an action, `let` and `requires` introduce clauses and `next` introduces the updates.
- In a postcondition, `result` names the returned value. In a pattern, `_` ignores a payload or covers the remaining cases.

The type checker reserves `Bool`, `Nat`, `Int`, `String`, `List`, `Set`, `Map`, `Option`, `Result`, `Some`, `None`, `Ok` and `Err` as top-level names. Every top-level declaration needs a unique name.

## Grammar

Quoted text stands for literal tokens. Parentheses group alternatives. The suffixes `?` and `*` mean optional and zero or more. `items(X)` means `X ("," X)* ","?`. A sequence written as `items(X)?` may be empty.

```text
program     = ("pub"? declaration)*
declaration = "struct" name fields
            | "enum" name "{" items(variant)? "}"
            | "fn" function
            | "machine" name "{" "state" "{" items(stateField)? "}" member* "}"
variant     = name ("(" items(type)? ")")?
type        = name ("<" items(type) ">")?
field       = name ":" type
stateField  = field "=" expression
fields      = "{" items(field)? "}"
params      = "(" items(field)? ")"
function    = name params "->" type requires* ensures* block
requires    = "requires" expression ";"
ensures     = "ensures" expression ";"
block       = "{" binding* expression "}"
binding     = "let" name (":" type)? "=" expression ";"
member      = "action" name params "{" (requires | binding)* "next" values "}"
            | "pub"? "view" function
            | "invariant" name block
            | "terminal" block
values      = "{" items(entry)? "}"
entry       = name ":" expression
```

A machine permits at most one `terminal` member. The type checker requires at least one variant per enum and checks type argument counts.

```text
expression  = unary (binaryOperator unary)*
unary       = ("!" | "-")* primary ("." name args?)*
primary     = integer | string | "true" | "false"
            | "(" expression ")" | "[" items(expression)? "]"
            | block | conditional | "match" expression "{" items(arm) "}"
            | qualified (args | record)?
qualified   = name ("::" name)?
args        = "(" items(expression)? ")"
record      = "{" items(entry)? "}"
            | "{" (entry ",")* ".." expression ","? "}"
conditional = "if" expression block "else" (block | conditional)
arm         = qualified ("(" items(name)? ")")? "=>" expression
```

Use the precedence table above for `binaryOperator` and grouping. A brace after a name starts a record when the first tokens inside are `name :`, `..` or the closing brace. In `if ready { 1 } else { 0 }`, the brace starts the first branch. In `match value { Some(x) => x, None => 0 }`, it starts the arms.
