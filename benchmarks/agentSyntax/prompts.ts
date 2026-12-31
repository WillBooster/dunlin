import type { Dialect } from '../../src/ast';
import { examples, topics } from '../../src/help';
import type { Task } from './tasks';

export const variants = {
  A: 'classic',
  B: 'classic',
  C: 'rust',
  D: 'typescript',
  E: 'next',
  F: 'next',
  G: 'inline',
  H: 'inline',
  I: 'inline',
  J: 'inline',
  K: 'inline',
} as const;
export type Variant = keyof typeof variants;

export function prompt(task: Task, variant: Variant): string {
  if (variant === 'F' || variant === 'G' || variant === 'H' || variant === 'I' || variant === 'J' || variant === 'K')
    return `Write Dunlin source only. No tools, explanations or Markdown.
${focusedGuide(task.topic, variant)}

${task.nativePrompt(variants[variant])}`;
  const dialect = variants[variant];
  return `Write a Dunlin program. Respond with source code only. No tools, explanations or Markdown. The task's signature describes names and types, not syntax. Follow this reference.

${guide(dialect, variant === 'A')}

Task
${task.prompt(dialect)}`;
}

function focusedGuide(topic: Task['topic'], variant: 'F' | 'G' | 'H' | 'I' | 'J' | 'K'): string {
  if (variant === 'K') return topics[topic];
  if (variant === 'J' || (variant === 'I' && topic !== 'machines')) return examples[topic];
  if (topic === 'machines') return machineGuides[variant];
  if (topic === 'data')
    return `${topics.functions}
pub struct Pair { x: Int, y: Int }
Pair { x: p.y, y: p.x }
pub enum Item { Empty, Full(Nat) }
match v { Item::Empty => 0, Item::Full(n) => n }
Option<T> has Some(x), None. Result<T,E> has Ok(x), Err(e).
List<T> .at(i) .append(x), Set<T> .add(x) .contains(x), Map<K,V> .get(k) .put(k,v). All have .size(). Sets and maps have .remove(k). Lookups yield Option. Updates return new values.`;
  return examples[topic];
}

const splitMachine = `Rust expressions, if b { x } else { y }, no return. Nat unsigned. Operators + - * == != < <= > >= ! && ||.
pub machine Meter {
  state { x: Nat, old: Nat }
  init { x: 0, old: 0 }
  action add(n: Nat) { requires n > 0; let k = x + n; next { x: k, old: x } }
  pub view read() -> Nat { x }
  invariant ordered { x >= old }
  terminal { x >= 10 }
}
Read bare field names. One next block per action. All updates read the previous state. Omitted fields persist. Terminal or false guard rejects. Express every state constraint in invariants.`;

const inlineExample = `pub machine Meter {
  state { x: Nat = 0, old: Nat = 0 }
  action add(n: Nat) { requires n > 0; let k = x + n; next { x: k, old: x } }
  pub view read() -> Nat { x }
  invariant ordered { x >= old }
  terminal { x >= 10 }
}`;

const rejectionExample = `${inlineExample}
Bare fields. One next reads old values. Omitted fields persist. "Add only if positive" means requires n > 0; a false guard rejects. Never use if b { x } else { y } to simulate rejection. Terminal rejects all. Put every state constraint in invariants.`;

const machineGuides = {
  F: splitMachine,
  G: `Rust expressions, if b { x } else { y }, no return. Nat unsigned. Operators + - * == != < <= > >= ! && ||.
${inlineExample}
Bare fields. One next block per action reads old values. Omitted fields persist. Encode every action restriction with requires. Rejection differs from a no-op. Terminal rejects all. Encode all state constraints in invariants.`,
  H: `Rust expressions, no return. Nat unsigned. + - * == != < <= > >= ! && ||.
${rejectionExample}`,
  I: `Rust expression syntax. No return or conversions. "" is String. Nat unsigned. + - * == != < <= > >= ! && ||.
${rejectionExample}`,
};

const openings = {
  classic:
    'Begin with core 1; then a newline. End each binding, contract and assignment with a newline, never a semicolon.',
  typescript: 'Use TypeScript-style function declarations, const and return.',
  rust: 'Use Rust-style functions, immutable let bindings ending in ; and trailing expressions. No return.',
};

