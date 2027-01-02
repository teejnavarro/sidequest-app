// What a picture's file box holds: nothing, or a picture already made small. The picture as it
// was picked never stays in the box, so a form can't send it.
export function pictureSlot(shrink: (file: File) => Promise<File>, put: (file: File | null) => void) {
  let last: File | null = null;
  let latest = 0;

  return {
    // The small picture, or null when a later pick or `clear` has taken over.
    async pick(file: File): Promise<File | null> {
      const turn = ++latest;
      put(last);
      try {
        const small = await shrink(file);
        if (turn !== latest) return null;
        last = small;
        put(small);
        return small;
      } catch (error) {
        if (turn !== latest) return null;
        throw error;
      }
    },
    clear() {
      latest++;
      last = null;
      put(null);
    },
  };
}
