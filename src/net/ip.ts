// Decides whether an address is on the public internet. Unknown or unparseable means "no".

export function parseIPv4(text: string): number[] | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  const out: number[] = [];
  for (const p of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    out.push(n);
  }
  return out;
}

/** Returns eight 16-bit groups, or null. */
export function parseIPv6(input: string): number[] | null {
  let text = input.toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(text)) return null; // also refuses zone ids such as fe80::1%eth0
  const lastColon = text.lastIndexOf(":");
  if (lastColon < 0) return null;
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    text =
      text.slice(0, lastColon + 1) +
      ((v4[0]! << 8) | v4[1]!).toString(16) + ":" + ((v4[2]! << 8) | v4[3]!).toString(16);
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const groups = (s: string): number[] | null => {
    if (s === "") return [];
    const out: number[] = [];
    for (const g of s.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };
  const left = groups(halves[0]!);
  if (!left) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const right = groups(halves[1]!);
  if (!right || left.length + right.length > 7) return null;
  return [...left, ...new Array<number>(8 - left.length - right.length).fill(0), ...right];
}

// IANA special-purpose IPv4 ranges, plus multicast and reserved space.
const BLOCKED_V4: readonly [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.31.196.0", 24], ["192.52.193.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["192.175.48.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
];

const toInt = (o: number[]) => ((o[0]! << 24) | (o[1]! << 16) | (o[2]! << 8) | o[3]!) >>> 0;

export function isPublicAddress(address: string): boolean {
  const v4 = parseIPv4(address);
  if (v4) {
    const n = toInt(v4);
    return !BLOCKED_V4.some(([base, bits]) => {
      const mask = (0xffffffff << (32 - bits)) >>> 0;
      return ((n & mask) >>> 0) === toInt(parseIPv4(base)!);
    });
  }
  const g = parseIPv6(address);
  if (!g) return false;
  // Only 2000::/3 is global unicast. This drops loopback, link-local, unique-local, multicast,
  // IPv4-mapped (::ffff:0:0/96) and NAT64 (64:ff9b::/96) in one go.
  if ((g[0]! & 0xe000) !== 0x2000) return false;
  if (g[0] === 0x2001 && g[1]! < 0x0200) return false; // 2001::/23, includes Teredo
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2002) return false; // 6to4 can wrap a private IPv4 address
  if (g[0] === 0x3fff && g[1]! < 0x1000) return false; // documentation
  if (g[0] === 0x2620 && g[1] === 0x004f && g[2] === 0x8000) return false; // AS112
  return true;
}