export function guide(dialect: Exclude<Dialect, 'inline'>, long = false): string {
  const ts = dialect === 'typescript';
  const classic = dialect === 'classic';
  const dotted = ts || classic;
  const visibility = ts ? 'export' : 'pub';
  const keyword = ts ? 'const' : 'let';
  const separator = classic ? '' : ';';
  const equal = classic ? '=' : ':';
  const end = classic ? '' : ',';
  const arrow = ts ? ':' : ' ->';
  const yieldValue = (expr: string) => (ts ? `return ${expr};` : expr);
  const update =
    dialect === 'next'
      ? 'next { n: k, old: n }'
      : `n = k${separator}
    old = n${separator}`;
  return `${openings[dialect === 'next' ? 'rust' : dialect]}
${visibility} ${ts ? 'function' : 'fn'} spend(n: Nat, cost: Nat)${arrow} Nat
  requires n >= cost${separator}
  ensures result + cost == n${separator}
{
  ${keyword} rest = n - cost${separator}
  ${yieldValue('rest')}
}
${visibility} ${dotted ? 'type Pair =' : 'struct Pair'} { x: Int, y: Int }
${visibility} enum Item { Empty, Full(Nat) }
Construct Pair { x: 1, y: 2 }. Use if b { x } else { y } and match v { Empty => 0, Full(n) => n }. Qualify variants with Item${dotted ? '.' : '::'}Empty.
Nat (unsigned), Int (signed), Bool, String, Option<T> (Some(x), None), Result<T,E> (Ok(x), Err(e)). No mixing numeric types. + - * == != < <= > >= ! && ||. No loops, mutation or recursion. No implicit names.
List<T> [1,2] has .at(i), .append(x). Set<T> emptySet() has .add(x), .contains(x). Map<K,V> emptyMap() has .get(k), .put(k,v). Sets and maps have .remove(key). Lookups yield Option. All support .size(). Updates return new values.
${visibility} machine Meter {
  state { n: Nat, old: Nat }
  init {
    n ${equal} 0${end}
    old ${equal} 0
  }
  action tick() {
    requires n < 10${separator}
    ${keyword} k = n + 1${separator}
    ${update}
  }
  ${visibility} view read()${arrow} Nat { ${yieldValue('n')} }
  invariant ordered { old <= n }
  terminal { n == 10 }
}
Read fields by bare name. Every update reads the pre-action state. Omitted fields persist. False guards and terminal states reject actions.${long ? '\n' + details : ''}`;
}

const details = `The file is a self-contained program. A function or view starts with its visibility, keyword, declared name, parameter list and result type. Each parameter has a name, a colon and its type. Separate parameters with commas. Use no semicolons after the header. Write contracts before the function body. Each requires clause must hold for accepted arguments. Every ensures clause must hold of the returned result. Each contract occupies its own line. Internal calls check contracts too.
A block contains zero or more let bindings followed by one expression. The expression computes the value of the entire block. Use curly braces around the body. Each binding is local, immutable and visible in the following lines. To bind a value with a known type, write let name: Type = value. A bare decimal defaults to Nat unless context specifies Int. Subtracting a larger Nat is a runtime error. Multiplication binds tighter than addition and subtraction. Comparisons yield a Boolean. Logical conjunction and disjunction short-circuit. Group operations with parentheses.
For a record, supply every field. Use Pair { x: p.y, y: p.x } to exchange coordinates. Read a field with a dot. Variants may hold zero or more arguments. In a match list a comma-separated arm per variant, with the pattern on the left, => in the middle and the value on the right. All arms must have the same result type. Match an optional value using match item { Some(x) => x, None => 0 }.
Machine declarations start with state followed by init, then actions, views, invariants and a terminal condition. Assign each initial value once. Keep guards above local bindings and all updates after bindings. Compute each new field from the previous values or local bindings. Assign a field at most once. An invariant must hold at initialization and after every accepted action. Name every invariant. Omit parentheses after its name. An invariant failure is an error. A terminal expression should be true exactly at completion. Only use actions to change state. A view queries state and gives back a value.`;
