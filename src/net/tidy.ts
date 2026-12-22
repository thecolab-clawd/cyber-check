/** Masks the name part, but leaves things like "bootstrap@4.6.2" alone. */
export const hideEmails = (text: string): string => text.includes("@") ? text.replace(/[^\s@:,;<>"'=/]{1,64}@(?=(?:[\p{L}\p{N}\p{M}-]{1,63}\.){1,8}[\p{L}\p{M}]{2,})/gu, "***@") : text;

/**
 * Everything quoted from someone else's records passes through here: hidden characters go, the name part
 * of an email address is masked, and very long pieces are cut.
 */
export function tidy(text: string, max: number): string {
  const visible = text.slice(0, max * 4)
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, "");
  // Hidden characters go first, or one in the middle of an address would stop it being masked.
  const clean = hideEmails(visible)
    .replace(/\S{161,}/g, (long) => `${long.slice(0, 160)}...`);
  return clean.length > max ? `${clean.slice(0, max)}...` : clean;
}
