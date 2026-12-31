#!/usr/bin/env bun
import { z } from 'zod';

import { DunlinError } from './ast';
import { check } from './check';
import { explore } from './explore';
import { topics } from './help';
import { parse } from './parser';
import { prove } from './prove';
import { Runtime } from './runtime';

const integer = z
  .strictObject({ integer: z.string().regex(/^-?(0|[1-9][0-9]*)$/) })
  .transform(({ integer }) => BigInt(integer));
const argsSchema = z.array(z.union([integer, z.boolean(), z.string(), z.int().transform(BigInt)]));
const domain = z.strictObject({
  machine: z.string(),
  inputs: z.array(z.strictObject({ action: z.string(), args: argsSchema })),
  budget: z.int().positive().optional(),
});
const usage = `dunlinc --check|--inspect|--prove FILE
dunlinc --verify FILE DOMAIN.json
dunlinc --call FILE FUNCTION JSON_ARRAY
dunlinc --help-topic syntax|contracts|machines|collections
All command results use JSON.`;

async function main(argv: string[]): Promise<void> {
  const [mode, file, extra, args] = argv;
  if (mode === '--help' || !mode) return output({ ok: true, usage });
  if (mode === '--help-topic')
    return output({ ok: true, guide: topics[z.enum(Object.keys(topics) as (keyof typeof topics)[]).parse(file)] });
  const count = mode === '--verify' ? 3 : mode === '--call' ? 4 : 2;
  if (!file || argv.length !== count || !['--check', '--inspect', '--prove', '--call', '--verify'].includes(mode))
    throw new Error(usage);
  const program = parse(await (file === '-' ? Bun.stdin : Bun.file(file)).text());
  if (mode === '--prove') {
    const proofs = prove(program);
    return output({ ok: proofs.length > 0 && proofs.every((p) => p.status === 'PROVED'), proofs });
  }
  if (mode === '--verify') {
    const config = domain.parse(await Bun.file(extra!).json());
    const report = explore(program, config.machine, config.inputs, config.budget);
    return output({ ok: report.status === 'EXHAUSTIVE', report });
  }
  if (mode === '--call') {
    const result = new Runtime(program).call(extra!, argsSchema.parse(JSON.parse(args!)));
    return output({ ok: true, result });
  }
  check(program);
  if (mode === '--check') return output({ ok: true });
  const functions = program.functions
    .filter((fn) => fn.pub)
    .map(({ name, params, result, requires, ensures }) => ({ name, params, result, requires, ensures }));
  const machines = program.machines
    .filter((m) => m.pub)
    .map((m) => ({
      name: m.name,
      state: m.state,
      actions: m.actions.map(({ name, params, requires }) => ({ name, params, requires })),
      views: m.views.filter((v) => v.pub).map(({ name, params, result }) => ({ name, params, result })),
      invariants: m.invariants.map((i) => i.name),
      terminal: !!m.terminal,
    }));
  output({
    ok: true,
    functions,
    machines,
    structs: program.structs.filter((s) => s.pub),
    enums: program.enums.filter((e) => e.pub),
  });
}

function output(data: { ok: boolean; [key: string]: unknown }): void {
  console.log(JSON.stringify(data, (_, v: unknown) => (typeof v === 'bigint' ? { integer: String(v) } : v)));
  if (!data.ok) process.exitCode = 1;
}

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  if (error instanceof DunlinError) {
    const { line, column } = error.at;
    output({ ok: false, diagnostics: [{ code: error.code, line, column, message: error.message, hint: error.hint }] });
  } else
    output({
      ok: false,
      diagnostics: [{ code: 'INPUT', message: error instanceof Error ? error.message : String(error) }],
    });
}
