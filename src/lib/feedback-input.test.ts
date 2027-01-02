import { expect, it } from "vitest";

// What a message must be before it is sent, in the approved words. That what was typed comes back
// is checked in src/app/feedback/actions.test.ts.

async function check(raw: { kind: unknown; message: unknown }) {
  let rules;
  try {
    rules = await import("./feedback-input");
  } catch (error) {
    return expect.fail(`src/lib/feedback-input.ts can't be used: ${error}`);
  }
  return rules.validateFeedback(raw);
}

const NO_KIND = "Pick Bug or Suggestion first.";
const NO_WORDS = "Write a few words first.";

it.each([
  ["no kind", { kind: null, message: "It jumps." }, { kind: NO_KIND }],
  ["a kind that doesn't exist", { kind: "praise", message: "It jumps." }, { kind: NO_KIND }],
  ["an empty message", { kind: "bug", message: "" }, { message: NO_WORDS }],
  ["only spaces and line breaks", { kind: "bug", message: " \r\n " }, { message: NO_WORDS }],
  ["only characters that don't show", { kind: "bug", message: "\u200b\u2800" }, { message: NO_WORDS }],
  ["nothing at all", { kind: null, message: null }, { kind: NO_KIND, message: NO_WORDS }],
  [
    "1,001 characters",
    { kind: "bug", message: "a".repeat(1001) },
    { message: "Your message is 1,001 characters. The most you can send is 1,000." },
  ],
  [
    "no kind and 1,012 characters",
    { kind: null, message: "a".repeat(1012) },
    { kind: NO_KIND, message: "Your message is 1,012 characters. The most you can send is 1,000." },
  ],
])("refuses %s in the approved words", async (_, raw, errors) => {
  expect(await check(raw)).toEqual({ ok: false, errors });
});

it("accepts 1,000 characters, counting a line break and an emoji as one each", async () => {
  const start = `${"a".repeat(499)}😀`;
  const end = "b".repeat(499);
  // A browser posts the line break of a text box as two characters.
  expect(await check({ kind: "suggestion", message: `  ${start}\r\n${end}\r\n` })).toEqual({
    ok: true,
    value: { kind: "suggestion", message: `${start}\n${end}` },
  });
});
