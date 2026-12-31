# Exploring a machine

The explorer checks every state reachable by repeating a finite set of concrete action calls in any order. The set of calls is the **input domain**. It determines which transitions are checked and which states count as deadlocks.

Save this program as `counter.dunlin`.

```dunlin
pub machine Counter {
  state { n: Nat }
  init { n: 0 }
  action bump(amount: Nat) {
    requires amount > 0;
    next { n: n + amount }
  }
  invariant bounded { n <= 3 }
  terminal { n == 3 }
}
```

Save the following input domain as `domain.json`.

```json
{
  "machine": "Counter",
  "inputs": [
    { "action": "bump", "args": [1] },
    { "action": "bump", "args": [2] }
  ],
  "budget": 100
}
```

Run `bun run dunlinc --verify counter.dunlin domain.json`. The command returns a `VIOLATION` with reason `INVARIANT`. Two calls to `bump(2)` reach 4 without passing through the terminal state at 3.

- Keep only `bump(1)` to get `EXHAUSTIVE` with four states. At 3 the machine automatically rejects further calls.
- Keep only `bump(0)` to get `DEADLOCK` at the initial state. Every supplied call fails its guard.
- Set the state budget to 2 with only `bump(1)` to get `LIMIT`. The explorer cannot finish within that budget.

The CLI accepts boolean, string and safe integer arguments. Use `{"integer":"9007199254740993"}` for a larger integer. The TypeScript API accepts Dunlin `Value` arguments, including `bigint`, records and collections.

## Reading a report

Call `explore(program, machine, inputs, budget)` with a parsed program, a public machine name and an array of `{ action, args }` objects. Each action name, arity and argument type is validated even if the initial state is terminal. Invalid inputs raise `DunlinError`.

The explorer visits states breadth first. It counts each distinct valid state once, including the initial state. List order matters. Field order and insertion order in sets and maps do not affect equality.

| Status       | Meaning                                                                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `EXHAUSTIVE` | All reachable states and supplied calls were checked for this domain. Other arguments or actions could expose additional behavior.       |
| `VIOLATION`  | A runtime check failed or a nonterminal state had no accepted input. An accepted call that leaves the state unchanged counts as enabled. |
| `LIMIT`      | A resource limit stopped the search. The result is inconclusive.                                                                         |

For a violation, replay `trace` in order from the initial state. A failed transition includes the failing call. A deadlock trace ends at the blocked state. If initialization fails, the trace is empty. For a limit, `reason` names the resource and `trace` shows the path being explored.

The state budget defaults to 10,000 and accepts integers from 1 through 100,000. Each run also permits at most 100,000 attempted transitions and 8,000,000 UTF-16 code units of encoding work across states, nested values and attempted inputs. Domain validation shares a single [runtime budget](language.md#source-conventions-and-limits). Each runtime operation during the search has its own budget.
