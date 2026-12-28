import type { Client } from "../net/client.ts";
import type { Finding } from "./types.ts";

const LOOKUP_FAILED = "The lookup didn't work this time, so we can't say either way. Try again in a few minutes.";

export async function checkDnssec(c: Client, domain: string): Promise<Finding> {
  const [ds, soa] = await Promise.all([c.dns(domain, "DS"), c.dns(domain, "SOA")]);
  if (soa.kind === "error" && soa.badSignature && ds.kind === "ok") {
    // Broken signatures fail every time, but the same lookup works with validation switched off.
    // One failure isn't enough: the advice could lead someone to remove a working record.
    const [again, raw] = await Promise.all([c.dns(domain, "SOA", { again: true }), c.dns(domain, "SOA", { skipValidation: true })]);
    if (again.kind === "error" && again.badSignature && raw.kind === "ok") {
      return { id: "dnssec", status: "fix", priority: "high", advice: "dnssec-broken", summary: "Tamper protection is switched on but broken. Some people may not be able to reach you.", evidence: ds.records.join("\n") };
    }
  }
  if (ds.kind === "error" || soa.kind === "error") return { id: "dnssec", status: "unconfirmed", summary: LOOKUP_FAILED };
  if (ds.kind === "ok" && soa.validated) {
    return { id: "dnssec", status: "pass", summary: "Answers about your domain are signed, and the signature checks out.", evidence: ds.records.join("\n") };
  }
  if (ds.kind === "ok") return { id: "dnssec", status: "unconfirmed", summary: "Tamper protection looks switched on, but we couldn't confirm that it works.", evidence: ds.records.join("\n") };
  if (!ds.nameExists) return { id: "dnssec", status: "unconfirmed", summary: "We couldn't find this domain." };
  return { id: "dnssec", status: "fix", priority: "low", advice: "dnssec-add", summary: "Tamper protection isn't switched on for your domain." };
}

/** A CAA record on a parent name covers the names below it. */
export async function checkCaa(c: Client, host: string, domain: string): Promise<Finding> {
  let name = host;
  for (let i = 0; i < 4; i++) {
    const answer = await c.dns(name, "CAA");
    if (answer.kind === "error") return { id: "caa", status: "unconfirmed", summary: LOOKUP_FAILED };
    if (answer.kind === "ok" && !answer.records.some((r) => /^\d+\s+issue\s/i.test(r))) {
      const evidence = answer.records.join("\n");
      if (answer.records.some((r) => !/^\d+\s+[a-z0-9]+\s/i.test(r))) {
        return { id: "caa", status: "unconfirmed", summary: "There is a CAA record, but we couldn't read it.", evidence };
      }
      return { id: "caa", status: "fix", priority: "low", advice: "caa-add", summary: "You have a CAA record, but it doesn't say who can issue ordinary certificates for you.", evidence };
    }
    if (answer.kind === "ok" && answer.records.filter((r) => /^\d+\s+issue\s/i.test(r)).every((r) => /^\d+\s+issue\s+"?\s*(;|"?\s*$)/i.test(r))) {
      return { id: "caa", status: "pass", summary: "You've asked every certificate company not to issue ordinary certificates for you. If your website needs a new one, change this first.", evidence: answer.records.join("\n") };
    }
    if (answer.kind === "ok") {
      return { id: "caa", status: "pass", summary: "You've named who can issue security certificates for you.", evidence: answer.records.join("\n") };
    }
    if (name === domain) {
      return { id: "caa", status: "fix", priority: "low", advice: "caa-add", summary: "Any certificate company can issue a security certificate for you." };
    }
    name = name.slice(name.indexOf(".") + 1);
  }
  return { id: "caa", status: "unconfirmed", summary: "This address has too many parts for us to check." };
}
