# Agent syntax study

The study measures whether a shorter reference and explicit simultaneous updates help coding agents write correct programs. Agents receive a language reference and one task. They receive no tests, reference solutions or earlier trial history. A fresh working directory outside the checkout limits incidental project context. Vendor defaults and system prompts may vary.

The [four grammars](variants.md) produce one shared representation. A and B use the same newline grammar with a long and short guide respectively. C uses Rust-style expressions with assignment updates. D uses TypeScript-style declarations. E uses Rust-style expressions with an explicit next block.

## Run

Install Z3 and sign in to the agent CLI being evaluated. Live trials consume account quota. Run each agent separately with `codex`, `claude` or `agy`.

```sh
bun run experiment --agent codex --variants ABCDE --tasks clamp,dial --repeat 1
```

Omit `--tasks` for every task in a split. Use `--split dev` for the 24 development tasks. Reserve `--split holdout` for the last two tasks in each of the six groups. Use three repetitions for a full run. Rotate candidate order between tasks and repetitions. Keep CLI versions, model choices and reasoning effort fixed within each run.

## Scoring

Each JSON line describes one trial. A compiler diagnostic permits up to three corrections with the previous source and that diagnostic. The agent receives no behavioral test feedback. Successful type checking followed by an oracle failure counts as a semantic error. Acceptance requires matching public signatures, independent boundary examples and state traces. Contract tasks also require rejection of wrong outputs and a symbolic proof with nonempty preconditions. Finite checks cannot establish correctness on every input.

Input and output counts use the same o200k_base tokenizer on the task text and returned source. They exclude vendor system prompts, reasoning, cache accounting and tool overhead. Treat them as a common measure of prompt size. Compare within each agent. Report initial pass rate, final pass rate, semantic errors and total input tokens across all attempts divided by successful trials. Zero successes have infinite cost. Track time separately. Disclose missing runs and infrastructure failures.

Before selecting a replacement, require at least 80% first-pass and 95% final success per agent, with no increase in semantic errors relative to A. Rank eligible candidates by input per success, then measured fees and elapsed time. Keep a provisional default when evidence is insufficient. The reference programs in the unit tests validate the scoring harness and are excluded from agent scores.
