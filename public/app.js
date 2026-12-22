const $ = (id) => document.getElementById(id);

/** Builds elements with textContent only, so nothing from a checked site is ever treated as HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c !== null));
  return node;
}

const CHIP = { fix: "Fix", pass: "Pass", unconfirmed: "Couldn't confirm", not_available: "Not in preview" };
const PRIORITY = { high: "Fix first", medium: "Fix soon", low: "Nice to have" };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- The check ----------

const form = $("check-form");
const button = $("submit");
let lastReport = null;

fetch("/api/config").then((r) => r.json()).then((c) => {
  if (c.mode !== "preview") return;
  $("preview-bar").textContent = `This is a preview. Email and domain checks work for any address. Website checks only work for ${c.previewSites[0]}.`;
  $("preview-bar").hidden = false;
}).catch(() => {});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = $("form-error");
  error.textContent = "";
  $("address").removeAttribute("aria-invalid");
  if (!$("address").value.trim()) return fail("Enter your website address first.", $("address"));
  if (!$("permission").checked) return fail("Tick the box to confirm you have permission to check this address.", $("permission"));

  button.disabled = true;
  $("results").hidden = true;
  $("progress").textContent = "Checking. This can take up to half a minute.";
  try {
    const res = await fetch("/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address: $("address").value, permission: true }),
    });
    const data = await res.json();
    if (!res.ok) return fail(data.error, res.status === 400 ? $("address") : null);
    lastReport = data;
    showReport(data);
  } catch {
    fail("We couldn't reach the checker. Check your connection and try again.", null);
  } finally {
    button.disabled = false;
    $("progress").textContent = "";
  }

  function fail(message, field) {
    error.textContent = message;
    if (field === $("address")) field.setAttribute("aria-invalid", "true");
    field?.focus();
  }
});

function item(r) {
  const label = r.status === "fix" ? PRIORITY[r.priority] : CHIP[r.status];
  const hasMore = r.advice || r.evidence;
  const head = [
    el("span", { class: "name" }, r.title),
    el("span", { class: `chip ${r.status} ${r.priority ?? ""}` }, label),
    el("span", { class: "what" }, r.summary),
  ];
  if (!hasMore) {
    const box = el("div", { class: "item" });
    const row = el("div", { class: "summary" }, ...head);
    box.append(row);
    return box;
  }
  head.push(el("span", { class: "open-hint" }, r.advice ? "How to fix it" : "What we saw"));
  const more = el("div", { class: "more" });
  if (r.advice) {
    more.append(
      el("h4", {}, "Why it matters"), el("p", {}, r.advice.why),
      el("h4", {}, "What to do"), el("ol", {}, ...r.advice.steps.map((s) => el("li", {}, s))),
      el("h4", {}, "Who can do it"), el("p", {}, `${r.advice.who}.`),
      ...(r.advice.guide ? [el("h4", {}, "Read more"), el("p", {}, el("a", { href: r.advice.guide }, "Own Your Online, the government's guide for small businesses"))] : []),
    );
  }
  if (r.evidence) more.append(el("h4", {}, "What we saw"), el("pre", {}, r.evidence));
  return el("details", { class: "item" }, el("summary", {}, ...head), more);
}

function showReport(data) {
  const box = $("results");
  const by = (s) => data.results.filter((r) => r.status === s);
  const [fixes, unsure, passes, missing] = [by("fix"), by("unconfirmed"), by("pass"), by("not_available")];
  const when = new Date(data.checkedAt).toLocaleString("en-NZ", { dateStyle: "long", timeStyle: "short", timeZone: "Pacific/Auckland" });
  const title = el("h2", { id: "results-title", tabIndex: -1 }, `Results for ${data.host}`);

  const said = el("span", { class: "sr", role: "status" });
  const copy = el("button", { class: "plain", type: "button" }, "Copy for your web person");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(asText(data));
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Couldn't copy. Try printing.";
    }
    said.textContent = copy.textContent;
    setTimeout(() => (copy.textContent = "Copy for your web person"), 2500);
  });
  const print = el("button", { class: "plain", type: "button" }, "Print or save");
  print.addEventListener("click", () => {
    box.querySelectorAll("details").forEach((d) => (d.open = true));
    window.print();
  });

  const tally = (n, words) => el("li", {}, el("strong", {}, String(n)), words);
  box.replaceChildren(
    el("div", { class: "results-head" }, title, el("div", { class: "actions" }, copy, print, said)),
    el("p", { class: "small" }, `Checked ${when}, New Zealand time. Rules version ${data.rulesVersion}.${data.host === data.domain ? "" : ` Email and domain checks are for ${data.domain}.`}`),
    el("ul", { class: "tally" }, tally(fixes.length, "to fix"), tally(passes.length, "passed"), tally(unsure.length, "couldn't confirm")),
  );
  if (!data.adviceReviewed && fixes.length) {
    box.append(el("p", { class: "note" }, "This is an early version. A security specialist hasn't reviewed the fix advice yet, so talk to whoever runs your website or email before changing anything."));
  }
  if (missing.length) {
    box.append(el("p", { class: "note" }, `${plural(missing.length, "website check isn't", "website checks aren't")} available in this preview. They'll run once the site is properly live.`));
  }
  const group = (name, list) => list.length && box.append(el("h3", { class: "group" }, name), ...list.map(item));
  group("What to fix, in order", fixes);
  group("What we couldn't confirm", unsure);
  group("What looks right", passes);
  group("Not checked in this preview", missing);
  box.append(el("p", { class: "small" }, "These checks cover public settings only. They can't prove a website or organisation is secure. The ten questions below cover the rest."));
  box.hidden = false;
  title.focus({ preventScroll: true });
  box.scrollIntoView();
}

function asText(d) {
  const lines = [`Free cyber check for ${d.host}`, `Checked ${d.checkedAt}, rules version ${d.rulesVersion}`, ""];
  for (const r of d.results) {
    lines.push(`[${r.status === "fix" ? PRIORITY[r.priority] : CHIP[r.status]}] ${r.title}`, r.summary);
    if (r.evidence) lines.push(`What we saw: ${r.evidence.replaceAll("\n", " | ")}`);
    if (r.advice) r.advice.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
    if (r.advice?.guide) lines.push(`Guide: ${r.advice.guide}`);
    lines.push("");
  }
  if (!d.adviceReviewed) lines.push("A security specialist hasn't reviewed the fix advice yet.");
  lines.push("This covers public settings only. It doesn't prove the site is secure.");
  return lines.join("\n");
}

// ---------- Ten questions. Nothing here is sent anywhere. ----------

const QUESTIONS = [
  ["Do you use two-step login on email, banking and admin accounts?", "Turn on two-step login, starting with email. Whoever controls your email can reset most of your other passwords."],
  ["Are your important files backed up somewhere separate?", "Set up automatic backups, with at least one copy that isn't connected to your main system."],
  ["Have you tried restoring a backup in the last six months?", "Restore one file this week. A backup you've never tested might not work."],
  ["Do your computers, phones and website update automatically?", "Turn on automatic updates, and ask who looks after updates for your website and its plugins."],
  ["Do you close accounts when staff or volunteers leave?", "List who has access to what, then remove anyone who has left."],
  ["Do people use an everyday account, not an admin one, for daily work?", "Give people a normal account for daily work and keep admin accounts for changes only."],
  ["Does everyone use a password manager and a different password for each account?", "Choose one password manager for the whole team and move shared passwords into it first."],
  ["Do you phone a known number before paying a new or changed bank account?", "Make it a rule: never change bank details from an email alone. Call a number you already had."],
  ["Do all work devices lock themselves, and can you wipe a lost one?", "Turn on screen locks and the \"find my device\" feature on every phone and laptop used for work."],
  ["Do you know who to call, and what to do first, if you're hacked?", "Write one page: who decides, who to call, how to reach people if email is down. Print it."],
];

const qForm = $("question-form");
QUESTIONS.forEach(([question], i) => {
  const option = (value, label) => el("label", {}, el("input", { type: "radio", name: `q${i}`, value }), el("span", {}, label));
  qForm.append(el("fieldset", {}, el("legend", {}, `${i + 1}. ${question}`), el("div", { class: "options" }, option("yes", "Yes"), option("no", "No"), option("unsure", "Not sure"))));
});
qForm.append(el("button", { type: "submit" }, "Show my list"));
qForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const answers = new FormData(qForm);
  const todo = QUESTIONS.filter((_, i) => ["no", "unsure"].includes(answers.get(`q${i}`)));
  const blank = QUESTIONS.filter((_, i) => !answers.has(`q${i}`)).length;
  const out = $("question-results");
  out.replaceChildren();
  if (blank === QUESTIONS.length) return out.append(el("p", { class: "error" }, "Answer at least one question first."));
  if (todo.length) out.append(el("h3", {}, "Your list, most useful first"), el("ol", {}, ...todo.map(([, action]) => el("li", {}, action))));
  else out.append(el("h3", {}, "Nothing to add from the answers you gave"), el("p", {}, "Set a reminder to go through these again in six months."));
  if (blank) out.append(el("p", { class: "small" }, `You skipped ${plural(blank, "question", "questions")}.`));
});
