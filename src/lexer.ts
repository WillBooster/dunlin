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
    if (!text) {
      const char = source[offset];
      const message =
        char === '"'
          ? 'Unterminated string'
          : source.startsWith('/*', offset)
            ? 'Unterminated block comment'
            : `Unexpected character ${JSON.stringify(char)}`;
      throw new DunlinError('PARSE', message, { line, column });
    }

    if (!/^(?:\s|\/)/.test(text)) {
      const kind = /^[a-zA-Z_]/.test(text)
        ? 'word'
        : /^\d/.test(text)
          ? 'integer'
          : text.startsWith('"')
            ? 'string'
            : 'symbol';
      tokens.push({ kind, text, line, column });
    }
    const lines = text.split(/\r\n?|\n/);
    line += lines.length - 1;
    column = lines.length === 1 ? column + text.length : 1 + lines.at(-1)!.length;
    offset = pattern.lastIndex;
  }
  tokens.push({ kind: 'end', text: '<eof>', line, column });
  return tokens;
}
