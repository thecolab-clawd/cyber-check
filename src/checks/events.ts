import type { SoftwareReport } from "../software/types.ts";
import type { News } from "../feeds/types.ts";
import type { Area, CheckId } from "./types.ts";
import type { Report, Result } from "./run.ts";

/** Sent one per line while a check runs, so the page only ever animates things that really happened. */
export type ScanEvent =
  | { t: "plan"; host: string; domain: string; checks: { id: CheckId; area: Area; title: string; runs: boolean; why?: "preview" | "shared" }[]; softwareRuns: boolean }
  /** One real outgoing request. `what` is for example "TXT _dmarc.example.nz" or "https://example.nz/". */
  | { t: "request"; n: number; kind: "dns" | "visit"; what: string; state: "start" | "done" | "failed"; ms: number }
  | { t: "result"; result: Result; ms: number }
  | { t: "software"; software: SoftwareReport; ms: number }
  | { t: "news"; news: News; ms: number }
  | { t: "done"; report: Report; ms: number }
  | { t: "error"; error: string };
