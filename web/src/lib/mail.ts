import type { Result } from "../../../src/checks/run.ts";
import type { MailEnd } from "../../../src/checks/types.ts";

/** "anyone" is when SPF lets every sender in, so a fake passes whatever DMARC asks for. */
export type End = MailEnd | "anyone";
type Some = Pick<Result, "status" | "facts"> | undefined;

/**
 * Where a fake would end up. The server works out the DMARC part from the full record, so this only combines
 * two results. Used by both the scan and the explainer, so they can't disagree with each other.
 */
export function mailEnd(dmarc: Some, spf?: Some): End {
  const end = dmarc?.facts?.fakes ?? "unknown";
  return spf?.facts?.anyone && end !== "unknown" && end !== "inbox" ? "anyone" : end;
}

/** The policy in the owner's words, for the DMARC step. */
export function askedFor(dmarc: Some): string {
  const end = dmarc?.facts?.fakes;
  if (end === "refused") return "Refuse it";
  if (end === "junk") return "Treat it as junk";
  if (end === "partly") return "Stop some of it";
  if (end === "inbox") return dmarc?.facts?.watching ? "Do nothing, just watch" : "No instruction";
  return "We couldn't tell";
}
