# Roadmap

This is the working feature list for the app. Items are numbered so we can refer to them as "item 4" and so on. Keep these numbers stable: if something new comes up, add it at the end instead of renumbering.

**Status:** `[ ]` not started · `[~]` in progress · `[x]` done

The list and the research behind it ([docs/research/competitors.md](docs/research/competitors.md)) were written on 2026-12-15 in a separate prototype, a local-only Vite app. They moved here with that day's work. The numbers are unchanged. The statuses and the "Built here" notes describe this app.

## Must-haves (decided)

These apply to every item below.

- **Mobile first, built mainly for tablets.** Judges score on tablets. Use large touch targets (at least 44px), layouts that work in landscape, and labels you can tap.
- **Offline first.** Judging must survive the venue's internet dropping out. The prototype stored everything in IndexedDB (through [Dexie](https://dexie.org)) and planned to sync later. This app keeps the server's database as the source of truth instead, and the judge's score sheet works without a connection: every change is saved on the tablet first and syncs automatically when the connection comes back. Setup, registration and results still need a connection. See [Offline and tablet pitfalls](#offline-and-tablet-pitfalls).

## Tier 1: needed to compete with Tally Genie at all

- [x] **1. Pageant setup for directors.** Directors set up divisions, categories, optional events, canned comments, score ranges and weights for each event, instead of these being hardcoded. Templates for glitz, natural and scholarship pageants.
  - Built here: Natural, Glitz, Scholarship and Blank templates on the New pageant page. Divisions with optional ages. Categories with a weight (their share of the total), a score range, the divisions they apply to, a required checklist and their own canned comments. Optional events. A default score range with "Apply to all categories". Setup warnings (weights that don't add up to 100%, a category no division gets, and so on). Each form saves when you press Save, rather than automatically like the prototype.
  - Judge PINs: done in item 6.
- [x] **2. Number scoring.** Each judge scores each category, with weights. Comments stay next to the scores.
  - Built here: judges tap a whole number then a decimal, or type a score. Each judge has their own sheet, saved as they go, on the tablet first and then to the server. Each sheet shows a weighted total: a category's score ÷ its max × its weight. A category can have several sub-scores (for example Poise and Modeling) with their own weights.
- [x] **3. Instant tabulation.** Rankings by division, overall and supreme titles, and winners for high-point and optional events. Configurable, for example dropping each contestant's highest and lowest score, and tie-break rules.
  - Built here: live rankings within each division (judges' scores averaged, then weighted), and a separate ranking for each optional event in each division.
  - Built here: on the **Awards** tab the director sets up awards in announcement order. An overall award (for example High Point or Grand Supreme) ranks contestants across the chosen divisions by their share of the possible total. A category award (for example Best Talent) ranks one category or optional event. Each award has a number of places, and can skip anyone who already placed in an award above it.
  - Built here: an option to drop each score's highest and lowest judge (when 3 or more judges scored it), and an ordered list of tie-break categories. Anyone still level after every tie-break shares the place and is flagged for the director to decide.
  - Results update as scores sync. Contestants see the awards they placed in once results are published.
- [x] **4. Auditing and checks.** This is what Tally Genie customers praise most.
  - A judge can't submit until every contestant has every score.
  - Out-of-range scores are flagged.
  - The tabulator sees a live grid of which judges have scored which contestants.
  - Results end with a final lock and sign-off.
  - Every change records who made it, when, and why.
  - Built here: a score range can't be changed in a way that would invalidate scores already given, and any score outside its range is flagged on the judge's sheet and in results. Judges press "Submit my scores", which is only allowed once every score they're assigned is in (and this tablet has sent everything); their sheet is then locked until the director reopens it with a reason. The director's Scoring tab is a live grid of judges × contestants that refreshes every 10 seconds. Marking the pageant complete needs every judge to have submitted, or a reason to close anyway. Results must be signed off (name and a confirmation tick) before they can be published, and reopening judging clears the sign-off. The Change log tab records every score, comment and checklist change, submission, reopening, assignment change, status change, sign-off and publish, with who, when and why.
  - The tabulator role came with item 6.
- [x] **5. A guided judge screen.** Each judge sees only their assigned division and categories, in stage order, with each contestant's number and photo. A clear "next contestant" button moves them along.
  - Built here: contestants in stage order (division, then number) with their number, photo and bio. Judges can focus on one category and step through contestants with large Previous and Next buttons, or see a contestant's whole sheet. The director assigns each judge to all or some divisions and all or some categories (Contestants & judges tab); a judge's home, sheet, progress and submission cover only their assignment, and the director is warned about any contestant and category that no judge is assigned to.
- [x] **6. Roles and sign-in.** Roles for director, tabulator, judge, and parent or contestant. Judges join with an event code and a PIN, with no email needed.
  - Built here: director, judge and contestant accounts, joined through invite links.
  - Built here: judges can join with the pageant's event code and a 6-digit PIN at `/join`, with no email. The director adds PIN judges by name, sees each PIN once, can reset PINs (signing that tablet out), change the event code and lift lockouts. Wrong PINs lock a judge (5 in 15 minutes) or the whole pageant (30). A tabulator role, invited by link, sees Scoring, Results, Print & export and the Change log but can't change anything (item 10 later let them import a judge's signed offline transfer).
  - Later: parent accounts (with item 12).
- [x] **7. Results output.** Emcee cards in announcement order, a printable master tally sheet, PDF score sheets per judge and per contestant, and CSV export.
  - Built here: a **Print & export** tab. Emcee cards (each division's places read from lowest to winner, then its optional events, then the awards), a landscape master tally sheet with every judge's scores, score sheets per judge and per contestant (contestant sheets show judges as Judge 1, 2, 3, with comments optional), and CSV downloads of the results and of every individual score. Printouts are ordinary pages: Print, then Save as PDF. Every printout says whether the results are final (signed off) or provisional, and every CSV download goes in the change log.

## Tier 2: where we can beat them

- [~] **8. Comment sheets sent to contestants.** After the event, parents get the judges' feedback through a portal or email, with judges shown as Judge A, B, C.
  - Built here: once the director publishes results, each contestant sees their scores and the judges' comments in the app, with judges shown as Judge 1, 2, 3.
  - Built here too: parents and guardians are the account holders and can hold several contestants in one pageant; each contestant's page shows only that contestant's results.
  - Not yet: email.
- [x] **9. Judge lock mode.** Keeps the tablet on the judging screen until a PIN is entered, alongside iPad Guided Access, so a stray swipe can't lose work.
  - Built here: a judge can lock their tablet with a PIN they choose (only a salted hash is kept on the tablet). While locked, links and back-swipes that would leave judging are blocked, the app header is hidden, and closing or reloading asks first; scoring and syncing carry on. The director's tablet unlock code (Contestants & judges tab) unlocks any judge tablet, even offline. For a true lock, use iPad Guided Access as well.
- [x] **10. Score transfer with no internet at all.** The judge tablet shows its scores as QR codes for the tabulator to scan, or exports a file to send by AirDrop. Tally Genie's offline app only runs on Android.
  - Built here: the **No internet?** section on the judge's home page (and on the score sheet once changes are stuck) packs the changes the tablet hasn't been able to send into a signed transfer, shown as a series of QR codes (with auto-play) or saved as a file to AirDrop or share. The director or tabulator imports it on the Scoring tab by choosing the file or scanning the codes with a camera. The server applies it exactly like a sync (same checks, newest change wins), so importing twice, or the tablet syncing later, changes nothing. Each transfer is signed with a key only that judge's tablet has, so it can't be forged or edited.
- [ ] **11. People's Choice voting.** Paid votes with a live leaderboard, as a fundraiser. Tally Genie takes 10% of donations.
- [~] **12. Online registration with payments.** Entry fees, optional events and merchandise. Also:
  - the parent or guardian as the account holder
  - date of birth, with automatic division placement
  - photo upload
  - waivers and photo consent
  - Built here: contestants register through an invite link with their date of birth (only divisions they're old enough for are offered), a photo, bio answers and optional events. Directors can also register walk-in contestants.
  - Built here too: the parent or guardian as the account holder (an adult contestant may hold their own entry), automatic division placement from the date of birth, and a director-set waiver plus photo consent (for judging, and separately for public sharing), recorded as append-only consent records with the exact wording, online or on paper for walk-ins, and a director-only consent printout.
  - Not yet: payments and merchandise.
- [ ] **13. Results screen for a projector.** Shows winners to the audience as they're announced.
- [ ] **14. Demo event.** Anyone can try the app without signing up, like Tally Genie's "DEMO" event ID. (`npm run db:seed` creates a demo pageant for local development from the Natural template, with walk-ins, optional event entries and judging under way, but there's no public demo.)

## Tier 3: Hello Tiara's territory, for later

- [ ] **15. Several events and levels.** State to national, reusable templates, and contestant history across pageants.
- [ ] **16. Event-day tools for parents.** Schedules, text or push alerts ("Tiny Miss on stage in 15 minutes") and QR check-in.
- [ ] **17. A pageant directory.** Contestant profiles with past titles, and result cards to share on social media.
- [ ] **18. Ticket sales and sponsor pages.**

## Suggested build order

1, 2, 5, 4, 3, 7, then 9 and 10. After that: 8, 12, 11 and the rest. In short: get a complete judging night working offline first, then add registration and payments.

## Offline and tablet pitfalls

- **iPad Safari doesn't support the Background Sync API** (check current support before relying on this). Sync has to run while the app is open. The score sheet syncs after each change, when the connection comes back, when the page becomes visible again, and on a retry timer.
- **Safari can delete a site's stored data**, including the score sheet's unsynced changes, if the site hasn't been used in 7 days, unless it's installed to the Home Screen. Install the app on judge tablets (a web app manifest isn't built yet), call `navigator.storage.persist()`, and keep the "unsynced changes" badge visible. The sheet only keeps changes on the tablet until the server has them.
- **A judge can't reload or open the sheet with no connection.** The page itself still comes from the server, so once it's open the judge can keep scoring every contestant offline, but reloading needs the connection back. A service worker that caches the sheet would fix this.
- **Autosync doesn't help if the venue has no internet before the crowning.** Scores still have to reach the tabulator, which is why item 10 exists. Don't allow results to be finalized while any tablet still has unsynced scores.
- **Keep sync simple.** Each score belongs to one judge, so "last change wins" is safe. The sheet saves each judge's section for a contestant in a category as one unit, with a version that only goes up. Keep an append-only change log; it doubles as the audit trail for item 4 (not built yet).
- **`crypto.randomUUID()` only works on HTTPS or localhost.** This app creates IDs on the server, so it doesn't need it today. If tablets ever create records offline (item 10), fall back to `crypto.getRandomValues()` when testing against the dev server's LAN address.

## Children's data

Glitz pageants collect information and photos of young children. This app already stores contestants' dates of birth and photos (see the README's photo section). Make the parent the account holder and ask for clear photo consent. US privacy law for children under 13 (COPPA) may apply. This is general guidance, not legal advice: check with a lawyer before launch.

## Background: what competitors' customers praise

Hello Tiara has no public reviews. Tally Genie's testimonials, which the company chose for its own site, praise:

1. fast results (about 30 minutes less waiting before the announcement)
2. accuracy
3. auditing that guides judges through scoring
4. People's Choice voting as a fundraiser
5. price ($5 or $7 per contestant, $199 setup, 10% of People's Choice donations)
6. use across state and national events
7. automatic updates

More detail, caveats and positioning ideas: [docs/research/competitors.md](docs/research/competitors.md).

Sources: [Tally Genie testimonials](https://www.tallygenie.com/testimonials), [Tally Genie](https://www.tallygenie.com/), [Hello Tiara](https://www.hellotiara.com/home)
