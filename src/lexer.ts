import { DunlinError, type Position } from './ast';

export interface Token extends Position {
  kind: 'word' | 'integer' | 'string' | 'symbol' | 'end';
  text: string;
}

export function lex(source: string): Token[] {
  const tokens: Token[] = [];
  const pattern =
    /\s+|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|[a-zA-Z_]\w*|\d+|"(?:[^"\\\r\n]|\\[^\r\n])*"|::|->|=>|\.\.|==|!=|<=|>=|&&|\|\||[(){}[\],;:.=+*!<>-]/y;
  let line = 1;
  let column = 1;
  let offset = 0;
  while (offset < source.length) {
    pattern.lastIndex = offset;
    const text = pattern.exec(source)?.[0];
    if (!text) unexpected(source, offset, { line, column });
    const kind = tokenKind(text);
    if (kind) tokens.push({ kind, text, line, column });
    const lines = text.split(/\r\n?|\n/);
    line += lines.length - 1;
    column = lines.length === 1 ? column + text.length : 1 + lines.at(-1)!.length;
    offset = pattern.lastIndex;
  }
  tokens.push({ kind: 'end', text: '<eof>', line, column });
  return tokens;
}

function unexpected(source: string, offset: number, at: Position): never {
  const char = String.fromCodePoint(source.codePointAt(offset)!);
  if (char === '"') {
    throw new DunlinError('PARSE', 'Unterminated string', at, 'Close the string with a double quote on the same line.');
  }
  if (source.startsWith('/*', offset)) {
    throw new DunlinError('PARSE', 'Unterminated block comment', at, 'End the comment with */.');
  }
  throw new DunlinError('PARSE', `Unexpected character ${JSON.stringify(char)}`, at);
}

function tokenKind(text: string): Token['kind'] | undefined {
  if (/^(?:\s|\/)/.test(text)) return;
  if (/^[a-zA-Z_]/.test(text)) return 'word';
  if (/^\d/.test(text)) return 'integer';
  return text.startsWith('"') ? 'string' : 'symbol';
}
