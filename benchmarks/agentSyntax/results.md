# Agent syntax results

Dunlin uses inline field initializers and a single simultaneous update. The [CLI records](trials.jsonl) cover 972 trials through J and 87 more with the K guide. Each includes every attempt's token counts and verdict. The [subagent records](subagents.jsonl) cover the separate K check.

## Variant K

The live CLI topics explain collection construction, lookups, updates and the fragment supported by the prover. We reran every prompt changed since J, once per agent. This includes the allowance check with zero prior usage and a request below the cap. A preliminary run of the 18 holdout and transfer tasks per CLI preceded the final machine guide and is excluded.

After collecting the answers we added Lift traces that test both key values for every destination, including the return to floor zero. We replayed all nine saved CLI answers and three isolated subagent answers for Lift across I, J and K. All 12 still passed. The grader also checked all 1,024 ways to allow or reject a trip based on its destination (0 through 4) and key status while keeping the other rules fixed. Only the specified policy passed. We also expanded the allowance checks for zero requests after partial or full use and for excess usage. Replaying six CLI and two subagent answers from I and K left all eight passing.

The published records contain metrics only, so readers can repeat the experiment with fresh answers but cannot replay our saved source.

| Changed prompts |   agy | Claude Code | Codex CLI | Isolated subagents | Mean input per success |
| --------------- | ----: | ----------: | --------: | -----------------: | ---------------------: |
| Development     | 16/16 |       16/16 |     16/16 |              16/16 |                 325.81 |
| Holdout         |   8/8 |         8/8 |       8/8 |                8/8 |                 339.75 |
| Transfer        |   5/5 |         5/5 |       5/5 |                5/5 |                 332.40 |

All four groups passed on the first attempt with zero semantic errors. Each used 9,593 task and reference tokens, or 330.79 per success. For each subagent we put one prompt in a file and allowed file access only to read it and save the answer. The input total excludes the file-handling instruction (about 41 additional input tokens per trial) and tool overhead. Output counts use the trimmed source.

To compare all 42 tasks once per CLI, use repetition zero from K for data, contracts and machines. Use repetition zero from I for the 13 byte-identical function and edit prompts. Replaying those answers with the current grader confirmed the same verdicts. Each CLI passed 42/42 initially with 283.05 input tokens per success.

On the 36 tasks shared with A, the same comparison gives 279.78 input tokens per success for K versus 941.44 for agy, 2,070.28 for Claude Code and 1,326.42 for Codex CLI with A. J used only 228.44. We kept K to cover operations and proof restrictions absent from J. The extra guidance costs 51.33 tokens per task on this set and showed no accuracy gain. These comparisons reuse tasks from earlier rounds.

## Variant J

One Codex CLI answer in I put a separate update in each branch of an `if`. J shows how to put the conditional inside the single `next` block. This shortened the machine guide by six tokens. Only prompts using that topic changed. We reran all of them, including earlier successes. Each CLI passed 8 development trials, 12 follow-up trials and 2 transfer trials on its first attempt with J.

To reconstruct the J results, select J for the machines topic and I for every other topic, including edits. The other prompts are byte-for-byte identical. This combines 66 new trials with 132 unchanged trials across three CLIs. All three met the first-pass and final acceptance thresholds with zero semantic errors. These are regression results after tuning. They include tasks used to choose the guide.

| Split                              | First pass per CLI | Mean input tokens per success |
| ---------------------------------- | -----------------: | ----------------------------: |
| Development                        |              24/24 |                        216.54 |
| Held-out tasks after refinement    |              36/36 |                        252.25 |
| Independent tasks after refinement |                6/6 |                        245.00 |

## What changed

