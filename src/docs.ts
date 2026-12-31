import exploration from '../docs/exploration.md' with { type: 'text' };
import language from '../docs/language.md' with { type: 'text' };

export const docsIndex = `Rust expressions. Nat unsigned. No return. Pick one via dunlinc docs <topic> then dunlinc --check -
functions - fn let if
data - struct enum match
collections - List Set Map
contracts - fn requires ensures proof
machines - state actions next invariants
edits - repairs
verification - exploration
diagnostics - errors
syntax - differences
types - numbers operators
grammar - EBNF`;

export const docs: ReadonlyMap<string, string> = readTopics(`${language}\n\n${exploration}`);

function readTopics(markdown: string): Map<string, string> {
  const topics = new Map<string, string[]>();
  let root = '';
  let lines: string[] = [];
  function append(text: string): undefined {
    lines.push(text);
  }
  Bun.markdown.render(markdown, {
    heading(title, { level }) {
      if (level === 1) return;
      const name = title.toLowerCase();
      if (level === 2) root = name;
      const id = level === 2 ? name : `${root}.${name}`;
      if (topics.has(id)) throw new Error(`Duplicate topic ${id}`);
      if (level === 3) topics.get(root)!.push(`dunlinc docs ${id}`);
      lines = [];
      topics.set(id, lines);
    },
    paragraph: append,
    listItem: append,
    code: (text, meta) => append(`\`\`\`${meta?.language ?? ''}\n${text.trimEnd()}\n\`\`\``),
    td: (text) => text + ' ',
    th: (text) => text + ' ',
    tr: (text) => append(text.trimEnd()),
  });
  return new Map([...topics].map(([name, body]) => [name, body.join('\n')]));
}
