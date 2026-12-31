# Agent syntax study

The study measures whether a shorter reference and explicit simultaneous updates help coding agents write correct programs. Agents receive a language reference and one task. They receive no tests, reference solutions or earlier trial history. A fresh working directory outside the checkout limits incidental project context. Vendor defaults and system prompts may vary.

The [five grammars](variants.md) produce one shared representation. The compiler exposes the inline grammar. Other dialects are internal controls. See [measurements](results.md) for the runs behind the choice.

| Variant | Grammar    | Reference supplied with the task                    |
| ------- | ---------- | --------------------------------------------------- |
| A       | classic    | Long guide with examples                            |
| B       | classic    | Short guide                                         |
| C       | rust       | Short guide with assignment updates                 |
| D       | typescript | Short guide with TypeScript-style declarations      |
| E       | next       | Short guide with simultaneous updates               |
| F       | next       | One topic and a signature in the target syntax      |
| G       | inline     | One topic with initial values in field declarations |
| H       | inline     | Explicit example of action rejection                |
| I       | inline     | Explicit record and string syntax                   |
| J       | inline     | Conditional value inside an update                  |
| K       | inline     | Live CLI topics, including collection constructors  |

For K, choose the topic from the task type before generating source. Use `edits` for corrections, `machines` for stateful behavior, `contracts` for proof tasks, `data` for compound values and `functions` for the remaining calculations. For example, use the `guide` value from `bun run dunlinc --help-topic data` and include the requested signature with `->` before its result. Each CLI topic is shorter than 300 tokens.

## Run

Install Z3 and sign in to the agent CLI being evaluated. Live trials consume account quota. Run each agent separately with `codex`, `claude` or `agy`.

```sh
bun run experiment --agent codex --variants ABCDE --tasks clamp,dial --repeat 1
bun run experiment --agent claude --variants AJ --split holdout --repeat 3
bun run experiment --agent agy --split transfer
```

Omit `--tasks` for every task in a split. Use `--split dev` for the 24 development tasks. Reserve `--split holdout` for the last two tasks in each of the six groups. The six independent `transfer` tasks support I, J and K. Use three repetitions for a full run. The runner rotates candidate order between tasks and repetitions. Keep CLI versions, model choices and reasoning effort fixed within each run.

Save stdout as JSON Lines. To aggregate records without invoking any agent, run the following command. Combining separate runs with the same agent, model, variant, split, task and repetition produces a duplicate trial error.

```sh
bun benchmarks/agentSyntax/summary.ts < benchmarks/agentSyntax/trials.jsonl
```

## Scoring

Each JSON line describes one trial. A compiler diagnostic permits up to three corrections with the previous source and that diagnostic. The agent receives no behavioral test feedback. Successful type checking followed by an oracle failure counts as a semantic error. Acceptance requires matching public signatures, independent boundary examples and state traces. Contract tasks also require rejection of wrong outputs and a symbolic proof with nonempty preconditions. Finite checks cannot establish correctness on every input.

Input and output counts use the same o200k_base tokenizer on the task text and returned source. They exclude vendor system prompts, reasoning, cache accounting and tool overhead. Treat them as a common measure of prompt size. Compare within each agent. Report initial pass rate, final pass rate, semantic errors and total input tokens across all attempts divided by successful trials. Zero successes have infinite cost. Track time separately. Disclose missing runs and infrastructure failures.

Before selecting a replacement, require at least 80% first-pass and 95% final success per agent, with no increase in semantic errors relative to A. Rank eligible candidates by input per success, then measured fees and elapsed time. Keep a provisional default when evidence is insufficient. The reference programs in the unit tests validate the scoring harness and are excluded from agent scores.

## Parser agreement

Use the [measured Wasm grammar](https://github.com/WillBooster/tree-sitter-dunlin/blob/8b2095ff06b7fe6a02e03e0938d5853e0fd948f6/tree-sitter-dunlin.wasm) with the pinned WillBooster Web Tree-sitter runtime. Run these commands from the Dunlin checkout to use the exact revision in the results.

```sh
mkdir -p .tmp
curl -fsSL https://raw.githubusercontent.com/WillBooster/tree-sitter-dunlin/8b2095ff06b7fe6a02e03e0938d5853e0fd948f6/tree-sitter-dunlin.wasm -o .tmp/measured.wasm
bun benchmarks/agentSyntax/compare.ts .tmp/measured.wasm
```

The checker starts with the 36 reference programs. Supply a directory as a second argument to include additional valid `.dunlin` files. For each token the checker tries deletion, duplication and replacement with a contextual keyword or a comma. It deduplicates the resulting sources and compares syntax acceptance. Mutations that exceed Dunlin's parsing limits count as `limited` and receive no syntax verdict. A Tree-sitter tree with recovery errors counts as rejection. Any disagreement produces a failing exit code and the first ten mismatches go to stderr. This comparison checks acceptance only. It does not compare tree structure, types or behavior.

## Finding a topic

The [documentation experiment](navigation.md) lets agents discover topics and invoke the CLI while writing a solution. It counts the input from those lookups separately from the initial prompt.
