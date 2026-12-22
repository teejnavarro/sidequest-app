// Text as search sees it: no accents, no capitals. "Chợ Bến Thành" becomes "cho ben thanh".
// Vietnamese đ is a letter of its own, not a d with an accent, so it is swapped by hand.
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d");
}

// True when every word typed is somewhere in the text, in any order. An empty search finds all.
export function matchesSearch(text: string, query: string): boolean {
  const folded = foldText(text);
  return foldText(query)
    .split(/\s+/)
    .every((word) => folded.includes(word));
}
