import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getConfig } from "./config";
import { transaction } from "./db";
import { schoolFixture, seedRun } from "./fixtures";
import { sessionAccount } from "./queries";

export const sessionCookie = "trinetra_session";
export const nonceCookie = "trinetra_login";
export const lifetime = 60 * 60;
export const cookieOptions = () => ({
  httpOnly: true, sameSite: "strict" as const, path: "/",
  secure: getConfig().APP_ORIGIN.startsWith("https:"),
});

// Only School A participates in the local picker. The browser supplies just a slot.
const school = schoolFixture("A");
export const accounts = [
  { slot: "one", id: school.primary.learnerId, label: "learner-17", role: "learner" },
  { slot: "two", id: school.purchases[1].learnerId, label: "learner-18", role: "learner" },
  { slot: "three", id: school.operatorId, label: "operator-A", role: "operator" },
  { slot: "four", id: school.managerId, label: "manager-A", role: "manager" },
] as const;

function digest(purpose: string, token: string) {
  return createHmac("sha256", getConfig().SESSION_SECRET).update(purpose + ":" + token).digest("hex");
}

export function csrfToken(intent: "login" | "logout", binding: string) {
  return digest(intent, binding);
}

export function validCsrf(intent: "login" | "logout", binding: string | undefined, value: FormDataEntryValue | null) {
  if (!binding || typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) return false;
  return timingSafeEqual(Buffer.from(value), Buffer.from(csrfToken(intent, binding)));
}

export async function resolveSession(token?: string) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const row = await transaction(client => sessionAccount(client, school.schoolId, digest("session", token)));
  if (!row) return null;
  return { sessionId: row.session_id, schoolId: row.school_id, accountId: row.account_id, role: row.role, label: row.ref };
}

export type Session = NonNullable<Awaited<ReturnType<typeof resolveSession>>>;

// Removing the old session and creating its replacement commit together.
export async function rotateSession(previous: string | undefined, slot?: typeof accounts[number] | "fresh" | {id:string;label:string;role:"learner"}) {
  return transaction(async client => {
    if (previous) {
      await client.query(`UPDATE sessions SET revoked_at = clock_timestamp()
        WHERE school_id = $1 AND token_hash = $2 AND revoked_at IS NULL`,
      [school.schoolId, digest("session", previous)]);
    }
    if (!slot) return null;
    if (slot==="fresh" && getConfig().CLOCK_MODE!=="fixture") throw Error("Demo unavailable");
    const account=slot==="fresh"?await seedRun(client):slot;
    const token = randomBytes(32).toString("base64url");
    const inserted = await client.query(`
      INSERT INTO sessions(school_id, account_id, token_hash, expires_at)
      SELECT school_id, id, $5, clock_timestamp() + $6 * interval '1 second'
      FROM accounts WHERE school_id=$1 AND id=$2 AND role=$3 AND ref=$4`,
    [school.schoolId, account.id, account.role, account.label, digest("session", token), lifetime]);
    if (!inserted.rowCount) throw new Error("Seeded account unavailable");
    return token;
  });
}
