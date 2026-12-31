import { expect, test } from 'bun:test';

import { getEncoding } from 'js-tiktoken';

import { docs, docsIndex } from '../../src/docs';
import { compile } from '../../src/index';
import { codeSamples } from '../helpers/codeSamples';

test('the index and the parent of each detail expose every topic within budget', () => {
  const encoding = getEncoding('o200k_base');
  const size = (guide: string): number => encoding.encode(JSON.stringify({ ok: true, guide })).length;
  expect(size(docsIndex)).toBeLessThanOrEqual(100);
  const entries = docsIndex
    .split('\n')
    .slice(1)
    .map((line) => line.split(' ')[0]);
  expect(new Set(entries)).toEqual(new Set([...docs.keys()].filter((name) => !name.includes('.'))));
  for (const [name, guide] of docs) {
    expect(guide, name).not.toBeEmpty();
    expect(size(guide), name).toBeLessThan(300);
    const [root, subtopic] = name.split('.');
    if (subtopic) expect(docs.get(root!)).toContain(`dunlinc docs ${name}`);
  }
});

test('each Dunlin block stands alone and reaches the CLI intact', async () => {
  const sources = await Promise.all(
    ['language', 'exploration'].map((name) => Bun.file(new URL(`../../docs/${name}.md`, import.meta.url)).text())
  );
  const blocks = [...docs.values()].flatMap((guide) => codeSamples(guide, 'dunlin'));
  expect(blocks).toEqual(sources.flatMap((text) => codeSamples(text, 'dunlin')));
  for (const block of blocks) compile(block);
});

test('functions, unsigned subtraction and option matching execute in isolation', () => {
  expect(sample('functions').call('lower', [8n, 2n])).toBe(2n);
  const numeric = sample('types.numeric');
  expect(numeric.call('distance', [5n, 8n])).toBe(3n);
  expect(numeric.call('distance', [8n, 5n])).toBe(3n);
  const option = sample('data.match');
  expect(option.call('unwrapOr', [{ tag: 'None', args: [] }, 8n])).toBe(8n);
  expect(option.call('unwrapOr', [{ tag: 'Some', args: [2n] }, 8n])).toBe(2n);
});

test('rendering keeps the disjunction token and the example input domain', () => {
  expect(docs.get('types.operators')).toContain('Logical OR ||');
  expect(codeSamples(docs.get('verification.example')!, 'json')).toHaveLength(1);
});

function sample(name: string): ReturnType<typeof compile> {
  return compile(codeSamples(docs.get(name)!, 'dunlin')[0]!);
}
