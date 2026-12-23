const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const randomToken = (): string => b64u(crypto.getRandomValues(new Uint8Array(32)));
/** For long random tokens only, which can't be guessed from their hash. */
export const hashToken = async (t: string): Promise<string> => b64u(await crypto.subtle.digest("SHA-256", enc.encode(t)));

export type LinkKind = "manage" | "renew" | "stop" | "block";
/** Everything made from the one secret. Each use has its own key, so one can't stand in for another. */
export interface Vault {
  fingerprint(kind: "who" | "mailbox" | "maildomain" | "caller" | "dns", text: string): Promise<string>;
  seal(id: string, data: unknown): Promise<string>;
  open<T>(id: string, sealed: string): Promise<T>;
  /** A link that proves itself, so nothing about it needs saving. */
  link(kind: LinkKind, id: string): Promise<string>;
  /** The id, or null if we didn't make this link. */
  read(kind: LinkKind, token: unknown): Promise<string | null>;
}

export async function openVault(secret: string): Promise<Vault> {
  const root = await crypto.subtle.importKey("raw", enc.encode(secret), "HKDF", false, ["deriveKey"]);
  const from = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("cyber-check alerts v1"), info: enc.encode(info) });
  const [mac, aes] = await Promise.all([
    crypto.subtle.deriveKey(from("mac"), root, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]),
    crypto.subtle.deriveKey(from("seal"), root, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
  ]);
  const sign = async (text: string) => b64u(await crypto.subtle.sign("HMAC", mac, enc.encode(text)));
  return {
    fingerprint: (kind, text) => sign(`fingerprint|${kind}|${text}`),
    async seal(id, data) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(id) }, aes, enc.encode(JSON.stringify(data)));
      return `${b64u(iv)}.${btoa(new Uint8Array(body).reduce((s, b) => s + String.fromCharCode(b), ""))}`;
    },
    async open(id, sealed) {
      const [iv = "", body = ""] = sealed.split(".");
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(iv), additionalData: enc.encode(id) }, aes, unb64u(body));
      return JSON.parse(dec.decode(plain));
    },
    link: async (kind, id) => `${id}.${await sign(`link|${kind}|${id}`)}`,
    async read(kind, token) {
      const m = typeof token === "string" ? /^([\w-]{20,64})\.([\w-]{43})$/.exec(token) : null;
      if (!m) return null;
      return (await crypto.subtle.verify("HMAC", mac, unb64u(m[2]!), enc.encode(`link|${kind}|${m[1]}`))) ? m[1]! : null;
    },
  };
}
