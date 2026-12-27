// Places the trip already has that look like the one being typed. People spell the same place
// differently ("Ben Tanh" for "Bến Thành"), so a near match counts: better to show one too many
// than to let it go on the list twice. Plain functions: safe on the client and the server.
import { foldText } from "@/lib/search-text";

export type IdeaName = {
  id: string;
  name: string;
  type: string;
  addedBy: string;
  day: string | null;
};

function wordsOf(text: string): string[] {
  return foldText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// The number of letters to add, drop or change to turn one word into the other.
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

// Short words must be the same; longer ones may be a letter or two off.
function sameWord(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  const allowed = shorter <= 3 ? 0 : shorter <= 6 ? 1 : 2;
  // Lengths further apart than that can't match, so a huge pasted word costs nothing.
  return Math.abs(a.length - b.length) <= allowed && editDistance(a, b) <= allowed;
}

// How alike the two names are, from 0 (don't show it) to 1.
function score(typed: string[], name: string[]): number {
  const used = new Set<number>();
  typed.forEach((word, i) => {
    // The last word may be only half typed.
    const half = i === typed.length - 1 && word.length >= 2;
    const found = name.findIndex(
      (other, j) => !used.has(j) && (sameWord(word, other) || (half && other.startsWith(word))),
    );
    if (found >= 0) used.add(found);
  });
  const needed = Math.ceil((Math.min(typed.length, name.length) * 2) / 3);
  if (used.size === 0 || used.size < needed) return 0;
  return used.size / Math.max(typed.length, name.length);
}

// The closest three, best first (ties keep the order given), and how many more there are.
export function similarIdeas(typed: string, ideas: IdeaName[]): { top: IdeaName[]; more: number } {
  if (Array.from(typed.trim()).length < 3) return { top: [], more: 0 };
  const words = wordsOf(typed);
  const found = ideas
    .map((idea) => ({ idea, score: score(words, wordsOf(idea.name)) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score);
  return { top: found.slice(0, 3).map((match) => match.idea), more: Math.max(found.length - 3, 0) };
}
