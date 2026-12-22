export type Status = "pass" | "fix" | "unconfirmed" | "not_available";
export type Priority = "high" | "medium" | "low";
export type Area = "email" | "website" | "domain";

/** What a domain asks other mail systems to do with an email that fakes its exact address. */
export type MailEnd = "inbox" | "partly" | "junk" | "refused" | "unknown";
/** Worked out from the full records, so the pictures never have to guess from shortened text. */
export interface Facts {
  /** DMARC. */ fakes?: MailEnd; /** DMARC is only watching. */ watching?: boolean;
  /** Which subdomains DMARC leaves open. */ gap?: "all" | "made-up"; /** SPF lets everyone, or millions of unrelated addresses, through. */ anyone?: boolean;
  /** MX. False when the domain says it takes no email. */ receives?: boolean;
}

/** What a rule found. The wording for fixing it lives in advice.ts. */
export interface Finding {
  id: CheckId;
  status: Status;
  summary: string;
  evidence?: string;
  priority?: Priority;
  facts?: Facts;
  /** Key in ADVICE. Required for "fix". */
  advice?: AdviceId;
}

export const CHECKS = {
  spf: { area: "email", title: "Who can send email as you (SPF)" },
  dmarc: { area: "email", title: "What happens to fake email (DMARC)" },
  dkim: { area: "email", title: "Email signatures (DKIM)" },
  mx: { area: "email", title: "Where your email arrives (MX)" },
  mtasts: { area: "email", title: "Private delivery of your email (MTA-STS record)" },
  tlsrpt: { area: "email", title: "Reports about failed private delivery (TLS-RPT)" },
  https: { area: "website", title: "Secure connection (HTTPS)" },
  redirect: { area: "website", title: "Visitors sent to the secure version" },
  hsts: { area: "website", title: "Browsers told to stay secure (HSTS)" },
  framing: { area: "website", title: "Protection from being hidden inside another site" },
  nosniff: { area: "website", title: "File type protection" },
  csp: { area: "website", title: "Limits on what the page can load (CSP)" },
  cookies: { area: "website", title: "Cookies kept to secure connections" },
  mixed: { area: "website", title: "Everything on the page loads securely" },
  software: { area: "website", title: "Software that looks out of date" },
  dnssec: { area: "domain", title: "Tamper protection for your domain (DNSSEC)" },
  caa: { area: "domain", title: "Who can issue certificates for you (CAA)" },
} as const satisfies Record<string, { area: Area; title: string }>;

export type CheckId = keyof typeof CHECKS;

export type AdviceId =
  | "spf-add" | "spf-merge" | "spf-ending" | "spf-lookups" | "spf-broken" | "spf-syntax" | "spf-after-all" | "spf-open" | "spf-redirect" | "spf-redirect-open"
  | "dmarc-add" | "dmarc-merge" | "dmarc-policy" | "dmarc-enforce" | "dmarc-partial" | "dmarc-subdomains"
  | "dkim-weak" | "mx-broken" | "https-downgrade" | "redirect-add" | "hsts-add" | "hsts-longer"
  | "framing-add" | "nosniff-add" | "csp-add"
  | "mtasts-add" | "mtasts-broken" | "tlsrpt-add" | "tlsrpt-broken" | "cookies-secure" | "cookies-httponly" | "mixed-active" | "mixed-passive" | "mixed-form"
  | "software-unsupported" | "software-update"
  | "dnssec-add" | "dnssec-broken" | "caa-add";
