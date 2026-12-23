import type { Shots } from "../lib/pictures.ts";
import { cn } from "./ui.tsx";

export interface SiteInfo { name: string | null; title: string | null }

/** The checked site's logo, else its icon, else its first letter. The name is always beside it, so it has no words of its own. */
export function SiteMark({ shots, host, small }: { shots: Shots; host: string; small?: boolean }) {
  const pic = shots.logo ?? shots.icon;
  const box = small ? "h-11 min-w-11" : "h-12 min-w-12 sm:h-16 sm:min-w-16";
  if (!pic) return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-xl bg-white font-serif text-2xl uppercase text-blue shadow-card", box)}>{host.replace(/^www\./, "")[0]}</span>;
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-xl p-1.5 shadow-card sm:p-2", box, { white: "bg-white", ink: "bg-ink", mid: "bg-[#7F93A5]" }[pic.back])}>
      <img key={pic.url} src={pic.url} alt="" className={cn("rise h-auto w-auto object-contain", small ? "max-h-8 max-w-[6.5rem]" : "max-h-9 max-w-[5.75rem] sm:max-h-12 sm:max-w-[11rem]")} />
    </span>
  );
}

/** What it says it's called, if that adds anything to the address. */
export const siteName = (site: SiteInfo | null): string | null => site?.name ?? site?.title ?? null;

/** The page inside a small browser window. */
export function PageShot({ shots, host, className }: { shots: Shots; host: string; className?: string }) {
  const pic = shots.screen ?? shots.cover;
  if (!pic) return null;
  return (
    <div className={cn("rise overflow-hidden rounded-xl bg-white ring-1 ring-line", className)}>
      <div aria-hidden className="flex h-6 items-center gap-1 bg-line px-2.5">{[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full bg-[#7F93A5]" />)}</div>
      <img src={pic.url} width={pic.w} height={pic.h} alt={pic.kind === "screen" ? `The top of the homepage at ${host}` : `The picture ${host} asks others to share`} className={cn("block w-full object-cover object-top", pic.kind === "screen" && "aspect-[16/10]")} />
    </div>
  );
}

/** On the results, so people can tell whether we saw their real page or something like a "checking your browser" screen. */
export function PageSeen({ shots, host, site }: { shots: Shots; host: string; site: SiteInfo | null }) {
  const pic = shots.screen ?? shots.cover;
  if (!pic && !site?.title) return null;
  return (
    <figure className="mb-4 grid gap-5 rounded-card bg-white p-5 shadow-card sm:grid-cols-[minmax(0,1.1fr)_1fr] sm:items-center sm:gap-8 sm:p-7">
      {pic && <PageShot shots={shots} host={host} />}
      <figcaption className={pic ? "" : "sm:col-span-2"}>
        <h3 className="text-2xl">{shots.screen ? "Is this your homepage?" : "The page we read"}</h3>
        {site?.title && <p className="mt-2 text-ink">Its title is "{site.title}"</p>}
        <p className="mt-2 text-[.98rem]">{shots.screen
          ? "This is what our browser saw. If it isn't your page, the site may have shown us a security screen instead, so treat the website results with care."
          : shots.cover ? "This is the picture your page asks others to show when it's shared. We didn't take one ourselves."
          : "If that isn't your homepage, treat the website results with care."}</p>
        {(shots.screen || shots.logo) && <p className="mt-2 text-[.875rem] text-muted">{shots.logo && !shots.logo.sure ? "The logo is our best guess. " : ""}Pictures belong to the site's owner. We don't keep them.</p>}
      </figcaption>
    </figure>
  );
}
