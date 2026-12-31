import type { Binding, Dialect, Machine, Position } from '../../src/ast';
import { lex, type Token } from '../../src/lexer';
import { parse } from '../../src/parser';

interface ExampleToken extends Token {
  replacement: string;
}

const keywords: Record<Exclude<Dialect, 'next' | 'inline'>, Record<string, string>> = {
  typescript: { pub: 'export', fn: 'function', '->': ':', '::': '.' },
  classic: { '::': '.', ';': '\n   ' },
  rust: {},
};

const starters: Record<string, string> = {
  shipping:
    'pub fn shipping(weight: Nat, rush: Bool) -> Nat { if weight <= 3 { 5 } else { 5 + weight * 2 + (if rush { 7 } else { 0 }) } }',
  mirror: `pub struct Point { x: Int, y: Int }
pub fn mirror(p: Point) -> Point { Point { x: p.x, y: -p.y } }`,
  bounds:
    'pub fn offset(base: Nat, index: Nat, limit: Nat) -> Nat requires base < index && index <= limit; ensures result <= limit; { index - base }',
  timer: `pub machine Timer {
  state { seconds: Nat, paused: Bool }
  init { seconds: 3, paused: false }
  action pause() { requires !paused; next { paused: true } }
  action resume() { requires paused; next { paused: false } }
  action tick() { next { seconds: seconds - 1 } }
  pub view running() -> Bool { !paused }
  invariant bounded { seconds <= 3 }
  terminal { seconds == 0 }
}`,
  stock: `pub machine Stock {
  state { total: Nat, held: Nat }
  init { total: 5, held: 0 }
  action reserve(n: Nat) { requires n > 0 && n <= total; next { held: held + n } }
  action release(n: Nat) { requires n > 0 && n <= held; next { held: held - n } }
  action ship(n: Nat) { requires n > 0 && n <= held; next { total: total - n } }
  pub view free() -> Nat { total - held }
  invariant bounded { held <= total && total <= 5 }
  terminal { held == total }
}`,
  wallet: `pub machine Wallet {
  state { cash: Nat, spent: Nat, frozen: Bool }
  init { cash: 6, spent: 0, frozen: false }
  action pay(n: Nat) { requires !frozen && n > 0 && n <= cash; next { cash: cash - n, spent: spent + n } }
  action refund(n: Nat) { requires !frozen && n > 0 && n < spent; next { cash: cash + n, spent: spent - n } }
  action freeze() { next { frozen: true } }
  pub view available() -> Nat { cash }
  invariant conserved { cash + spent <= 6 }
  terminal { cash == 0 }
}`,
};

export function editStarter(id: string, dialect: Dialect): string {
  const template = starters[id];
  if (!template) throw new Error(`No starter for ${id}`);
  return renderExample(template, dialect);
}

export function renderExample(template: string, dialect: Dialect): string {
  if (dialect === 'next') return template;
  const program = parse(template, 'next');
  if (dialect === 'inline') return renderInline(template, program.machines);
  const tokens = lex(template).map((token) => ({ ...token, replacement: token.text }));
  const classic = dialect === 'classic';
  for (const machine of program.machines) {
    if (classic) renderAssignments(tokens, machine.init, 'init', classic);
    for (const action of machine.actions) renderAssignments(tokens, action.updates, 'action', classic);
  }
  if (dialect !== 'rust') {
    for (const decl of program.structs) {
      const name = locate(tokens, decl);
      tokens[name - 1]!.replacement = 'type';
      tokens[name]!.replacement += ' =';
    }
  }
  if (dialect === 'typescript') {
    for (const fn of [...program.functions, ...program.machines.flatMap((machine) => machine.views)]) {
      const start = locate(tokens, fn.body);
      tokens[start]!.replacement = '{ return';
      tokens[closingBrace(tokens, start) - 1]!.replacement += ';';
    }
  }
  const source = applyReplacements(template, tokens, keywords[dialect]);
  return classic ? `core 1;\n${source}` : source;
}

function renderInline(template: string, machines: Machine[]): string {
  if (machines.length === 0) return template;
  const tokens = lex(template);
  const lines = template.split('\n');
  for (const machine of machines.toReversed()) {
    const start = tokens[locate(tokens, machine.state[0]!) - 2]!;
    const end = tokens[closingBrace(tokens, locate(tokens, machine.init[0]!) - 1)]!;
    const fields = machine.state.map(({ name, type }) => {
      const value = machine.init.find((binding) => binding.name === name)?.value;
      if (value?.kind !== 'literal') throw new Error(`Expected a literal initializer for ${machine.name}.${name}`);
      const literal = typeof value.value === 'string' ? JSON.stringify(value.value) : value.value;
      return `${name}: ${type} = ${literal}`;
    });
    const before = lines[start.line - 1]!.slice(0, start.column - 1);
    const after = lines[end.line - 1]!.slice(end.column);
    lines.splice(start.line - 1, end.line - start.line + 1, `${before}state { ${fields.join(', ')} }${after}`);
  }
  return lines.join('\n');
}

function renderAssignments(tokens: ExampleToken[], fields: Binding[], kind: 'init' | 'action', classic: boolean): void {
  if (kind === 'action') {
    const start = locate(tokens, fields[0]!) - 1;
    const end = closingBrace(tokens, start);
    tokens[start - 1]!.replacement = '';
    tokens[start]!.replacement = '';
    tokens[end]!.replacement = '';
    if (!classic) tokens[end - 1]!.replacement += ';';
  }
  for (const [index, field] of fields.entries()) {
    const at = locate(tokens, field);
    tokens[at + 1]!.replacement = ' =';
    if (index > 0) tokens[at - 1]!.replacement = classic ? '\n   ' : ';';
  }
}

function locate(tokens: Token[], position: Position): number {
  return tokens.findIndex((token) => token.line === position.line && token.column === position.column);
}

function closingBrace(tokens: Token[], start: number): number {
  let depth = 0;
  for (let i = start; i < tokens.length; i++) {
    const symbol = tokens[i]!.text;
    if (symbol === '{') depth++;
    if (symbol === '}') depth--;
    if (depth === 0) return i;
  }
  throw new Error('Unclosed example block');
}

function applyReplacements(template: string, tokens: ExampleToken[], words: Record<string, string>): string {
  const lines = template.split('\n');
  for (const token of tokens.toReversed()) {
    const replacement = Object.hasOwn(words, token.text) ? words[token.text]! : token.replacement;
    if (replacement === token.text) continue;
    const row = token.line - 1;
    const column = token.column - 1;
    const line = lines[row]!;
    const before = line.slice(0, column);
    const after = line.slice(column + token.text.length);
    lines[row] = (replacement === '' || replacement === ':' ? before.trimEnd() : before) + replacement + after;
  }
  return lines.join('\n');
}
