# Exploring a machine

## Verification

Use `dunlinc --check FILE` for syntax and types. To prove function contracts see `dunlinc docs contracts.proof`. Use `dunlinc --verify FILE DOMAIN.json` for machines.

The explorer checks every state reachable by repeating a finite set of concrete action calls in any order. The set of calls is the **input domain**. It determines which transitions are checked and which states count as deadlocks.

Supply a JSON object such as `{"machine":"Counter","inputs":[{"action":"bump","args":[1]}]}`. The CLI accepts boolean, string and safe integer arguments. Use `{"integer":"9007199254740993"}` for a larger integer.

In TypeScript call `explore(program, machine, inputs, budget)` with a parsed program, a public machine name and an array of `{ action, args }` objects. The API accepts Dunlin `Value` arguments, including `bigint`, records and collections. Each action name, arity and argument type is validated even if the initial state is terminal. Invalid inputs raise `DunlinError`.

### Example

Save this program as `counter.dunlin`.

```dunlin
pub machine Counter {
  state { n: Nat = 0 }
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

Run `dunlinc --verify counter.dunlin domain.json`. It reports `VIOLATION` with reason `INVARIANT`. Two calls to `bump(2)` reach 4, skipping the terminal state at 3.

- Only `bump(1)` gives `EXHAUSTIVE` with four states. The terminal state rejects all calls.
- Only `bump(0)` gives `DEADLOCK` at the initial state because the guard fails.
- Set the state budget to 2 with only `bump(1)` to get `LIMIT`.

### Report

The explorer visits states breadth first. It counts each distinct valid state once, including the initial state. List order matters. Field order and insertion order in sets and maps do not affect equality.

| Status       | Meaning                                                                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `EXHAUSTIVE` | All reachable states and supplied calls were checked for this domain. Other arguments or actions could expose additional behavior.       |
| `VIOLATION`  | A runtime check failed or a nonterminal state had no accepted input. An accepted call that leaves the state unchanged counts as enabled. |
| `LIMIT`      | A resource limit stopped the search. The result is inconclusive.                                                                         |

For a violation, replay `trace` in order from the initial state. A failed transition includes the failing call. A deadlock trace ends at the blocked state. If initialization fails, the trace is empty. For a limit, `reason` names the resource and `trace` shows the path being explored.

The state budget defaults to 10,000 and accepts integers from 1 through 100,000. Each run also permits at most 100,000 attempted transitions and 8,000,000 UTF-16 code units of encoding work across states, nested values and attempted inputs. Domain validation shares a single [runtime budget](language.md#limits). Use `dunlinc docs syntax.limits` for the evaluation and integer bounds. Each runtime operation during the search has its own budget.
