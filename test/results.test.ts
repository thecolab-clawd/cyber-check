import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import example from "../web/public/example.json" with { type: "json" };
import type { ScanEvent } from "../src/checks/events.ts";
import type { Report, Result } from "../src/checks/run.ts";
import { PrintReport } from "../web/src/components/PrintReport.tsx";
import { Results } from "../web/src/components/Results.tsx";
import { asText, count, onlySmall, topFixes, verdict } from "../web/src/lib/copy.ts";

const report = ((example as unknown as ScanEvent[]).find((e) => e.t === "done") as { report: Report }).report;
type Kind = "high" | "medium" | "low" | "pass" | "unconfirmed" | "not_available";
const FIX = ["high", "medium", "low"];
/** Gives every check a result, repeating the list as needed. */
const mix = (...kinds: Kind[]): Report => ({
  ...report, results: report.results.map((r, i) => {
    const k = kinds[i % kinds.length]!;
    return { ...r, status: (FIX.includes(k) ? "fix" : k) as Result["status"], priority: FIX.includes(k) ? k as Result["priority"] : null };
  }),
});
const some = (ids: Partial<Record<string, Kind>>): Report => {
  const r = mix("pass");
  return { ...r, results: r.results.map((x) => { const k = ids[x.id]; return k ? { ...x, status: (FIX.includes(k) ? "fix" : k) as Result["status"], priority: FIX.includes(k) ? k as Result["priority"] : null } : x; }) };
};
const page = (r: Report) => renderToStaticMarkup(createElement(Results, { report: r, example: false, took: 300, site: null, shots: {}, alerts: null, reduced: false, scene: { current: null }, preview: null, onAgain() {}, onHeroSeen() {} }));
const print = (r: Report) => renderToStaticMarkup(createElement(PrintReport, { report: r, example: false }));
const words = (html: string) => html.replace(/<[^>]+>/g, "\n");
const items = (html: string) => (html.match(/<li[ >]/g) ?? []).length;

const MIXES: [string, Report][] = [
  ["nothing to do", mix("pass")],
  ["only DNSSEC", some({ dnssec: "low" })],
  ["the three from thecolab.ai", some({ mtasts: "low", tlsrpt: "low", dnssec: "low", software: "unconfirmed" })],
  ["many nice-to-haves", mix("low")],
  ["one fix", some({ dmarc: "medium" })],
  ["only fixes", mix("high", "medium")],
  ["broken DNSSEC", some({ dnssec: "high", caa: "low" })],
  ["many of both", mix("low", "high", "medium", "low", "pass", "unconfirmed")],
  ["nothing confirmed", mix("unconfirmed")],
  ["a preview", mix("low", "medium", "not_available", "unconfirmed")],
  ["the example", report],
];

describe.each(MIXES)("numbers and lists agree: %s", (_, r) => {
  const { fixes, nice, todo } = count(r), all = r.results.filter((x) => x.status === "fix");
  it("puts every fix and nice-to-have on the list once, fixes first", () => {
    expect(todo.map((x) => x.id).sort()).toEqual(all.map((x) => x.id).sort());
    expect(todo).toHaveLength(fixes.length + nice.length);
    expect(nice.every((x) => x.priority === "low") && fixes.every((x) => x.priority !== "low")).toBe(true);
    expect(topFixes(r)).toEqual(todo.slice(0, 3));
    expect(onlySmall(r)).toBe(fixes.length === 0);
  });
  it("shows the same numbers on the page", () => {
    const html = page(r), tally = Object.fromEntries([...html.matchAll(/<dt[^>]*>([^<]+)<\/dt><dd[^>]*>(\d+)<\/dd>/g)].map((x) => [x[1], Number(x[2])]));
    expect(tally).toMatchObject({ "to fix": fixes.length, "nice to have": nice.length });
    const list = html.match(/<section id="fix-first".*?<\/section>/s)?.[0] ?? "";
    expect(items(list)).toBe(todo.length);
    for (const x of todo.slice(3)) expect(words(list)).toContain(x.title.replaceAll("'", "&#x27;"));
    expect(list.includes("more</h3>")).toBe(todo.length > 3);
    expect(list.includes("https://thecolab.ai/contact")).toBe(todo.length > 0);
    // Each place's label, added up, comes to the same thing. Software has words instead of a number.
    const places = html.match(/aria-label="Places in the picture".*?<\/ul>/s)![0], sum = (re: RegExp) => [...places.matchAll(re)].reduce((n, x) => n + Number(x[1]), 0);
    expect(sum(/(\d+) to fix/g)).toBe(fixes.filter((x) => x.id !== "software").length);
    expect(sum(/(\d+) nice to have/g)).toBe(nice.filter((x) => x.id !== "software").length);
  });
  it("copies and prints the whole list", () => {
    const text = asText(r, false).split("\n"), paper = print(r).split("<h2 class=\"border-b")[0]!;
    todo.forEach((x, i) => expect(text).toContain(`${i + 1}. ${x.title}`));
    expect(text.includes("TO FIX, IN THIS ORDER")).toBe(fixes.length > 0);
    expect(text.includes("NICE TO HAVE, IF YOU HAVE TIME")).toBe(nice.length > 0);
    expect(items(paper)).toBe(todo.length);
    expect(paper.includes("Stuck? Ask the Colab: https://thecolab.ai/contact")).toBe(todo.length > 0);
  });
  it("has the same numbers in the headline", () => {
    const { title, line } = verdict(r), of = (s: string) => Number(s.replace(/^One/, "1").match(/^\d+/)?.[0] ?? 0);
    const said = of(title) + Number(line.match(/(\d+) to fix soon/)?.[1] ?? 0);
    const extra = Number(line.match(/(\d+) (?:more that would be )?nice to have/)?.[1] ?? line.match(/(\d+) small improvement/)?.[1] ?? 0);
    expect([said, extra]).toEqual([fixes.length, nice.length]);
  });
});

it("keeps other fixes ahead of DNSSEC only when DNSSEC can wait", () => {
  expect(topFixes(some({ dnssec: "low", caa: "low", csp: "low", nosniff: "low" })).map((r) => r.id)).not.toContain("dnssec");
  expect(topFixes(some({ dnssec: "high", dmarc: "medium" }))[0]!.id).toBe("dnssec");
});

it("never puts the checked address in the link to the Colab", () => {
  const links = [...page(report).matchAll(/href="(https:\/\/thecolab\.ai[^"]*)"/g)].map((x) => x[1]);
  expect(new Set(links)).toEqual(new Set(["https://thecolab.ai/contact"]));
});
