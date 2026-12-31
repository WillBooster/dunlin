# Dunlin language guide

## Syntax

Rust-style `pub fn`, immutable `let`, trailing values, `if`, `match`, struct literals and enum paths. No `return`, `mut`, conversion, ownership, loops or recursion. Use `pub` to export functions, structs, enums and machines. See `dunlinc docs contracts` and `dunlinc docs machines` for Dunlin-specific declarations.

### Limits

Names are case-sensitive and match `[A-Za-z_][A-Za-z_0-9]*`. Decimal integers match `[0-9]+`, including leading zeros. A minus sign is a separate operator. A string is a double-quoted JSON string on one line.

Whitespace and comments separate tokens. A `//` comment ends at the next carriage return, line feed or end of input. A `/*` comment ends at the first `*/`. Comments do not nest. Diagnostics count lines and columns from one. CR, LF and CRLF each advance one line. Columns count UTF-16 code units.

Operators use the longest matching token. Inside a type annotation the closing `>` may touch an assignment sign. For example, `let xs:List<Nat>=[];` binds an empty list. In an expression, `x>=0` compares two numbers.

Programs have no loops, recursive calls or I/O. Evaluation limits include 4,096 bits of integer magnitude, 256 levels of expression nesting and a budget of 100,000 units per public operation. Exceeding a limit raises `LIMIT`.

### Names

Keywords are contextual. The parser accepts any identifier where it expects a name, including a field after a dot. For example, `state.next` reads the field named `next` on the value named `state`. Some words have priority in specific positions.

- At the start of an expression, `if` and `match` introduce expressions, and `true` and `false` are literals. Avoid these four names for values you need to reference directly.
- At the start of a block or immediately after a local binding, `let` introduces a binding. In an action, `let` and `requires` introduce clauses and `next` introduces the updates.
- In a postcondition, `result` names the returned value. In a pattern, `_` ignores a payload or covers the remaining cases.

The type checker reserves `Bool`, `Nat`, `Int`, `String`, `List`, `Set`, `Map`, `Option`, `Result`, `Some`, `None`, `Ok` and `Err` as top-level names. Every top-level declaration needs a unique name. Unlike Rust, a local binding cannot shadow a visible parameter, state field or earlier binding.

## Functions

```dunlin
pub fn lower(a: Nat, b: Nat) -> Nat {
  let pick = a < b;
  if pick { a } else { b }
}
```

Declare helpers such as `lower` yourself. For built-in operations such as list construction see `dunlinc docs collections`.

End each immutable `let` with a semicolon. Use `let price: Int = 10;` to guide inference. No shadowing, `return` or final semicolon.

## Contracts

```dunlin
pub fn remaining(stock: Nat, sold: Nat) -> Nat
  requires sold <= stock;
  ensures result + sold == stock;
{
  let left = stock - sold;
  left
}
```

For `dunlinc --prove -`, use only `Nat`, `Int`, `Bool`, operators, `let` and `if b { x } else { y }`. Guard unsigned subtraction in contracts too.

### Evaluation

End each clause with a semicolon. All `requires` clauses must hold before the body runs. All `ensures` clauses must hold afterward and may reference the parameters and `result`. Calling `remaining(7, 3)` yields 4. Calling `remaining(2, 3)` raises `PRECONDITION` before any subtraction. A failed postcondition raises `POSTCONDITION`.

### Proof

Install Z3 on `PATH`. Run `dunlinc --prove FILE` to check each public function with at least one `ensures`. Use only `Nat`, `Int`, `Bool`, comparisons, arithmetic, Boolean logic, `let` and `if`. Calls, `match` and records are outside this fragment.

- `PROVED` covers the stated postconditions and reachable `Nat` underflow using mathematical integers. Runtime resource limits still apply.
- `COUNTEREXAMPLE` means the solver found a possible failure. Check subtraction in the preconditions, body and postconditions.
- `VACUOUS` means no input satisfies all preconditions. Check for contradictory guards.
- `UNKNOWN` gives no decision. Check the reason for unsupported expressions, solver availability or a timeout.

