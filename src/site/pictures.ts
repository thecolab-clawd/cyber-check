import type { ScanEvent } from "../checks/events.ts";
import type { Client } from "../net/client.ts";
import type { Identity } from "./identity.ts";
import { base64, type Picture } from "./image.ts";
import { allowedHosts, takeScreen, type ScreenBrowser } from "./screen.ts";

type Kind = Extract<ScanEvent, { t: "picture" }>["kind"];
export interface PictureJob { url: string; identity: Identity }

/**
 * Runs after every check has finished and uses only the requests they left over, so a picture can
 * never slow down or change a result. Each one is sent as soon as we have it.
 */
export async function sendPictures(c: Client, { url, identity }: PictureJob, opts: { browser?: ScreenBrowser; preview: boolean; emit: (e: ScanEvent) => void; since: number; gone?: AbortSignal }): Promise<void> {
  const send = (kind: Kind, p: Picture, sure?: boolean) => opts.emit({ t: "picture", kind, type: p.type, data: base64(p.bytes), ...(sure === undefined ? {} : { sure }), ms: Date.now() - opts.since });
  const host = new URL(url).hostname;

  const logo = async () => {
    for (const l of identity.logos) {
      const p = await c.picture(l.url);
      if (p) return send("logo", p, l.sure);
    }
  };
  const icon = async () => {
    // Browsers ask for /favicon.ico by themselves when a page doesn't name an icon.
    for (const u of identity.icons.length ? identity.icons : [`https://${host}/favicon.ico`]) {
      const p = await c.picture(u);
      if (p) return send("icon", p);
    }
  };
  await Promise.all([logo(), icon()]);
  if (opts.browser) {
    const p = await takeScreen(opts.browser, url, await allowedHosts(c, host, identity.hosts, opts.preview), opts.gone);
    if (p) return send("screen", p);
  }
  if (identity.cover && !opts.gone?.aborted) {
    c.extend(5000); // a slow screenshot may have used up the time
    const p = await c.picture(identity.cover);
    if (p) send("cover", p);
  }
}
