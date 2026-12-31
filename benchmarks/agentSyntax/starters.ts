import type { Binding, Dialect, Position } from '../../src/ast';
import { lex } from '../../src/lexer';
import { parse } from '../../src/parser';

export function editStarter(id: string, dialect: Dialect): string {
  const template = starters[id];
  if (!template) throw new Error(`No starter for ${id}`);
  return renderExample(template, dialect);
}

// Render these fixed examples from next source. Use parsed binding locations to
// distinguish assignments from field types and nested record literals.
export function renderExample(template: string, dialect: Dialect): string {
  if (dialect === 'next') return template;
  const program = parse(template);
  const tokens = lex(template);
  const text = tokens.map((token) => token.text);
  const locate = (p: Position) => tokens.findIndex((t) => t.line === p.line && t.column === p.column);
  const closingBrace = (start: number) => {
    let depth = 0;
    for (let i = start; i < tokens.length; i++) {
      if (tokens[i]!.text === '{') depth++;
      if (tokens[i]!.text === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
    throw new Error('Unclosed example block');
  };

  const classic = dialect === 'classic';
  const ts = dialect === 'typescript';
  const assignments = (fields: Binding[], init: boolean) => {
    const start = locate(fields[0]!) - 1;
    const end = closingBrace(start);
    if (!init) {
      text[start - 1] = '';
      text[start] = '';
      text[end] = '';
      if (!classic) text[end - 1] += ';';
    }
    for (const [i, field] of fields.entries()) {
      const at = locate(field);
      text[at + 1] = ' =';
      if (i > 0) text[at - 1] = classic ? '\n   ' : ';';
    }
  };

  for (const machine of program.machines) {
    if (classic) assignments(machine.init, true);
    for (const action of machine.actions) assignments(action.updates, false);
  }
  if (classic || ts) {
    for (const decl of program.structs) {
      const name = locate(decl);
      text[name - 1] = 'type';
      text[name] += ' =';
    }
  }
  if (ts) {
    for (const fn of [...program.functions, ...program.machines.flatMap((m) => m.views)]) {
      const start = locate(fn.body);
      text[start] = '{ return';
      text[closingBrace(start) - 1] += ';';
    }
  }
  const keywords: Record<string, string> = ts
    ? { pub: 'export', fn: 'function', '->': ':', '::': '.' }
    : classic
      ? { '::': '.', ';': '\n   ' }
      : {};

  // Edit each line right to left so the original source columns stay valid.
  const lines = template.split('\n');
  for (let i = tokens.length - 2; i >= 0; i--) {
    const token = tokens[i]!;
    const replacement = Object.hasOwn(keywords, token.text) ? keywords[token.text]! : text[i]!;
    if (replacement === token.text) continue;
    const row = token.line - 1;
    const column = token.column - 1;
    const line = lines[row]!;
    const before = line.slice(0, column);
    const after = line.slice(column + token.text.length);
    lines[row] = (replacement === '' || replacement === ':' ? before.trimEnd() : before) + replacement + after;
  }
  if (classic) lines.unshift('core 1;');
  return lines.join('\n');
}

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
