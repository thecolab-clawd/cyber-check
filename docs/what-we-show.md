# What we show, and what we don't

Decided 22 December 2026. **Not legal advice, and no lawyer has reviewed it.** The reasons and sources are in [legal.md](legal.md).

**The test for every line on a result:** can we point to what we saw, does it help the owner fix something, and would we be happy for the owner to read it?

## The limits

| Rule | Why |
|---|---|
| **Only the person who asked sees the result.** They must tick the permission box first | A result shown to the public has less legal protection and could shame a small charity |
| **Nothing is published, and an ordinary check stores nothing.** Alerts store the last pass or fix for each check, encrypted, for people who signed up and proved the domain is theirs. No share links, league tables, search or totals by site. People can print or save their own copy | A list of sites with old software is a shopping list for attackers |
| **One address at a time.** No bulk checks | Keeps it useful to owners and slow for anyone hunting for targets |
| **Every software finding shows its evidence**, 120 characters at most. Never page text, email addresses or cookie values | People can check us, and private details stay out |
| **No CVE numbers beside a site.** (A CVE is the public ID for a known weakness.) If a notice's title has one, show "Security notice for WordPress" and the date instead | A CVE beside a site reads as "this site has this hole". We haven't tested that |
| **No severity scores, exploit links or attack steps** | They scare owners and mostly help attackers |
| **Link to the maker's own release or fix notes first.** Use a GitHub advisory only if the maker has no page | Owners need the fix. Advisory pages can carry scores and CVE numbers |
| **Security news is about the product, not the site** | It's true for everyone who uses the product, whoever they are |
| **Known-attack lists such as CISA's appear only as general news**, never as a finding | Being on the list says nothing about this site |
| **Unknown is never a pass or a fault** | A false "all fine" can do as much harm as a false alarm |

## Words to use

| What we know | Say | Don't say |
|---|---|---|
| Newer release exists | "A newer version is available. Your homepage shows 1.2 and the newest we know of is 1.4." | vulnerable, at risk, insecure, hackable |
| Maker has ended support | "The maker's support for version 1.2 ended on 1 May 2026, according to [source]. Your web host may still be adding fixes, so ask them." | abandoned, dangerous, "gets no security fixes" |
| Version is the newest we know of | "This matches the newest version we know of." | secure, safe, fully patched |
| Version hidden | "Your site doesn't show the version. That's normal. Check it when you log in." | "up to date", or any fault |
| Provider does the updates | "Your provider normally looks after updates." | "nothing to worry about" |
| Nothing to compare with | "We can see a version but have nothing reliable to compare it with." | any guess |
| Only a hint of a product | "This might be..." and never a fix rating | "You use..." |
| A notice names a fixed version newer than the one shown | "Fixed in 1.3. Your homepage shows 1.2, so ask whether this has been done." | "This affects you" |

- **Only give a fix rating when the site states the version itself.** Rate a newer release "fix soon" at most. Never use a more urgent rating from a version number alone.
- **Don't trust a version in a file address by itself.** The `?ver=` number on a script may belong to something else. Without a second sign, show it as unknown.
- **Say when release data was last updated.** If it's more than 14 days old, don't call anything current. Say we can't tell.
- **Put this beside the software list:** "We only looked at your homepage. We didn't test for weaknesses, and there may be software we can't see. Back up and talk to whoever looks after your site before you change anything."
- **Put "Something wrong? Tell us" on every result**, with a contact link.

## Pictures of the site

- **Title, logo and icon** come from the homepage. If the page doesn't clearly name its logo, say "The logo is our best guess". With no picture at all, show the first letter of the name.
- **A screenshot** appears only if that extra is on. Otherwise use the picture the site offers for sharing, labelled as that.
- Ask "Is this your homepage?" It helps people spot a mistyped address or a site that sends them elsewhere.
- Always show the address beside the picture, and say it belongs to the site's owner.

## Alert emails

- Say which area changed, such as "Email: 1 setting needs a look". Never the finding, evidence or product name.
- Say it may be a change they made on purpose, and link to a fresh check.
- Never say that no email means everything is fine.

## The example report

It's a made-up organisation at `example.org`, built from a fixed file. No real site is checked when it opens. "Example, not a real organisation" stays on screen and on any printed copy. It uses the same wording rules as a real result and shows a mix of passes, fixes and "couldn't confirm". The logo and homepage picture are made up too. Never base it on a real charity, even with the name removed.

## Left out on purpose

- **security.txt and any other page.** We open the homepage, the pictures it points to and, if it names no icon, `/favicon.ico`.
- **"Your site is secure"**, overall grades and scores. We see too little to support them.
- **Telling an owner that someone checked their site.** We only email people who signed up for alerts themselves.

## Before launch

**The Colab must do:** update the privacy page to say we briefly read the homepage's HTML, add the contact link, and have a person read every sentence a result can show.

**A lawyer must check:** the wording table above, the tick box, the terms and any disclaimer, and the six questions at the end of [legal.md](legal.md#what-a-lawyer-needs-to-check). Until then, treat these limits as our best judgement, not as clearance.
