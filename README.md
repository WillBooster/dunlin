# Dunlin

[![Test](https://github.com/WillBooster/dunlin/actions/workflows/test.yml/badge.svg)](https://github.com/WillBooster/dunlin/actions/workflows/test.yml)
[![wbfy](https://img.shields.io/badge/wbfy-22.23.3-1e90ff.svg)](https://github.com/WillBooster/shared/tree/main/packages/wbfy)

Dunlin lets coding agents describe pure calculations and state transitions. The same checked program runs in Bun, feeds a bounded state explorer and supplies arithmetic contracts to a theorem prover.

## Install

Use Bun 1.5 or later for the CLI and TypeScript API. Only `--prove` needs Z3 on your PATH.

```sh
bun add https://github.com/WillBooster/dunlin/releases/download/v0.1.0/willbooster-dunlin-0.1.0.tgz
bun run dunlinc docs
```

This installs `@willbooster/dunlin` from [GitHub Releases](https://github.com/WillBooster/dunlin/releases).

With the binary on PATH, a project's agent instructions can be one line.

> Use `dunlinc docs` to learn Dunlin.

The command returns a short index. Pick a topic such as `dunlinc docs machines`, or jump directly to `dunlinc docs machines.next`. The `guide` field contains just that page and links to its details. A compiler diagnostic's `docs` field suggests a command to run. Common syntax and type errors open a compact repair guide with `dunlinc docs diagnostics`.

The CLI embeds the [language guide](docs/language.md) and [exploration guide](docs/exploration.md) for offline use. The [compact reference](docs/agent.md) fits in a single prompt.

## Run a program

From the repository root run the following commands.

```sh
bun install --frozen-lockfile
bun run dunlinc --check examples/stock.dunlin
bun run dunlinc --call examples/stock.dunlin sell '[7,3]'
bun run dunlinc --verify examples/stock.dunlin examples/orders.json
bun run dunlinc --prove examples/stock.dunlin
```

The sale returns four items in stock. The explorer visits six states for orders of one or two items. The prover checks the stock equation for every pair of natural numbers satisfying the precondition.

```dunlin
pub fn sell(stock: Nat, count: Nat) -> Nat
  requires count <= stock;
  ensures result + count == stock;
{
  stock - count
}
```

Use `--inspect FILE` for public declarations, contracts and ordered action clauses. The short `--help-topic` references remain available for the [syntax study](benchmarks/agentSyntax/README.md).

Pass `-` as the source file to read standard input. The CLI emits one JSON object and exits unsuccessfully when `ok` is false. CLI inputs support booleans, strings, safe integers and exact integers written as `{"integer":"123"}`. Integer results always use the exact form.

## Embed in TypeScript

```ts
import { compile } from '@willbooster/dunlin';

const shelf = compile(await Bun.file('node_modules/@willbooster/dunlin/examples/stock.dunlin').text());
const before = shelf.init('Shelf');
const after = shelf.step('Shelf', before, 'order', [2n]);
if (after) console.log(shelf.view('Shelf', after, 'sold', []));
```

The API represents integers with bigint. A rejected action returns `undefined`. Contract violations raise a `DunlinError` with a code and source position.

Supply ordinary arrays and data objects. Treat inputs and returned values as immutable because nested values can be shared. When constructing a `Runtime` from a parsed program, leave the program unchanged for the lifetime of that runtime. The runtime caches type information by node identity. Build a fresh runtime after editing a copy.

## Verification limits

The explorer checks the supplied action arguments. A deadlock is relative to that domain. A limit or violation includes a trace. Choose a domain that covers the intended transitions.

The proof command checks public functions with postconditions. It translates Bool, Int, Nat, arithmetic, comparisons, Boolean logic, let bindings and conditionals into Z3 formulas. It checks for reachable natural subtraction underflow, including in contract expressions. PROVED covers mathematical integers and excludes runtime resource limits. A satisfiable failure query returns COUNTEREXAMPLE. Impossible preconditions yield VACUOUS. Unsupported constructs, time limits and missing solvers yield UNKNOWN. The command fails for an empty target list or any result other than PROVED.

## Development

Run `bun run verify` and `bun test`. See the [syntax study](benchmarks/agentSyntax/README.md) for blinded tasks, experimental grammars and scoring rules. Only the default syntax is exposed through the public compiler.

## License

[Apache License 2.0](LICENSE)
