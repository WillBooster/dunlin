export type Dialect = 'classic' | 'rust' | 'typescript' | 'next' | 'inline';
export interface Position {
  line: number;
  column: number;
}

export class DunlinError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly at: Position,
    readonly hint?: string,
    readonly topic?: string
  ) {
    super(message);
  }
}

export type Type = string;
export interface Named extends Position {
  name: string;
}

export interface Field extends Named {
  type: Type;
}

export interface Binding extends Named {
  value: Expr;
  type?: Type;
}

export interface Arm extends Position {
  tag: string;
  names: string[];
  body: Expr;
}

export type Expr = Position &
  (
    | { kind: 'literal'; value: bigint | boolean | string }
    | { kind: 'name'; name: string }
    | { kind: 'unary'; op: string; value: Expr }
    | { kind: 'binary'; op: string; left: Expr; right: Expr }
    | { kind: 'call'; name: string; args: Expr[]; receiver?: Expr }
    | { kind: 'field'; base: Expr; name: string }
    | { kind: 'record'; name: string; fields: Binding[]; base?: Expr }
    | { kind: 'list'; items: Expr[] }
    | { kind: 'if'; condition: Expr; then: Expr; else: Expr }
    | { kind: 'match'; value: Expr; arms: Arm[] }
    | { kind: 'block'; lets: Binding[]; value: Expr }
  );

export interface Fn extends Named {
  pub: boolean;
  params: Field[];
  result: Type;
  requires: Expr[];
  ensures: Expr[];
  body: Expr;
}

export type ActionClause = ({ kind: 'let' } & Binding) | { kind: 'requires'; value: Expr };

export interface Action extends Named {
  params: Field[];
  clauses: ActionClause[];
  updates: Binding[];
}

export interface Machine extends Named {
  pub: boolean;
  state: Field[];
  init: Binding[];
  actions: Action[];
  views: Fn[];
  invariants: Binding[];
  terminal?: Expr;
}

export interface Program {
  structs: (Named & { pub: boolean; fields: Field[] })[];
  enums: (Named & { pub: boolean; variants: (Named & { types: Type[] })[] })[];
  functions: Fn[];
  machines: Machine[];
}
