import { describe, expect, it } from "vitest";
import { pictureSlot } from "./picture-slot";

const original = (name: string) => new File(["as picked"], `${name}.png`);
const small = (name: string) => new File(["small"], `${name}.jpg`);

// A form's file box, and a shrink that finishes when the test says so. As in the browser,
// choosing a file puts the original in the box before the slot hears about it.
function form() {
  let box: File | null = null;
  const running = new Map<File, { resolve: (file: File) => void; reject: (error: Error) => void }>();
  const slot = pictureSlot(
    (file) => new Promise<File>((resolve, reject) => running.set(file, { resolve, reject })),
    (file) => {
      box = file;
    },
  );
  return {
    box: () => box,
    choose(file: File) {
      box = file;
      return slot.pick(file);
    },
    remove: () => slot.clear(),
    finish: (file: File, result: File) => running.get(file)!.resolve(result),
    fail: (file: File, error: Error) => running.get(file)!.reject(error),
  };
}

async function formHolding(file: File) {
  const page = form();
  const first = original("first");
  const picking = page.choose(first);
  page.finish(first, file);
  await picking;
  return page;
}

describe("the picture a form's file box holds", () => {
  it("is nothing until the first small picture is ready, then that one", async () => {
    const page = form();
    const [picked, ready] = [original("a"), small("a")];
    const picking = page.choose(picked);
    expect(page.box()).toBeNull();
    page.finish(picked, ready);
    expect(await picking).toBe(ready);
    expect(page.box()).toBe(ready);
  });

  it("is the earlier small picture while the next one is made smaller", async () => {
    const earlier = small("earlier");
    const page = await formHolding(earlier);
    const [picked, ready] = [original("b"), small("b")];
    const picking = page.choose(picked);
    expect(page.box()).toBe(earlier);
    page.finish(picked, ready);
    await picking;
    expect(page.box()).toBe(ready);
  });

  it("is nothing when the first picture can't be made smaller", async () => {
    const page = form();
    const picked = original("a");
    const picking = page.choose(picked);
    page.fail(picked, new Error("unreadable"));
    await expect(picking).rejects.toThrow("unreadable");
    expect(page.box()).toBeNull();
  });

  it("stays the earlier small picture when the next one can't be made smaller", async () => {
    const earlier = small("earlier");
    const page = await formHolding(earlier);
    const picked = original("b");
    const picking = page.choose(picked);
    page.fail(picked, new Error("unreadable"));
    await expect(picking).rejects.toThrow("unreadable");
    expect(page.box()).toBe(earlier);
  });

  it("is the later pick's, also when the earlier pick finishes last", async () => {
    const page = form();
    const [one, two, ready] = [original("one"), original("two"), small("two")];
    const [pickingOne, pickingTwo] = [page.choose(one), page.choose(two)];
    page.finish(two, ready);
    expect(await pickingTwo).toBe(ready);
    page.finish(one, small("one"));
    expect(await pickingOne).toBeNull();
    expect(page.box()).toBe(ready);
  });

  it("is the later pick's when the earlier pick fails last, and no error is reported", async () => {
    const page = form();
    const [one, two, ready] = [original("one"), original("two"), small("two")];
    const [pickingOne, pickingTwo] = [page.choose(one), page.choose(two)];
    page.finish(two, ready);
    await pickingTwo;
    page.fail(one, new Error("unreadable"));
    expect(await pickingOne).toBeNull();
    expect(page.box()).toBe(ready);
  });

  it("stays nothing after Remove, also when a pick finishes later", async () => {
    const page = await formHolding(small("earlier"));
    const picked = original("b");
    const picking = page.choose(picked);
    page.remove();
    expect(page.box()).toBeNull();
    page.finish(picked, small("b"));
    expect(await picking).toBeNull();
    expect(page.box()).toBeNull();
  });
});
