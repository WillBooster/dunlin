export function codeSamples(markdown: string, language: string): string[] {
  const samples: string[] = [];
  Bun.markdown.render(markdown, {
    code(value, meta) {
      if (meta?.language === language) samples.push(value);
      return '';
    },
  });
  return samples;
}