Success requires a nonempty list of targets and `PROVED` for every one. For machines use `dunlinc docs verification`.

## Types

`Nat` unsigned, `Int` signed. No implicit conversions. `Bool` has `true` and `false`. `String` uses JSON quotes and escapes. Use `s.size()` to count Unicode code points. Both branches of `if ready { 1 } else { 0 }` need the same type. Only the chosen branch runs.

### Calls

Write calls as `f(x, y)` or `x.f(y)`. If a function shares a name with a built-in operation, the plain call selects the function and the method call selects the built-in operation. Use parentheses to group expressions.

### Numeric

`Nat` holds nonnegative integers. Subtracting a larger value raises `UNDERFLOW`. Guard the operation with `if` or `requires` before evaluating it. `Int` holds signed integers. Decimal literals default to `Nat` unless the context expects `Int`. Unary minus produces `Int`. Arithmetic operands must have the same type. Numbers have no built-in methods. Use `if a < b { a } else { b }` for the minimum.

```dunlin
pub fn distance(x: Nat, y: Nat) -> Nat {
  if x >= y { x - y } else { y - x }
}
```

### Operators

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

## Data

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

Supply all declared fields or use `..item` to copy omitted fields. Use `match map.get(k) { Some(x) => x, None => fallback }` for `Option<T>`. `Result<T,E>` has `Ok(x)` and `Err(e)`. When context gives no type, annotate `let x: Option<Nat> = None;` or `let r: Result<Nat,String> = Ok(1);`.

### Match

A `match` must cover every variant exactly once. All arms yield the same type. Bind payloads by name, ignore individual payloads with `_`, or use a final `_ => expression` for the remaining variants. Qualify user-defined alternatives with the enum name, as in `Change::Add(n)`.

```dunlin
pub fn unwrapOr(value: Option<Nat>, fallback: Nat) -> Nat {
  match value { Some(n) => n, None => fallback }
}
```

## Collections

```dunlin
pub fn firstOrZero(values: List<Nat>) -> Nat {
  match values.at(0) { Some(n) => n, None => 0 }
}
```

- `List<T>` uses `[]`, `.at(i)`, `.append(x)`, `.contains(x)`.
- `Set<T>` uses `emptySet()`, `.add(x)`, `.contains(x)`.
- `Map<K,V>` uses `emptyMap()`, `.get(k)`, `.put(k,v)`.

These constructors correspond to Rust’s `::new()`. Lookups yield `Option`. Updates return new values. Sets and maps have `.remove(k)`. All have `.size()`, as does `String`.

### Construction

Give empty collections an expected type through a binding, field, parameter or return type.

```dunlin
pub fn scores() -> Map<String, Nat> {
  let initial: Map<String, Nat> = emptyMap();
  initial.put("blue", 2)
}
```

Use `[1, 2]` for a list and `let xs: List<Nat> = [];` for an empty one. List indices start at zero. Both `at` and `get` return `None` for missing entries. `size()` returns a `Nat` for any collection or string. It counts Unicode code points in strings. Equality ignores insertion order for sets and maps.

## Machines

```dunlin
pub machine Counter {
  state { current: Nat = 0, previous: Nat = 0, limit: Nat = 10 }
  action bump(amount: Nat) {
    let total = current + amount;
    requires total > current;
    next { current: if total > limit { limit } else { total }, previous: current }
  }
  pub view read() -> Nat { current }
  invariant bounded { previous <= current && current <= limit }
  terminal { current == limit }
}
```

Initialize every field independently. Read bare names. Guards reject actions. One final `next` reads old values. Omitted fields persist. Terminal states reject all actions.

### Next

An action evaluates its `let` bindings and `requires` guards in source order. Each binding is visible to all later clauses and to `next`. A false guard rejects the action immediately and skips all remaining expressions. For example, put `requires stock >= cost;` before `let remaining = stock - cost;` to prevent a natural number underflow. The type checker checks every clause, including those skipped at runtime.

