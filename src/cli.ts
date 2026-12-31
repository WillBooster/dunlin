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
const usage = `dunlinc docs [TOPIC]  Start here. Pick one topic.
dunlinc --check|--inspect|--prove FILE
dunlinc --verify FILE DOMAIN.json
dunlinc --call FILE FUNCTION JSON_ARRAY
dunlinc --help-topic TOPIC (legacy)
Use - for stdin. Results are JSON.`;

const references = new Map([
  ['PARSE', 'syntax'],
  ['TYPE', 'types'],
  ['UNDERFLOW', 'types.numeric'],
  ['PRECONDITION', 'contracts'],
  ['POSTCONDITION', 'contracts'],
  ['INVARIANT', 'machines.invariants'],
  ['MATCH', 'data.match'],
  ['ARITY', 'functions'],
  ['RECURSION', 'functions'],
  ['DUPLICATE', 'syntax.names'],
  ['LIMIT', 'syntax.limits'],
  ['BUDGET', 'verification'],
]);

async function main(argv: string[]): Promise<void> {
  const [mode, file, extra, args] = argv;
  if (mode === '--help' || !mode) return output({ ok: true, usage });
  if (mode === 'docs') return readDocs(file, extra);
  if (mode === '--help-topic')
    return output({ ok: true, guide: topics[z.enum(Object.keys(topics) as (keyof typeof topics)[]).parse(file)] });
  requireInput(mode, file, argv.length);
  const program = parse(await (file === '-' ? Bun.stdin : Bun.file(file)).text());
  if (mode === '--prove') {
    const proofs = prove(program);
    return verification(proofs.length > 0 && proofs.every((p) => p.status === 'PROVED'), { proofs }, 'contracts.proof');
  }
  if (mode === '--verify') {
    const config = domain.parse(await Bun.file(extra!).json());
    const report = explore(program, config.machine, config.inputs, config.budget);
    return verification(report.status === 'EXHAUSTIVE', { report }, 'verification.report');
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
      actions: m.actions.map(({ name, params, clauses }) => ({ name, params, clauses })),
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

function requireInput(mode: string, file: string | undefined, length: number): asserts file is string {
  const count = mode === '--verify' ? 3 : mode === '--call' ? 4 : 2;
  if (!file || length !== count || !['--check', '--inspect', '--prove', '--call', '--verify'].includes(mode))
    throw new Error(usage);
}

function verification(ok: boolean, result: object, topic: string): void {
  output({ ok, ...result, docs: ok ? undefined : `dunlinc docs ${topic}` });
}

async function readDocs(topic?: string, extra?: string): Promise<void> {
  const { docs, docsIndex } = await import('./docs');
  const guide = topic === undefined ? docsIndex : docs.get(topic);
  if (extra !== undefined || !guide) {
    const parent = topic?.split('.')[0];
    const command = extra === undefined && parent && docs.has(parent) ? `dunlinc docs ${parent}` : 'dunlinc docs';
    return output({
      ok: false,
      diagnostics: [
        { code: 'INPUT', message: extra === undefined ? 'Unknown topic' : 'Expected one topic', docs: command },
      ],
    });
  }
  output({ ok: true, guide });
}

function inputFailure(error: unknown, mode?: string): void {
  const docs = mode === '--verify' ? 'dunlinc docs verification' : 'dunlinc docs diagnostics.inputs';
  let message = error instanceof Error ? error.message : String(error);
  if (error instanceof z.ZodError) {
    const path = error.issues[0]?.path.join('.') || 'root';
    if (mode === '--call')
      message = `Invalid arguments at ${path}. Use a JSON array of booleans, strings, safe integers or {"integer":"123"}.`;
    else if (mode === '--verify') message = `Invalid domain at ${path}. Check machine, inputs and optional budget.`;
    else
      return output({
        ok: false,
        diagnostics: [{ code: 'INPUT', message: 'Unknown help topic', docs: 'dunlinc docs' }],
      });
  }
  output({ ok: false, diagnostics: [{ code: 'INPUT', message, docs }] });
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
    const topic = error.topic ?? references.get(error.code) ?? 'diagnostics';
    output({
      ok: false,
      diagnostics: [
        { code: error.code, line, column, message: error.message, hint: error.hint, docs: `dunlinc docs ${topic}` },
      ],
    });
  } else inputFailure(error, Bun.argv[2]);
}
