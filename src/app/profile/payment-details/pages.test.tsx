import { Children, isValidElement, Suspense, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentDetailsCard } from "../payment-details-card";
import DeletePaymentDetailsPage from "./[accountId]/delete/page";
import EditPaymentDetailsPage from "./[accountId]/edit/page";

const mocks = vi.hoisted(() => ({
  getCurrentUserForPage: vi.fn(),
  getMyPaymentAccount: vi.fn(),
  listMyPaymentAccounts: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("@/lib/current-user", () => ({ getCurrentUserForPage: mocks.getCurrentUserForPage }));
vi.mock("@/lib/payments", () => ({
  getMyPaymentAccount: mocks.getMyPaymentAccount,
  listMyPaymentAccounts: mocks.listMyPaymentAccounts,
}));
vi.mock("./actions", () => ({ savePaymentAccountAction: vi.fn(), deletePaymentAccountAction: vi.fn() }));

type Props = { params: Promise<{ accountId: string }> };
const props: Props = { params: Promise.resolve({ accountId: "a1" }) };
const hidden = (kind: "gcash" | "maya" | "bank") => ({ id: "a1", kind, unreadable: true });
const readable = { id: "a2", kind: "gcash", bankName: null, accountName: "Maya Cruz", number: "09171234567", hasQr: true };

// The component a page keeps inside Suspense, wherever in the page that is.
function insideSuspense(node: ReactNode): ReactElement<Props> | null {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (child.type === Suspense) return child.props.children as ReactElement<Props>;
    const found = insideSuspense(child.props.children);
    if (found) return found;
  }
  return null;
}

async function render(page: typeof EditPaymentDetailsPage | typeof DeletePaymentDetailsPage) {
  const content = insideSuspense((page as (p: Props) => ReactElement)(props))!;
  return renderToStaticMarkup(await (content.type as (p: Props) => Promise<ReactElement>)(content.props));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUserForPage.mockResolvedValue({ id: "u1", name: "Maya", image: null });
});

describe("the Payment details card", () => {
  const renderCard = async () => renderToStaticMarkup(await PaymentDetailsCard({ userId: "u1" }));

  it("says which account can't be shown, still links to it, and shows the one beside it", async () => {
    mocks.listMyPaymentAccounts.mockResolvedValue([hidden("bank"), readable]);
    await expect(renderCard()).resolves.toContain("We can&#x27;t show this one right now");
    const [bankRow, walletRow] = (await renderCard()).split("<li").slice(1);
    expect(bankRow).toContain(">Bank account<");
    expect(bankRow).toContain('href="/profile/payment-details/a1/edit"');
    expect(bankRow).not.toMatch(/••••|QR added|undefined/);
    expect(walletRow).toContain("0917 123 4567 · Maya Cruz · QR added");
    expect(walletRow).not.toContain("right now");
  });
});

describe("opening details that can't be shown", () => {
  it.each([
    ["bank", "Bank account"],
    ["gcash", "GCash"],
    ["maya", "Maya"],
  ] as const)("for %s shows the note, Try again and Delete instead of the form", async (kind, title) => {
    mocks.getMyPaymentAccount.mockResolvedValue(hidden(kind));
    await expect(render(EditPaymentDetailsPage)).resolves.toContain(
      "We can&#x27;t show these details right now. Try again later. If they still don&#x27;t show, delete them and add them again.",
    );
    const html = await render(EditPaymentDetailsPage);
    expect(html).toContain(`>${title}</h1>`);
    expect(html).toContain('href="/profile"');
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Try again<\/button>/);
    expect(html).toMatch(/<a[^>]*href="\/profile\/payment-details\/a1\/delete"[^>]*>(?:(?!<\/a>).)*Delete these details<\/a>/);
    expect(html).not.toMatch(/<input|<form/);
  });
});

describe("opening details that can be shown", () => {
  it("shows them in the form under the usual title, without the note", async () => {
    mocks.getMyPaymentAccount.mockResolvedValue({ ...readable, id: "a1" });
    const html = await render(EditPaymentDetailsPage);
    expect(html).toContain(">Edit payment details</h1>");
    expect(html).toContain('value="Maya Cruz"');
    expect(html).toMatch(/value="0917 ?123 ?4567"/);
    expect(html).toContain('src="/profile/payment-details/a1/qr"');
    expect(html).toContain('href="/profile/payment-details/a1/delete"');
    expect(html).not.toContain("Try again");
  });
});

describe("deleting details that can't be shown", () => {
  it("asks about the kind of account, not a stored name", async () => {
    const questions: Record<string, string | undefined> = {};
    for (const kind of ["bank", "gcash", "maya"] as const) {
      mocks.getMyPaymentAccount.mockResolvedValue(hidden(kind));
      questions[kind] = (await render(DeletePaymentDetailsPage)).match(/<h2[^>]*>([^<]*)<\/h2>/)?.[1];
    }
    expect(questions).toEqual({
      bank: "Delete your bank details?",
      gcash: "Delete your GCash details?",
      maya: "Delete your Maya details?",
    });
  });
});