- The newline grammar requires a semicolon on its version line. Agents sometimes applied the newline rule to that line too.
- A task signature ending in a colon and type sometimes appeared verbatim in a function that required an arrow. F uses the native return separator and supplies just one reference topic.
- An agent combined a state declaration with initial values. G lets a field declaration carry both, removing the separate initialization block.
- Two agents accepted a forbidden action as a no-op. H shows how to translate an “only if” restriction into a rejecting guard.
- Independent answers computed a local cost before checking it. The inline grammar now evaluates bindings and guards in source order. I also gives an explicit record declaration and explains that quoted text is a String. These changes address attempts to use a record keyword or a Rust conversion method.

## Development

Each full variant ran on the same 24 tasks once per CLI. H was a targeted check on the eight machine and scenario tasks. Each CLI passed all eight on the first attempt. Only compare costs on matching tasks. Several variants change both the syntax and the guide, so these runs cannot isolate the causal effect of any individual syntax choice.

| Agent       | Variant | First pass | Final | Semantic errors | Repairs | Input per success |
| ----------- | ------- | ---------: | ----: | --------------: | ------: | ----------------: |
| agy         | A       |      24/24 | 24/24 |               0 |       0 |             929.4 |
| agy         | B       |      22/24 | 22/24 |               2 |       0 |             559.0 |
| agy         | C       |      23/24 | 23/24 |               1 |       0 |             525.5 |
| agy         | D       |      23/24 | 23/24 |               1 |       0 |             519.3 |
| agy         | E       |      23/24 | 23/24 |               1 |       0 |             526.8 |
| agy         | F       |      23/24 | 23/24 |               1 |       0 |             230.3 |
| agy         | G       |      23/24 | 23/24 |               1 |       0 |             230.0 |
| agy         | I       |      24/24 | 24/24 |               0 |       0 |             218.5 |
| Claude Code | A       |       3/24 | 24/24 |               0 |      25 |            2004.7 |
| Claude Code | B       |       3/24 | 24/24 |               0 |      28 |            1221.8 |
| Claude Code | C       |      20/24 | 23/24 |               1 |       3 |             597.3 |
| Claude Code | D       |      23/24 | 24/24 |               0 |       1 |             524.7 |
| Claude Code | E       |      21/24 | 24/24 |               0 |       3 |             573.8 |
| Claude Code | F       |      22/24 | 23/24 |               1 |       1 |             248.9 |
| Claude Code | G       |      23/24 | 23/24 |               1 |       0 |             230.0 |
| Claude Code | I       |      24/24 | 24/24 |               0 |       0 |             218.5 |
| Codex CLI   | A       |      14/24 | 24/24 |               0 |      10 |            1365.4 |
| Codex CLI   | B       |      14/24 | 24/24 |               0 |      10 |             782.4 |
| Codex CLI   | C       |      24/24 | 24/24 |               0 |       0 |             503.6 |
| Codex CLI   | D       |      24/24 | 24/24 |               0 |       0 |             497.7 |
| Codex CLI   | E       |      24/24 | 24/24 |               0 |       0 |             504.8 |
| Codex CLI   | F       |      24/24 | 24/24 |               0 |       0 |             220.7 |
| Codex CLI   | G       |      24/24 | 24/24 |               0 |       0 |             220.4 |
| Codex CLI   | I       |      24/24 | 24/24 |               0 |       0 |             218.5 |

## Held-out tasks and follow-up

The 12 held-out tasks cover six groups. Each CLI ran each listed variant three times per task. Claude Code and agy alternated A and H. Codex CLI alternated A and I. The I runs for Claude Code and agy were separate. H exposed issues that informed I. Treat I here as a regression check on those tasks. Repetitions of a task measure response variability and do not add new tasks.

