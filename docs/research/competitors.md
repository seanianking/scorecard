# Competitor research: Hello Tiara and Tally Genie

Research done on 2026-12-15 to decide what to build to compete with [Hello Tiara](https://www.hellotiara.com/home) and [Tally Genie](https://www.tallygenie.com/). The feature list that came out of it is [ROADMAP.md](../../ROADMAP.md).

> **How reliable this is.** Neither product's site could be read directly. Hello Tiara's pages are drawn entirely by JavaScript, so automated fetches come back empty. Tally Genie's site rejected the secure connection on every attempt. The findings below come from search snippets, Hello Tiara's app manifest, and third-party pages. Claims marked **(inference)** are interpretation, not confirmed facts. Prices and customer names should be confirmed before anything customer-facing relies on them.

## Tally Genie: the established judging specialist

**What's known**

- **Positioning:** "Judged event results instantly" and "judged event management for everyone." It covers contestant registration, fee payment, merchandise sales, electronic judging, instant results, and auditing ("all scores are valid and accounted for").
- **Company:** founded in 2015, based in Mount Pleasant, SC, and listed as unfunded (Tracxn).
- **Notable customers:** Miss USA's new president brought it in to modernize judging, and Miss World Guyana uses it for its national competition.
- **Pricing (from snippets, partly garbled):** a $199 one-time setup fee for new clients, plus $5 and $7 per-contestant figures near the Judge Portal section. Which fee covers what is unclear.
- **Platforms:** judges use a web-based Judge Portal. There's also a free, **Android-only** offline judging app on the Amazon Appstore.
- **Marketing claims:** a "patent-pending" results engine that uses "Artificial Intelligence." This is the vendor's claim only; no independent review was found.

**Weaknesses to exploit (inference)**

- **Old technology.** The Android app's package name (`com.embarcadero.TallyGenieOJ`) shows it was built with Embarcadero/Delphi, and its listing suggests it dates from about 2015. The marketing site runs on a generic site builder.
- **No iPad offline judging found,** and judges at live events mostly use iPads.
- **Its website was failing secure connections** on the day of the research. That's a bad look for a product whose pitch is integrity.
- **Pricing is hard to read,** and setup is document-driven (a Quick Start Guide PDF walks directors through paying fees from a card in a "Not started" column).

## Hello Tiara: the early-stage all-in-one platform

**What's known**

- **Positioning:** its app manifest names it "HelloTiara Pageant Network" and calls it "the all-in-one, ultimate pageant management software for the glitz, natural, and scholarship industries," built for all roles in pageantry.
- **Platform:** a web app that installs to the phone home screen (a PWA), with an OS share target so people can share content into it. No native iOS or Android store apps were found.
- **Traction:** its Facebook page had 313 likes, which suggests a very early stage.

**Weaknesses (inference)**

- **Invisible to search engines and AI crawlers.** Its /pricing and /features pages return only the word "HelloTiara" without JavaScript, and it has no sitemap.
- **"All-in-one for all roles" with a small team** usually means many features, none of them deep. Judging and tabulation are probably not its strength.
- **No published pricing** could be found.

## What customers praise

There's very little review data:

- **Hello Tiara has no public reviews anywhere:** none on G2, Capterra, SoftwareWorld or the app stores.
- **Tally Genie's only reviews are testimonials it chose for its own site.** They show what customers praise, but not what they complain about.

What Tally Genie's testimonials praise, most often first:

1. **Fast results.** One fashion-show co-director says it cut about 30 minutes of waiting before the results announcement. "Instant results" is its headline.
2. **Accuracy.** Customers call the results "perfectly accurate" and "flawless," with no human error.
3. **Auditing that guides judges.** Miss Earth USA uses it as its "official auditing program to guide judges through the scoring process."
4. **People's Choice voting as a fundraiser.** Tally Genie sets it up and runs a live leaderboard around the clock. One director uses it to raise money for a scholarship program.
5. **Price.** Customers call it "cost-effective": $5 or $7 per contestant, a $199 setup fee, and 10% of People's Choice donations. One director says that 10% is less than other providers take.
6. **Works across a whole pageant system.** USA National Miss runs it at every state pageant and at national finals.
7. **No upkeep.** Updates are automatic.

**Takeaway:** buyers pay for trust and speed on crowning night. Most features matter because they prove one of those two things.

## Where to position this app

Both competitors leave the same gap: **a modern, mobile-first platform where judging is as strong as registration.**

1. **Make score integrity the headline.** Miss USA's switch shows that trust in results is what buyers care about. Offer immutable audit logs, a sign-off step for the auditor or accountant, a published tie-break method, and judge conflict-of-interest declarations.
2. **Offline judging on iPad and Android,** with sync and conflict handling. This directly beats Tally Genie's Android-only app.
3. **Publish simple pricing,** for example a flat per-event or per-contestant rate with no setup fee. That undercuts the $199 fee and Hello Tiara's unpublished pricing.
4. **Contestant experience:** registration, compulsory and optional events, profiles and payments. This is Hello Tiara's territory.
5. **A marketing site search engines can read.** Keep marketing pages static or server-rendered so they rank where Hello Tiara doesn't.
6. **Live results features** such as audience voting, results reveal screens, and per-contestant score sheets after the event. These are things directors can show off.

## Open questions

- **See the real products.** Open both sites in a real browser (which renders the JavaScript), or get screenshots of their pricing and feature pages. A free trial or demo account with each would be the best source.
- **Confirm Tally Genie's pricing** before basing this app's pricing on the $5 and $7 figures.

## Sources

- [Tally Genie homepage](https://www.tallygenie.com/) (search snippets)
- [Tally Genie services](https://www.tallygenie.com/services)
- [Tally Genie testimonials](https://www.tallygenie.com/testimonials)
- [Tally Genie on Tracxn](https://tracxn.com/d/companies/tallygenie/__zFyybJC1aimckFeHr6cHVtk-bBnd7mMXRAp1DbdU6qY)
- [Tally Genie on Alignable](https://www.alignable.com/mount-pleasant-nc/tally-genie)
- [Tally Genie Offline Judging, Amazon Appstore](https://www.amazon.com/Pageant-Tally-LLC-Offline-Judging/dp/B018J27N50)
- [Tally Genie Offline Judging, APKCombo](https://apkcombo.com/tally-genie-offline-judging/com.embarcadero.TallyGenieOJ/)
- [Miss World Guyana: electronic judging by Tally Genie](https://missworldguyana.gy/electronic-judging-by-tally-genie-for-guyanas-national-competition/)
- [Miss USA's new president (Yahoo)](https://www.yahoo.com/news/miss-usa-president-full-controversy-194326369.html)
- [Hello Tiara](https://www.hellotiara.com/) and [Hello Tiara on Facebook](https://www.facebook.com/hellotiaraco/)
- [SoftwareWorld pageant software listings](https://www.softwareworld.co/software/pageant-management-software-reviews/)
- [Pageant Planet on G2](https://www.g2.com/sellers/pageant-planet)
- Other competitors: [Gitnux, best pageant scoring software](https://gitnux.org/best/pageant-scoring-software/) (commissioned research), [PageantSystem](https://www.pageantsystem.com/), [Tallymaster.top pricing](https://imsbb2018.substack.com/p/tallymastertop-the-tally-is-done)
