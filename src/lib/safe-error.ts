import "server-only";
import type { NeonHttpDatabase, NeonHttpSession } from "drizzle-orm/neon-http";

// What an error may say in a log: error names, fixed codes, and SQL without its values.
const SAFE_CODE = /^[A-Z0-9_]{1,40}$/;
const SAFE_NAME = /^[A-Za-z]{1,30}Error$/;

// An error and what is under it. Neon keeps a connection error in `sourceError`.
function errorChain(value: unknown): Record<string, unknown>[] {
  const chain: Record<string, unknown>[] = [];
  let current = value;
  for (let depth = 0; depth < 5 && typeof current === "object" && current; depth++) {
    const error = current as Record<string, unknown>;
    chain.push(error);
    current = error.cause ?? error.sourceError;
  }
  return chain;
}

// Names and fixed codes only. An error's message is never used, because it can hold values.
export function safeErrorLabels(value: unknown): string[] {
  const labels: string[] = [];
  for (const error of errorChain(value)) {
    const { name, code, digest } = error;
    if (typeof name === "string" && SAFE_NAME.test(name)) labels.push(name);
    for (const fixed of [code, digest]) {
      if (typeof fixed === "string" && SAFE_CODE.test(fixed)) labels.push(fixed);
    }
    if (error instanceof DatabaseError) labels.push(...error.labels);
  }
  return [...new Set(labels)];
}

// The only error a failed query gives its caller. It holds no value, and nothing from the
// database's own message. `code` stays, because "already exists" checks read it.
class DatabaseError extends Error {
  declare code?: string;
  labels: string[];

  constructor(original: unknown, statement?: string) {
    const labels = safeErrorLabels(original);
    super(`Failed query (${labels.join(", ")})${statement ? `: ${statement}` : ""}`);
    this.name = "DatabaseError";
    this.labels = labels;
    for (const { code } of errorChain(original)) {
      if (typeof code === "string" && SAFE_CODE.test(code)) {
        this.code = code;
        break;
      }
    }
  }
}

// Every query and batch goes through the database's session, so the rule is applied there.
export function withSafeErrors<T extends NeonHttpDatabase<Record<string, unknown>>>(db: T): T {
  const session = db._.session as unknown as NeonHttpSession<Record<string, unknown>, never>;

  const prepareQuery = session.prepareQuery;
  session.prepareQuery = function (this: typeof session, ...args: Parameters<typeof prepareQuery>) {
    const prepared = prepareQuery.apply(this, args);
    const execute = prepared.execute;
    prepared.execute = async function (this: typeof prepared, ...values: Parameters<typeof execute>) {
      try {
        return await execute.apply(this, values);
      } catch (error) {
        throw new DatabaseError(error, prepared.getQuery().sql);
      }
    };
    return prepared;
  } as typeof prepareQuery;

  const batch = session.batch;
  session.batch = async function (this: typeof session, ...args: Parameters<typeof batch>) {
    try {
      return await batch.apply(this, args);
    } catch (error) {
      throw new DatabaseError(error);
    }
  } as typeof batch;

  return db;
}
