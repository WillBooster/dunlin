import {
  type Action,
  type Arm,
  type Binding,
  type Dialect,
  DunlinError,
  type Expr,
  type Field,
  type Fn,
  type Machine,
  type Named,
  type Position,
  type Program,
  type Type,
} from './ast';
import { lex, type Token } from './lexer';

export function parse(source: string, dialect: Dialect = 'next'): Program {
  return new Parser(lex(source), dialect).program();
}

const precedence = new Map([
  ['||', 1],
  ['&&', 2],
  ['==', 3],
  ['!=', 3],
  ['<', 4],
  ['<=', 4],
  ['>', 4],
  ['>=', 4],
  ['+', 5],
  ['-', 5],
  ['*', 6],
]);

class Parser {
  private cursor = 0;
  private depth = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly dialect: Dialect
  ) {}

  program(): Program {
    const program: Program = { structs: [], enums: [], functions: [], machines: [] };
    if (this.classic) {
      this.expect('core');
      this.expect('1');
      this.expect(';');
    }
    while (this.token.kind !== 'end') {
      const pub = this.take(this.visibility);
      const record = this.dotted ? 'type' : 'struct';
      const fn = this.ts ? 'function' : 'fn';
      if (this.take(record)) {
        const name = this.named();
        if (this.dotted) this.expect('=');
        program.structs.push({ ...name, pub, fields: this.fields() });
        if (this.ts) this.take(';');
      } else if (this.take('enum')) {
        const name = this.named();
        const variants = this.delimited('{', '}', () => ({
          ...this.named(),
          types: this.at('(') ? this.delimited('(', ')', () => this.type()) : [],
        }));
        program.enums.push({ ...name, pub, variants });
      } else if (this.take(fn)) {
        program.functions.push(this.fn(pub));
      } else if (this.take('machine')) {
        program.machines.push(this.machine(pub));
      } else {
        this.fail(`Expected ${record}, enum, ${fn} or machine`);
      }
    }
    return program;
  }

  private fn(pub: boolean): Fn {
    const name = this.named();
    const params = this.params();
    this.expect(this.ts ? ':' : '->');
    const result = this.type();
    const requires = this.contracts('requires');
    const ensures = this.contracts('ensures');
    const body = this.block(this.ts);
    return { ...name, pub, params, result, requires, ensures, body };
  }

  private machine(pub: boolean): Machine {
    const name = this.named();
    this.expect('{');
    this.expect('state');
    const state = this.fields();
    this.expect('init');
    const init = this.classic ? this.assignmentsBlock() : this.values();
    const machine: Machine = {
      ...name,
      pub,
      state,
      init,
      actions: [],
      views: [],
      invariants: [],
    };
    while (!this.take('}')) {
      if (this.take('action')) {
        machine.actions.push(this.action());
      } else if (this.take('invariant')) {
        machine.invariants.push({ ...this.named(), value: this.block() });
      } else if (this.at('terminal')) {
        if (machine.terminal) this.fail('Duplicate terminal condition');
        this.expect('terminal');
        machine.terminal = this.block();
      } else if (this.at('view') || this.at(this.visibility)) {
        const visible = this.take(this.visibility);
        this.expect('view');
        machine.views.push(this.fn(visible));
      } else {
        this.fail('Expected action, view, invariant, terminal or "}"');
      }
    }
    return machine;
  }

  private action(): Action {
    const name = this.named();
    const params = this.params();
    this.expect('{');
    const requires = this.contracts('requires');
    const lets = this.lets();
    let updates: Binding[];
    if (this.dialect === 'next') {
      this.expect('next');
      updates = this.values();
    } else {
      updates = this.assignments();
    }
    this.expect('}');
    return { ...name, params, requires, lets, updates };
  }

  private assignmentsBlock(): Binding[] {
    this.expect('{');
    const bindings = this.assignments();
    this.expect('}');
    return bindings;
  }

  private assignments(): Binding[] {
    const updates: Binding[] = [];
    while (!this.at('}')) {
      updates.push(this.binding('='));
      this.endStatement();
    }
    return updates;
  }

  private fields(): Field[] {
    return this.delimited('{', '}', () => this.field(), true);
  }

  private params(): Field[] {
    return this.delimited('(', ')', () => this.field());
  }

  private field(): Field {
    const name = this.named();
    this.expect(':');
    return { ...name, type: this.type() };
  }

  private type(depth = 0): Type {
    if (depth > 64) throw new DunlinError('LIMIT', 'Type nesting exceeds 64 levels', this.position());
    const { name } = this.named();
    if (!this.take('<')) return name;
    const args: Type[] = [];
    do {
      args.push(this.type(depth + 1));
    } while (this.take(',') && !this.at('>') && !this.at('>='));
    if (this.at('>=')) {
      // In a compact binding such as xs:List<Nat>=[], leave '=' for the caller.
      this.tokens[this.cursor] = { ...this.token, text: '=', column: this.token.column + 1 };
    } else {
      this.expect('>');
    }
    return `${name}<${args.join(',')}>`;
  }

  private values(): Binding[] {
    return this.delimited('{', '}', () => this.binding(':'));
  }

  private contracts(keyword: string): Expr[] {
    const clauses: Expr[] = [];
    while (this.take(keyword)) {
      clauses.push(this.expression());
      this.endStatement();
    }
    return clauses;
  }

  private block(withReturn = false): Expr {
    const start = this.position();
    this.expect('{');
    const lets = this.lets();
    if (withReturn) this.expect('return');
    const value = this.expression();
    if (withReturn) this.expect(';');
    this.expect('}');
    return { ...start, kind: 'block', lets, value };
  }

  private lets(): Binding[] {
    const lets: Binding[] = [];
    while (this.take(this.ts ? 'const' : 'let')) {
      lets.push(this.binding('=', true));
      this.endStatement();
    }
    return lets;
  }

  private binding(separator: string, typed = false): Binding {
    const name = this.named();
    const annotation = typed && this.take(':') ? { type: this.type() } : {};
    this.expect(separator);
    return { ...name, ...annotation, value: this.expression() };
  }

  private endStatement(): void {
    if (!this.classic) this.expect(';');
    else if (!this.at('}') && !this.newLine()) this.fail('Expected a newline');
  }

  private expression(min = 1): Expr {
    let left = this.nested(() => this.unary());
    while (true) {
      const op = this.token.text;
      const level = precedence.get(op);
      if (level === undefined || level < min) return left;
      const position = this.position();
      this.cursor++;
      const right = this.expression(level + 1);
      left = { ...position, kind: 'binary', op, left, right };
    }
  }

  private nested(read: () => Expr): Expr {
    if (++this.depth > 256) {
      throw new DunlinError('LIMIT', 'Expression nesting exceeds 256 levels', this.position());
    }
    const value = read();
    this.depth--;
    return value;
  }

  private unary(): Expr {
    const position = this.position();
    const op = this.token.text;
    if (this.take('!') || this.take('-')) {
      return { ...position, kind: 'unary', op, value: this.nested(() => this.unary()) };
    }
    let base = this.primary();
    while (this.take('.')) {
      const member = this.named();
      base = this.at('(')
        ? { ...member, kind: 'call', receiver: base, args: this.args() }
        : { ...member, kind: 'field', base };
    }
    return base;
  }

  private primary(): Expr {
    const position = this.position();
    const { text, kind } = this.token;
    if (this.take('(')) {
      const value = this.expression();
      this.expect(')');
      return value;
    }
    if (this.at('[')) {
      return { ...position, kind: 'list', items: this.delimited('[', ']', () => this.expression()) };
    }
    if (this.at('{')) return this.block();
    if (this.take('if')) {
      const condition = this.expression();
      const then = this.block();
      this.expect('else');
      const otherwise = this.at('if') ? this.nested(() => this.primary()) : this.block();
      // oxlint-disable-next-line unicorn/no-thenable -- The AST stores a branch expression, not a Promise callback.
      return { ...position, kind: 'if', condition, then, else: otherwise };
    }
    if (this.take('match')) {
      const value = this.expression();
      const arms = this.delimited('{', '}', () => this.arm());
      return { ...position, kind: 'match', value, arms };
    }
    if (this.take('true') || this.take('false')) {
      return { ...position, kind: 'literal', value: text === 'true' };
    }
    if (kind === 'integer') {
      this.cursor++;
      return { ...position, kind: 'literal', value: BigInt(text) };
    }
    if (kind === 'string') {
      let value: string;
      try {
        value = JSON.parse(text) as string;
      } catch {
        this.fail('Invalid JSON string');
      }
      this.cursor++;
      return { ...position, kind: 'literal', value };
    }
    if (kind !== 'word') this.fail('Expected an expression');
    const name = this.qualifiedName();
    if (this.at('(')) return { ...position, kind: 'call', name, args: this.args() };
    // A name followed by a brace can also be the condition of if or the subject of match.
    if (this.at('{') && (this.peek(1) === '..' || this.peek(1) === '}' || this.peek(2) === ':')) {
      return this.record({ ...position, name });
    }
    return { ...position, kind: 'name', name };
  }

  private args(): Expr[] {
    return this.delimited('(', ')', () => this.expression());
  }

  private record(name: Named): Expr {
    const fields: Binding[] = [];
    this.expect('{');
    while (!this.at('}')) {
      if (this.take('..')) {
        const base = this.expression();
        this.take(',');
        this.expect('}');
        return { ...name, kind: 'record', fields, base };
      }
      fields.push(this.binding(':'));
      if (!this.take(',')) break;
    }
    this.expect('}');
    return { ...name, kind: 'record', fields };
  }

  private arm(): Arm {
    const position = this.position();
    const tag = this.qualifiedName();
    const names = this.at('(') ? this.delimited('(', ')', () => this.named().name) : [];
    this.expect('=>');
    const body = this.expression();
    return { ...position, tag, names, body };
  }

  private qualifiedName(): string {
    const { name } = this.named();
    const qualified = this.dotted ? /^[A-Z]/.test(name) && this.take('.') : this.take('::');
    return qualified ? `${name}::${this.named().name}` : name;
  }

  private delimited<T>(open: string, close: string, read: () => T, fields = false): T[] {
    this.expect(open);
    const items: T[] = [];
    while (!this.at(close)) {
      items.push(read());
      if (this.at(close)) break;
      if (fields && ((this.classic && this.newLine()) || (this.ts && this.take(';')))) continue;
      this.expect(',');
    }
    this.expect(close);
    return items;
  }

  private named(): Named {
    if (this.token.kind !== 'word') this.fail('Expected an identifier');
    const name = { ...this.position(), name: this.token.text };
    this.cursor++;
    return name;
  }

  private position(): Position {
    const { line, column } = this.token;
    return { line, column };
  }

  private newLine(): boolean {
    return this.token.line > this.tokens[this.cursor - 1]!.line;
  }

  private get token(): Token {
    return this.tokens[this.cursor]!;
  }

  private peek(distance: number): string | undefined {
    return this.tokens[this.cursor + distance]?.text;
  }

  private at(text: string): boolean {
    return this.token.text === text;
  }

  private take(text: string): boolean {
    if (!this.at(text)) return false;
    this.cursor++;
    return true;
  }

  private expect(text: string): void {
    if (!this.take(text)) this.fail(`Expected "${text}"`);
  }

  private fail(message: string): never {
    const found = this.token.kind === 'end' ? 'end of input' : JSON.stringify(this.token.text);
    throw new DunlinError('PARSE', `${message}, found ${found}`, this.position());
  }

  private get classic(): boolean {
    return this.dialect === 'classic';
  }

  private get ts(): boolean {
    return this.dialect === 'typescript';
  }

  private get dotted(): boolean {
    return this.classic || this.ts;
  }

  private get visibility(): string {
    return this.ts ? 'export' : 'pub';
  }
}