| Agent       | Variant | First pass | Final | Semantic errors | Repairs | Input per success |
| ----------- | ------- | ---------: | ----: | --------------: | ------: | ----------------: |
| agy         | A       |      36/36 | 36/36 |               0 |       0 |             965.6 |
| agy         | H       |      33/36 | 36/36 |               0 |       3 |             299.8 |
| agy         | I       |      36/36 | 36/36 |               0 |       0 |             254.3 |
| Claude Code | A       |       6/36 | 36/36 |               0 |      48 |            2376.5 |
| Claude Code | H       |      32/36 | 36/36 |               0 |       4 |             311.4 |
| Claude Code | I       |      36/36 | 36/36 |               0 |       0 |             254.3 |
| Codex CLI   | A       |      24/36 | 36/36 |               0 |      12 |            1323.8 |
| Codex CLI   | I       |      35/36 | 36/36 |               0 |       1 |             268.2 |

H used the grammar that required all guards before bindings. The table retains the original compiler decisions. Replaying source with the current compiler accepts guards after bindings. The development rubric was strengthened with additional boundary cases and allowance for private helper views. Rechecking saved outputs identified no changes from these rubric updates.

## Independent tasks

A separate agent wrote six tasks after I was fixed, without reading earlier tasks or answers. They cover map and list lookups, a symbolic arithmetic contract, a repair and two machines. Each CLI ran once per task. These small tasks test transfer within the same language features. They cannot establish accuracy on entire applications.

| Agent       | Variant | First pass | Final | Semantic errors | Repairs | Input per success |
| ----------- | ------- | ---------: | ----: | --------------: | ------: | ----------------: |
| agy         | I       |        6/6 |   6/6 |               0 |       0 |             247.0 |
| Claude Code | I       |        6/6 |   6/6 |               0 |       0 |             247.0 |
| Codex CLI   | I       |        6/6 |   6/6 |               0 |       0 |             247.0 |

## Isolated subagents

The Codex app launched each subagent with `spawn_agent` and `fork_turns: "none"`. No model or reasoning override was passed. The launcher inherited the parent GPT-6 model. The effective reasoning setting and exact model build were unrecorded. These observations are separate from Codex CLI with its explicit selector and low effort.

For H through J each subagent received one prompt without earlier conversation history, tools, tests or solutions. On the 12 tasks H passed 11 initially and all 12 after one compiler diagnostic. The initial failure declared a local before a guard. Six prompts changed for I. Fresh subagents passed those six on their first attempt. The other six first answers passed unchanged. The 12 I prompts totalled 3,051 input tokens. Six more fresh subagents passed the independent tasks on the first attempt with 1,482 input tokens in total. These counts come from the same grader and tokenizer as the CLI study. The subagent repair used the existing conversation.

For J, six fresh subagents passed the four changed tasks from the 12-task set and both changed independent tasks on their first attempts. Counting identical prompts once, the 12-task set took 3,027 input tokens and the independent set took 1,470.

## Parser agreement

With the [WillBooster Tree-sitter grammar](https://github.com/WillBooster/tree-sitter-dunlin) and runtime 63.0.0, the [comparison command](README.md#parser-agreement) found no disagreements on 10,282 distinct inputs from 36 reference programs. A local run including documentation and successful agent answers used 318 distinct seeds. Both parsers accepted 12,862 and rejected 72,641 inputs. The public data includes trial metrics only. Reproduce the smaller run with the checked-in references.

## Measurement limits

The runs used Bun 1.5.0, Z3 5.5.0, Codex CLI 0.180.0, Claude Code 2.1.358 and agy 1.6.7. The model identifiers in the records are CLI selectors and may resolve differently over time. A preliminary Codex model availability check failed before generating source. The measured runs used the supported selector recorded in each row.

The records keep the verdicts at trial time. Replaying the saved attempts with the current compiler changed five first answers on the H greenhouse task from rejection to acceptance because a guard can follow a local binding. No other verdict changed.

Input per success counts the task, reference and all repair inputs across the group, divided by passes. Counts use o200k_base. Provider overhead, caches, tool initialization and monetary fees were unmeasured. Timings include process startup and waiting, with concurrent sessions. No selection depends on elapsed time. A pass covers the [grader's checks](README.md), including proof obligations on the scalar contract tasks. It does not guarantee behavior beyond those checks.
