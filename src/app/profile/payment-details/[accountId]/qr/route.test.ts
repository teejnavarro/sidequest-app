import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), getQrForViewer: vi.fn(), readImage: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("@/lib/payments", () => ({ getQrForViewer: mocks.getQrForViewer }));
vi.mock("@/lib/blob-store", () => ({ readImage: mocks.readImage }));

const call = () =>
  GET(new Request("http://localhost/profile/payment-details/a1/qr"), {
    params: Promise.resolve({ accountId: "a1" }),
  });

const imageOf = (bytes: ArrayLike<number>) => ({
  statusCode: 200,
  stream: new Response(new Uint8Array(bytes)).body!,
  blob: { contentType: "image/jpeg" },
});

const picture = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4];

// The picture as the app stores it, locked for one account.
async function lockedFor(accountId: string) {
  try {
    const { lockQr } = await import("@/lib/payment-lock");
    return lockQr(accountId, new Uint8Array(picture));
  } catch (error) {
    return expect.fail(`src/lib/payment-lock.ts can't lock a picture: ${error}`);
  }
}

describe("GET payment details QR", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("PAYMENT_KEYS", `v1=${randomBytes(32).toString("base64")}`); // made up, never a real key
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", name: "Ben", image: null });
  });

  it("gives an allowed viewer the image with private, no-store and nosniff headers", async () => {
    mocks.getQrForViewer.mockResolvedValue("qr/a.jpg");
    mocks.readImage.mockResolvedValue(imageOf([0xff, 0xd8, 0xff, 1]));
    const response = await call();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Disposition")).toBe("inline");
    expect(response.headers.get("Location")).toBeNull();
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 1]);
    expect(mocks.getQrForViewer).toHaveBeenCalledWith("a1", "u1");
    expect(mocks.readImage).toHaveBeenCalledWith("qr/a.jpg");
  });

  it("gives a stranger or a person who left the same 404, and never reads the file", async () => {
    mocks.getQrForViewer.mockResolvedValue(null);
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
    expect(response.headers.get("Content-Type")).not.toContain("image");
    expect(mocks.readImage).not.toHaveBeenCalled();
  });

  it("gives the same 404 when the file is missing from the store", async () => {
    mocks.getQrForViewer.mockResolvedValue("qr/gone.jpg");
    mocks.readImage.mockResolvedValue(null);
    const missing = await call();
    mocks.getQrForViewer.mockResolvedValue(null);
    const refused = await call();
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe(await refused.text());
    expect([...missing.headers].sort()).toEqual([...refused.headers].sort());
  });

  it("opens a locked QR and gives the original picture with the same headers", async () => {
    mocks.getQrForViewer.mockResolvedValue("qr/a.jpg");
    mocks.readImage.mockResolvedValue(imageOf(picture));
    const plain = await call();
    mocks.getQrForViewer.mockResolvedValue("qr/a.bin");
    mocks.readImage.mockResolvedValue(imageOf(await lockedFor("a1")));
    const response = await call();
    expect(response.status).toBe(200);
    expect([...new Uint8Array(await response.arrayBuffer())]).toEqual(picture);
    expect([...response.headers].sort()).toEqual([...plain.headers].sort());
  });

  it("gives the same 404 for a locked QR that can't be opened", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getQrForViewer.mockResolvedValue("qr/a.bin");
    mocks.readImage.mockResolvedValue(imageOf(await lockedFor("another-account")));
    const damaged = await call();
    expect(mocks.readImage).toHaveBeenCalledTimes(1);
    mocks.getQrForViewer.mockResolvedValue(null);
    const refused = await call();
    expect(damaged.status).toBe(404);
    expect(await damaged.text()).toBe(await refused.text());
    expect([...damaged.headers].sort()).toEqual([...refused.headers].sort());
    error.mockRestore();
  });

  it("gives the same 404 when the file stops halfway", async () => {
    mocks.getQrForViewer.mockResolvedValue("qr/a.bin");
    mocks.readImage.mockResolvedValue({
      statusCode: 200,
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([0x76, 0x31, 0x3a]));
          controller.error(new Error("connection dropped"));
        },
      }),
    });
    const broken = await call();
    mocks.getQrForViewer.mockResolvedValue(null);
    const refused = await call();
    expect(broken.status).toBe(404);
    expect(await broken.text()).toBe(await refused.text());
    expect([...broken.headers].sort()).toEqual([...refused.headers].sort());
  });
});
