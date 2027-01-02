import { expect, it } from "vitest";

// Sidequest sends a request to whatever address a phone registers, so only the real push services
// may get through.
//
// A choice the spec leaves open, so the build should match it: readPhone is given the same three
// fields it returns, { address, p256dh, auth }.

const keys = {
  p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"),
  auth: Buffer.alloc(16, 9).toString("base64url"),
};

async function read(address: unknown) {
  let rule;
  try {
    rule = await import("./push-address");
  } catch (error) {
    return expect.fail(`src/lib/push-address.ts can't be used: ${error}`);
  }
  return rule.readPhone({ address, ...keys });
}

it.each([
  ["Google", "https://fcm.googleapis.com/fcm/send/abc:123"],
  ["Apple", "https://web.push.apple.com/QGuQyavXutnMH"],
  ["Mozilla", "https://updates.push.services.mozilla.com/wpush/v2/gAAAA"],
  ["Microsoft", "https://wns2-sg2p.notify.windows.com/w/?token=BQYAAA"],
])("accepts an address of %s", async (_, address) => {
  expect(await read(address)).toEqual({ address, ...keys });
});

it.each([
  ["http", "http://fcm.googleapis.com/fcm/send/abc"],
  ["another host", "https://example.com/fcm.googleapis.com"],
  ["a look-alike that starts with the real host", "https://fcm.googleapis.com.example.com/fcm/send/abc"],
  ["a look-alike that ends with the real host", "https://evilfcm.googleapis.com/fcm/send/abc"],
  ["a look-alike of Apple's hosts", "https://evilpush.apple.com/abc"],
  ["a user name", "https://someone@fcm.googleapis.com/fcm/send/abc"],
  ["the real host as the user name", "https://fcm.googleapis.com@example.com/fcm/send/abc"],
  ["a port", "https://fcm.googleapis.com:8443/fcm/send/abc"],
  ["something that isn't an address", "fcm.googleapis.com"],
  ["a list", ["https://fcm.googleapis.com/fcm/send/abc"]],
])("refuses %s", async (_, address) => {
  expect(await read(address)).toBeNull();
});
