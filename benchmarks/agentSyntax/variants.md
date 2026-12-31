# Syntax variants

The benchmark parses five dialects into a shared syntax tree and uses one type checker and runtime. The [language guide](../../docs/language.md) describes the default `inline` dialect. Each example below represents the same machine. After a tick, `previous` receives the old count in every dialect.

## inline

Each state field has a type and a required initial expression. Initial expressions cannot read other state fields. Actions permit `let` and `requires` in any order before the final `next` block. A binding can supply a value to a later guard.

```dunlin
pub machine Counter {
  state { count: Nat = 0, previous: Nat = 0 }
  action tick() {
    let n = count + 1;
    next { count: n, previous: count }
  }
  pub view read() -> Nat { count }
}
```

## next

Declare the fields in `state` and supply initial expressions in `init`. A single `next` block lists the fields that change. Each entry uses a colon. In this dialect and the three below, all action guards precede local bindings.

```dunlin-next
pub machine Counter {
  state { count: Nat, previous: Nat }
  init { count: 0, previous: 0 }
  action tick() {
    let n = count + 1;
    next { count: n, previous: count }
  }
  pub view read() -> Nat { count }
}
```

## rust

Actions end with semicolon-terminated assignments. All right-hand sides read the input state.

```dunlin-rust
pub machine Counter {
  state { count: Nat, previous: Nat }
  init { count: 0, previous: 0 }
  action tick() {
    let n = count + 1;
    count = n;
    previous = count;
  }
  pub view read() -> Nat { count }
}
```

## classic

Begin with `core 1;`. Write records as `pub type Item = { id: Nat }` and qualified variants as `Status.Open`. In both dialects that use dotted variants, start enum names with an uppercase letter and local names with a lowercase letter. Use one line per contract clause, binding and assignment. Initializers also use assignments.

```dunlin-classic
core 1;
pub machine Counter {
  state { count: Nat, previous: Nat }
  init {
    count = 0
    previous = 0
  }
  action tick() {
    let n = count + 1
    count = n
    previous = count
  }
  pub view read() -> Nat { count }
}
```

## typescript

Use `export` for visibility, `function` for functions and `const` for bindings. Return types follow a colon. Functions and views end with an explicit return statement. Records use `export type Item = { id: Nat }` and qualified variants use `Status.Open`. Contract clauses, `if` expressions and `match` arms follow Dunlin syntax.

```dunlin-typescript
export machine Counter {
  state { count: Nat, previous: Nat }
  init { count: 0, previous: 0 }
  action tick() {
    const n = count + 1;
    count = n;
    previous = count;
  }
  export view read(): Nat { return count; }
}
```
