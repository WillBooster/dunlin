# How agents find a topic

Start with `dunlinc docs` for unfamiliar tasks. If a caller knows the task type, it can point straight to `dunlinc docs contracts` or another topic. Including the short index in a prompt also saves one lookup. A lower token count can take longer because tools require extra turns.

## Comparison

We used the [measured CLI and guides](https://github.com/WillBooster/dunlin/tree/21e61e2069d6cffbc3f2caa61f4ed93590942c45) with three tasks from [transfer.ts](transfer.ts). Each of Claude Code, agy and Codex CLI tackled each task once per condition in a fresh session. All 54 first answers passed the [grader](evaluate.ts). It checks the public declarations and exercises wage lookups, allowance contracts with Z3, and lift transitions. It cannot establish correctness beyond the checks.

| Condition | Initial information                     | Mean input per success | CLI invocations | Mean seconds |
| --------- | --------------------------------------- | ---------------------: | --------------: | -----------: |
| A         | Full language guide                     |                 3290.0 |               0 |          6.1 |
| B         | Compact agent guide                     |                  607.0 |               0 |          6.0 |
| C         | Index in prompt                         |                  433.1 |              24 |         13.1 |
| D         | Command to open index                   |                  555.0 |              43 |         15.3 |
| E         | CLI availability only                   |                  709.1 |              50 |         19.2 |
| F         | Direct topic and a rule for extra reads |                  342.7 |              25 |         16.6 |

Each row covers nine trials. The invocation count is a total across those trials. The [records](navigation.jsonl) include each prompt size, CLI reply size and verdict. Exclude rows with a `stage` field and select the three CLI agents for the table. For each attempt, add `request` to the sum of `reads[].tokens` using o200k_base. Divide the total over the group by successful trials. Times include CLI launch and waiting, with different agents running concurrently. Costs exclude system and tool protocol overhead, hidden reasoning, caches and billing. A check inside an agent session can precede its first submitted answer.

Six separate Codex app subagents tried just the lift task. All six passed on their first submission, using 3,326, 643, 440, 617, 522 and 361 input tokens respectively in A through F. Each had a fresh conversation (`fork_turns: "none"`, inherited GPT-6, no override). We counted the task file and CLI replies. File handling instructions, file I/O and subagent timing are outside those measurements.

We repeated the six subagent conditions with fresh conversations and the same prompts. The `timed` records below measure from displaying the task through receiving the source, including documentation and check calls. They exclude agent launch. Compare times within this group. Each input total counts one copy of the task and each CLI reply, excluding repeated context.

| Condition | First answer | Input tokens | CLI invocations | Seconds |
| --------- | ------------ | -----------: | --------------: | ------: |
| A         | Pass         |         3326 |               0 |    4.86 |
| B         | Pass         |          643 |               0 |    4.75 |
| C         | Pass         |          440 |               2 |   10.65 |
| D         | Pass         |          452 |               3 |   12.06 |
| E         | Pass         |          522 |               4 |   13.42 |
| F         | Pass         |          459 |               3 |   12.06 |

## Refinements

We repeated D on the same nine agent-task pairs. All passed initially at each stage. The prototypes are recorded with a `stage` field.

- `control` averaged 1,056.7 tokens. A list alone led to reading several pages. This initial wrapper supported help, docs and checking stdin. We enabled the full CLI and forwarded stdin for the subsequent runs.
- `directed` averaged 835.4 tokens. The menu advised starting with a single topic, but agents still read several.
- `compact` averaged 504.7 tokens. The most used topics had shorter summaries and links to detail pages. The index included the command for checking stdin. One agent tried a description word as a topic.
- The measured menu separates each key from its description with a dash. This added nine tokens to the index. No agent tried that description word in the final comparison. The extra reads made D costlier than the compact prototype.

In E, one agent tried three object arguments to `--call`. Each error took 365 tokens. After the measurement we shortened input validation errors and added `diagnostics.inputs`. Replaying those three calls took 54 tokens per error. The table retains the original costs.

The tasks are small, reused and familiar to the study designers. Each condition changes the instructions as well as the material available. The observations do not establish a universal ranking. In particular F supplies the topic and tells the agent when to look for another one.

## Repeat a trial

Build the measured revision with Bun 1.5.0 and Z3 on PATH. Use a fresh temporary directory outside the checkout for each trial and put the bundled `dunlinc` there. Record the arguments and trimmed JSON output of each invocation, forwarding stdin and the exit status. Keep the grader outside the working directory. We bundled with `bun build src/cli.ts --target=bun` and used a local wrapper for recording. Early setup trials with blocked logging or files outside the agent sandbox were discarded. We repeated the agy full-guide condition with the pinned text after the working copy changed.

We used the selectors from [agents.ts](agents.ts). Claude Code 2.1.358 used Sonnet at low effort with the Bash tool and permission for direct `./dunlinc` commands. Codex CLI 0.180.0 used gpt-6-astra at low effort with workspace write for logging. agy 1.6.7 used gemini-4-neon-low with its sandbox. No source or tests were supplied as solutions.

Use this prefix for A and B.

```text
Write Dunlin source only. No explanations or Markdown. No tools or files.
```

Use this prefix for C through F.

```text
Write Dunlin source only. No explanations or Markdown. The local CLI ./dunlinc is available. Use no other tools or files.
```

Add a newline and the following material, except in E where the prefix stands alone.

- A uses the contents of `docs/language.md`. B uses `docs/agent.md`.
- C uses the trimmed JSON output of `./dunlinc docs`.
- D uses `Use ./dunlinc docs to learn Dunlin.`
- F uses `Use ./dunlinc docs TOPIC for this task. Follow additional topics only if --check fails.` Substitute the task's `topic` value.

Append two newlines and the result of `task.nativePrompt('inline')` for `timesheet`, `allowance` or `lift`. Grade the trimmed response with `evaluate(task, 'inline', answer)`. Count a diagnostic as a failed first answer. No repair attempts were needed in the table.
