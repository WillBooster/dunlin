import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Language, Parser } from '@willbooster/web-tree-sitter';

import { DunlinError, parse } from '../../src';
import { lex } from '../../src/lexer';
import { taskAnswer } from '../../test/unit/taskAnswers';
import { tasks } from './tasks';

const [wasm, directory] = Bun.argv.slice(2);
if (!wasm) throw new Error('Supply tree-sitter-dunlin.wasm and optionally a directory of valid .dunlin files');
await Parser.init();
const parser = new Parser();
try {
  parser.setLanguage(await Language.load(readFileSync(wasm)));
  const seeds = new Set(tasks.map((task) => taskAnswer(task.id, 'inline')));
  if (directory) {
    for (const name of readdirSync(directory).toSorted()) {
      if (name.endsWith('.dunlin')) seeds.add(readFileSync(join(directory, name), 'utf8').trim());
    }
  }
  const result = compare(parser, seeds);
  console.log(JSON.stringify(result));
  if (result.mismatches) process.exitCode = 1;
} finally {
  parser.delete();
}

function compare(parser: Parser, seeds: Set<string>) {
  const inputs = new Set(seeds);
  for (const seed of seeds) {
    parse(seed);
    for (const changed of mutations(seed)) inputs.add(changed);
  }
  let accepted = 0;
  let limited = 0;
  let mismatches = 0;
  for (const source of inputs) {
    const expected = accepts(source);
    if (expected === undefined) {
      limited++;
      continue;
    }
    const actual = treeAccepts(parser, source);
    if (expected) accepted++;
    if (expected !== actual && ++mismatches <= 10) console.error(JSON.stringify({ source, expected, actual }));
  }
  return {
    seeds: seeds.size,
    inputs: inputs.size,
    accepted,
    rejected: inputs.size - accepted - limited,
    limited,
    mismatches,
  };
}

function* mutations(source: string): Generator<string> {
  const tokens = lex(source).slice(0, -1);
  const words = tokens.map((t) => t.text);
  for (const [i, token] of tokens.entries()) {
    const prefix = words.slice(0, i).join(' ');
    const suffix = words.slice(i + 1).join(' ');
    yield `${prefix} ${suffix}`;
    yield `${prefix} ${token.text} ${token.text} ${suffix}`;
    if (token.kind === 'word') {
      yield `${prefix} if ${suffix}`;
      yield `${prefix} let ${suffix}`;
    } else {
      yield `${prefix} , ${suffix}`;
    }
  }
}

function accepts(source: string): boolean | undefined {
  try {
    parse(source);
    return true;
  } catch (error) {
    if (error instanceof DunlinError && error.code === 'PARSE') return false;
    if (error instanceof DunlinError && error.code === 'LIMIT') return undefined;
    throw error;
  }
}

function treeAccepts(parser: Parser, source: string): boolean {
  const tree = parser.parse(source);
  if (!tree) throw new Error('Tree-sitter did not return a syntax tree');
  try {
    return !tree.rootNode.hasError;
  } finally {
    tree.delete();
  }
}
