import type { AgentRun } from "./provider";
import { intakeOutput, type Intake } from "./schemas";
import { sameSet } from "./registry";

const questions = {
  SESSION: "Can you sign in with the account used for this course?",
  COURSE: "Which course is locked?",
  ORDER_SELECTION: "Which of your orders is this about?",
};

// Extract only a closed vocabulary. Never forward free text, even after
// pattern-based redaction, since names and secrets have no reliable syntax.
export function intakeContext(text: string, signedIn: boolean, aliases: string[], ambiguousOrder = false) {
  const ticket = text.slice(0,4096).normalize("NFKC").toLowerCase();
  const login = /sign[ -]?in|log[ -]?in|लॉगिन/.test(ticket);
  const locked = /lock|access|can't open|cannot open|unable to open|not open|won't open|nahi|nahin|band hai|नहीं|लॉक|एक्सेस/.test(ticket);
  const paid = /paid|payment|purchased|bought|भुगतान|पेमेंट/.test(ticket);
  const languageHint = /[\u0900-\u097f]/.test(ticket) ? "Hindi" : /\b(kal|gayi|abhi|hai|nahi|tha)\b/.test(ticket) ? "Hinglish" : "English";
  const courseAliases = signedIn ? aliases.filter(alias => /^C[1-9][0-9]?$/.test(alias)) : [];
  const ticketText = [paid && "paid", locked && "locked", login && "sign in"].filter(Boolean).join(" ") || "other";
  return { ticketText, identityStatus: signedIn ? "verified" : "unverified", courseAliases, languageHint,
    ambiguousOrder: signedIn && ambiguousOrder };
}

export async function intake(run: AgentRun, input: ReturnType<typeof intakeContext>) {
  const intent = input.ticketText.includes("sign in") ? "SIGN_IN" :
    input.ticketText.includes("locked") ? "MISSING_ACCESS" : "OTHER";
  const need = input.identityStatus !== "verified" || intent === "SIGN_IN" ? "SESSION" :
    intent === "OTHER" ? null : input.courseAliases.length !== 1 ? "COURSE" : input.ambiguousOrder ? "ORDER_SELECTION" : null;
  const expected: Intake = { intent, courseAlias: !need && intent === "MISSING_ACCESS" ? input.courseAliases[0] : null,
    missing: need ? [need] : [], next: need ? "CLARIFY" : intent === "OTHER" ? "HUMAN" : "INVESTIGATE" };
  const output = await run.ask("intake","INTAKE",input,intakeOutput,expected, answer =>
    answer.intent === expected.intent && answer.courseAlias === expected.courseAlias &&
    sameSet(answer.missing,expected.missing) && answer.next === expected.next);
  return { output, question: need ? questions[need] : null };
}
