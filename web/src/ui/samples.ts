// The repo's own test puzzles (../puzzles/*.txt), bundled into one lazily-loaded chunk.
const files = import.meta.glob('../../../puzzles/*.txt', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;

/** Random puzzle text of a level ("easy" | "med" | "hard"), with its file name. */
export function randomSample(level: string): { name: string; text: string } | null {
  const keys = Object.keys(files).filter((k) => new RegExp(`/${level}\\d+\\.txt$`).test(k));
  if (!keys.length) return null;
  const key = keys[Math.floor(Math.random() * keys.length)];
  return { name: key.split('/').pop()!.replace('.txt', ''), text: files[key] };
}
