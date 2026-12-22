export type Status = "pass" | "fix" | "unconfirmed" | "not_available";
export type Priority = "high" | "medium" | "low";
export type Area = "email" | "website" | "domain";

/** What a rule found. The wording for fixing it lives in advice.ts. */
export interface Finding {
  id: CheckId;
  status: Status;
  summary: string;
  evidence?: string;
  priority?: Priority;
  /** Key in ADVICE. Required for "fix". */
  advice?: AdviceId;
}

export const CHECKS = {
  spf: { area: "email", title: "Who can send email as you (SPF)" },
  dmarc: { area: "email", title: "What happens to fake email (DMARC)" },
  dkim: { area: "email", title: "Email signatures (DKIM)" },
  mx: { area: "email", title: "Where your email arrives (MX)" },
  https: { area: "website", title: "Secure connection (HTTPS)" },
  redirect: { area: "website", title: "Visitors sent to the secure version" },
  hsts: { area: "website", title: "Browsers told to stay secure (HSTS)" },
  framing: { area: "website", title: "Protection from being hidden inside another site" },
  nosniff: { area: "website", title: "File type protection" },
  csp: { area: "website", title: "Limits on what the page can load (CSP)" },
  software: { area: "website", title: "Software version on show" },
  dnssec: { area: "domain", title: "Tamper protection for your domain (DNSSEC)" },
  caa: { area: "domain", title: "Who can issue certificates for you (CAA)" },
} as const satisfies Record<string, { area: Area; title: string }>;

export type CheckId = keyof typeof CHECKS;

export type AdviceId =
  | "spf-add" | "spf-merge" | "spf-ending" | "spf-lookups" | "spf-broken" | "spf-syntax" | "spf-after-all" | "spf-redirect"
  | "dmarc-add" | "dmarc-merge" | "dmarc-policy" | "dmarc-enforce" | "dmarc-partial" | "dmarc-subdomains"
  | "dkim-weak" | "mx-broken" | "https-downgrade" | "redirect-add" | "hsts-add" | "hsts-longer"
  | "framing-add" | "nosniff-add" | "csp-add" | "php-old" | "php-hide"
  | "dnssec-add" | "dnssec-broken" | "caa-add";