End each action with one `next` block. All updates read the same input state. Each field may appear at most once. Omitted fields retain their values, so `next {}` accepts an action without changing state.

For the Counter in `dunlinc docs machines`, `bump(3)` sets `current` to 3 and `previous` to 0. A second action `bump(8)` sets them to 10 and 3. The limit stays at 10. The terminal condition now holds, so further actions are rejected.

### Invariants

Named Boolean invariants such as `invariant bounded { current <= limit }` must hold after initialization, on input states and after every accepted action. A violation raises `INVARIANT`. Use action guards to reject invalid inputs before an update can violate an invariant.

A machine may omit `terminal` or supply one Boolean condition. A true condition blocks further actions. The runtime exposes views declared with `pub view` even at a terminal state. See `dunlinc docs verification` to check a finite set of action inputs.

## Diagnostics

- `fn f(x: Nat) -> Nat { let y = x; y }`. No shadowing, loops or recursion. Pass all arguments, receiver first.
- `Nat` unsigned, `Int` signed, `Bool`, `String`. No conversions. `+ - *` need equal numeric types. `== != < <= > >= ! && ||`. Minimum via `if a < b { a } else { b }`.
- `List<T>` uses `[a,b]` `.at(i)` `.append(x)` `.contains(x)`. `Set<T>` uses `emptySet()` `.add(x)` `.contains(x)` `.remove(x)`. `Map<K,V>` uses `emptyMap()` `.get(k)` `.put(k,v)` `.remove(k)`. All plus strings have `.size()`.
- Unwrap via `match o { Some(x) => x, None => y }`. Annotate empty collections. Use `let o: Option<Nat> = None;` and `Result<T,E>` for `Ok(x)`, `Err(e)`.
- Structs need all fields or `P { x: 1, ..p }`. Enum `E::A(1)`.
- Initialize state fields independently. Elsewhere use bare names. End actions with `next { x: x + 1 }`.

No built-in `min`, `/`, `%`, `as`, `mut`, `return`, `xs[i]`, `Vec` or `X::new()`.

Declarations via `dunlinc docs` with `machines`, `contracts` or `data`.

### Inputs

Use `-` as the source path to read stdin, for example `dunlinc --check -`. Use `dunlinc --call FILE FUNCTION JSON_ARRAY` to call a public function.

Match the parameter count, order and types. Use `[1]` for one `Nat` and `["1"]` for one `String`. Pass a JSON array of booleans, strings and safe integers. For an exact integer use `{"integer":"9007199254740993"}`. The CLI cannot pass records, enums or collections as arguments. For these, call the function from Dunlin or use the TypeScript API.

For example, save the function from `dunlinc docs contracts` in `stock.dunlin` and run `dunlinc --call stock.dunlin remaining '[7,3]'`. The result is `{"integer":"4"}`.

## Edits

Read the public declarations with `dunlinc --inspect FILE`. Preserve signatures and invariants. Use Rust expressions with immutable `let` bindings and a trailing value. Guard `Nat` subtraction. Every `next` field reads the old state. Run `dunlinc --check FILE` after editing. For proof or state exploration see `dunlinc docs verification`.

## Grammar

Quotes mark literal tokens. Parentheses group alternatives. Suffixes `?` and `*` mean optional and zero or more. `items(X)` means `X ("," X)* ","?`.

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
```

The type checker requires a nonempty enum and checks type argument counts.

### Members

`items(X)` means `X ("," X)* ","?`. See `dunlinc docs grammar` for types and parameters.

```text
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

A machine permits at most one `terminal` member.

### Expressions

`items(X)` means `X ("," X)* ","?`. See `dunlinc docs grammar.members` for blocks.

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

See `dunlinc docs types.operators` for precedence. After a name, `{` opens a record before `name :`, `..` or `}`. It opens a branch in `if ready { 1 } else { 0 }` and the arms in `match value { None => 0, Some(x) => x }`.
