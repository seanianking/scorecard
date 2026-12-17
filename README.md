# Scorecard

Pageant management and tabulation for directors, contestants and judges, built tablet-first so judges can score through a patchy venue connection.

- **Directors** start a pageant from a template, then set up its divisions, bio questions, categories (each worth a share of the total), optional events, score ranges, required checklists and canned comments. They invite contestants and judges by link, register walk-ins themselves, move the pageant through its stages, and publish results.
- **Parents and contestants** accept an invite. The account holder is a parent or guardian (who can register several children in one pageant) or an adult contestant. For each contestant they give a date of birth (the division is picked automatically when only one fits), a photo, optional events and bio answers, and agree to the pageant's waiver and photo consent. After results are published they see each contestant's placement, scores and anonymized judge feedback.
- **Tabulators** (invited by link) watch the Scoring grid, Results, Print & export and the Change log. The only change they can make is importing a judge's signed scores from a tablet with no internet.
- **Judges** sign in with an email account from an invite link, or with the pageant's event code and a 6-digit PIN at `/join` (no email needed). They score each contestant category by category on a tablet, tick the required checklist, and leave written feedback. They see the contestant's photo, number and bio while scoring, so they can confirm they have the right person on stage or in an interview. The score sheet keeps working when the connection drops.

What's built and what's next: [ROADMAP.md](ROADMAP.md) (numbered items, so "item 4" always means the same thing). Background research on Hello Tiara and Tally Genie: [docs/research/competitors.md](docs/research/competitors.md).

## Getting started

```bash
npm install
cp .env.example .env
npm run db:migrate     # creates prisma/dev.db
npm run db:seed        # optional demo pageant
npm run dev
```

The seed creates a demo pageant from the **Natural** template that is mid-judging: eight divisions, four weighted categories with checklists and canned comments, three optional events, seven contestants (two of them walk-ins with no account), two judges and some scores and feedback. Running it again replaces the demo pageant and leaves everything else alone. It refuses to run when `NODE_ENV=production`. Every demo account's password is `password123`:

| Role       | Email                  |
| ---------- | ---------------------- |
| Director   | `director@example.com` |
| Judge      | `judge1@example.com`, `judge2@example.com` |
| Parent     | `parent@example.com` (holds Ava Martinez and Mia Chen) |
| Contestant | `zoe@example.com`, `lily@example.com` (parent accounts: Ngozi Okafor and Chris Johnson hold Zoe and Lily), `grace@example.com` (adult, registers herself). `ava@` and `mia@` still exist but hold no contestants. |

## Pageant lifecycle

| Status           | What's allowed |
| ---------------- | -------------- |
| **Setup**        | Director configures everything. Judges can accept invites. |
| **Registration** | Contestants accept invites and register or edit their entry. Needs at least one division. |
| **Judging**      | Contestants can no longer register themselves. Judges enter scores and feedback, then submit. Needs a setup with no errors (see [Setup checks](#setup-checks)). |
| **Complete**     | Scores are locked. Needs every judge to have submitted, or a reason to close anyway. The director signs off the results, then can publish them to contestants. Going back to Judging clears the sign-off and unpublishes. |

Directors can register walk-in contestants on the **Register** tab in any status except Complete.

## Setting up a pageant

### Templates

The **New pageant** page starts from one of four templates. Everything a template adds can be edited afterwards.

| Template        | Starts with |
| --------------- | ----------- |
| **Natural**     | Based on the All American Girl comment sheet: Interview/Playtime, Personal Introduction, Casual Wear and Party Wear/Formal Wear (25% each), with Liberty Girl, Fun Fashion and Talent as optional events. Eight divisions from Baby Miss to Miss. |
| **Glitz**       | Beauty/Formal Wear and Outfit of Choice (50% each), with Photogenic, Talent and Theme Wear as optional events. |
| **Scholarship** | Private Interview, Talent (30% each), Evening Gown and On-Stage Question (20% each), with Photogenic as an optional event. Junior Teen, Teen and Miss divisions. |
| **Blank**       | Nothing: add your own divisions, categories and optional events. |

Every template except Blank also adds an optional **Bio** question, and every pageant gets the 8 general canned comments. The weights and comments in the Glitz and Scholarship templates are placeholders, not any organization's official scoring. See [src/lib/templates.js](src/lib/templates.js).

### Divisions

Divisions (such as Tiny Miss or Teen) group contestants for ranking. Ages are optional: a division can have a minimum age, a maximum age, both or neither. Contestants registering themselves only see divisions they're old enough for on the event date. A division with no ages takes anyone. Deleting a division moves its contestants to "No division" and removes it from any category that was limited to it.

### Categories and optional events

- A **category** (such as Casual Wear) is compulsory: every contestant in the divisions it applies to is scored in it, and it counts toward the overall total. Each category has a **weight**, its percentage of the total. Weights should add up to 100%.
- An **optional event** (such as Talent or Photogenic) is only scored for contestants who entered it at registration. It has no weight, doesn't count toward the overall total, and is ranked separately.
- A category or optional event applies to **all divisions** or to the divisions you pick.
- **Score range.** Each category has a minimum, maximum and step, for example 1 to 10 in steps of 0.1. New categories use the pageant's default range (1 to 10 by 0.1 unless changed), and **Apply to all categories** copies the default to every category. A range can't be changed in a way that would leave scores already given outside it. A category usually has one score; it can have several sub-scores, each with its own range and weight.
- **Required checklist.** Things the judge ticks off while watching, such as "Stopped at 1st X" or "Name, Age, Where from?". Ticks are saved with the judge's sheet.
- **Canned comments.** Each category can have its own list of canned comments (see below).

### Setup checks

The Overview and Categories pages list problems with the setup. **Errors** stop the pageant moving to Judging or Complete: no compulsory category with a score, compulsory categories that are all worth 0%, or a score range that doesn't work (for example a max below the min, or a step that doesn't divide the range evenly). **Warnings** don't block anything: weights that don't add up to 100%, a category with no score, a category worth 0%, a category offered in no division, or a division with no compulsory category. See [src/lib/setup-checks.js](src/lib/setup-checks.js).

## Canned comments

There are two kinds of canned comment list:

- the **general list** on the **Quick comments** tab, offered in every category. Every new pageant starts with 8 suggested comments, such as "Love the dress!" or "Over time on walk." Directors can edit, reorder, delete or add to them, and **Add suggested comments** restores any that were removed.
- a list **for each category**, edited on that category's card on the **Categories** tab. Templates fill these in, such as "Work on your turns" for Casual Wear.

Limits apply to each list separately: up to 50 comments per list, 200 characters each.

On the score sheet, judges pick from a **Quick add a comment** dropdown above each category's comment box. It lists that category's comments first, then the general ones. The first pick fills the comment box, and each later pick is appended on a new line. Comments already used are marked with ✓ but can be picked again. Judges can still type and edit freely. See [src/lib/quick-comments.js](src/lib/quick-comments.js).

## Registration

- **Account holders.** Someone opens an invite link and creates an account; that starts an empty entry. The account holder says who's filling it in: the contestant's **parent or legal guardian**, or **the contestant, 18 or older** (refused for anyone younger, or with no date of birth). One account can add up to 10 contestants to a pageant (**Add another contestant**) and remove an entry while registration is open, unless it already has scores. `/compete/[id]` lists the account's entries; each has its own page and registration form.
- **Automatic division placement.** Entering a date of birth picks the division that fits the contestant's age on the event date: the only one that fits, or the only age-limited one when an open division also fits. The holder or director can still choose another fitting division. The server places the contestant the same way when no division is sent.
- **Waiver and photo consent.** The director can set a **Registration waiver** in the pageant settings. Registering asks the holder to agree to it, to agree to a photo being used for judging (required when there's a photo or the pageant requires one, and asked again by the photo uploader before any upload), and whether the photo may be shared publicly; they sign by typing their name. Contestants under 13 get a short note that the parent or guardian is consenting for them. Every answer is kept as an append-only `Consent` record with the exact wording and its hash, who signed, their relation and when. If the director changes the waiver, earlier agreements count as outdated: the settings page says how many, and the holder is asked again at their next save. The change log records that the waiver changed, never its text. See [src/lib/consent.js](src/lib/consent.js). The wording is a starting point, not legal advice: have a lawyer review it (COPPA may apply to children under 13).
- **Walk-ins.** On the **Register** tab, the director registers a contestant who has no account: name, division, optional date of birth, bio answers and optional events, then a photo if they have one. Walk-ins show as "Walk-in (no account)" wherever an email would be. The next contestant number is assigned automatically. A walk-in under 18 (or with no date of birth) needs a **parent or guardian name**, and the director ticks which **paper forms** were collected (waiver, photo for judging, public photo yes/no); these are saved as paper consent records.
- **Consent for directors.** A contestant's page shows the account holder (or guardian), the current state of each consent and its full history, including the exact wording agreed to, and lets the director record paper consent at any time. The Contestants & judges list flags **Consent needed**, **Waiver outdated** and **Photo not public**. **Print & export → Consent and waivers** prints every registered contestant's consents; only the director can open it, because it holds children's data.

## Contestant photos

- Account holders upload a photo for each contestant during registration, after agreeing to its use for judging, and can replace it until registration closes. Directors can upload, replace or remove a photo at any time, for example with a picture taken at check-in.
- Each pageant has a **Require a photo** setting, on by default for new pageants. When it's on, registration can't be submitted without a photo.
- Uploads are limited to JPEG, PNG or WebP up to 10 MB. The real format is detected from the file contents, not the file name.
- Every upload is re-encoded to a JPEG of at most 800px. This **strips all metadata, including EXIF GPS location**, and fixes rotation.
- Files are stored in `UPLOAD_DIR` (default `./uploads/photos`, git-ignored), never under `public/`. They're served only through `/api/photos/[contestantId]`, which returns 404 to anyone other than the pageant's director, its judges, or the contestant's account holder.
- A photo file is deleted when it's replaced or removed, or when its contestant or pageant is deleted.

## The judge's score sheet

Judges see contestants in stage order (division, then number) with their photo and number. They can focus on one category and step through contestants with large **Previous** and **Next** buttons, or open a contestant's whole sheet. Scores are entered by tapping a whole number and then a decimal, or by typing.

**Offline behaviour.** Every change is saved on the tablet first (in the browser's local storage) and then synced to the server automatically: shortly after each change, when the connection comes back, when the page becomes visible again, and on a retry timer. A badge shows the state, such as "All changes saved" or "Offline: 3 changes saved on this tablet". While offline the judge can keep scoring every contestant in the pageant. Things to know:

- The sheet must be **opened while online**. Once it's loaded it works without a connection, but reloading it needs the connection back.
- Setup, registration and results **need a connection**. Only the judge's sheet works offline.
- Unsynced changes stay on that tablet until the server has them. Don't clear the browser's data, and sign back in on the same tablet if the session expires; the changes are kept and sent afterwards.
- If judging closes before a tablet syncs, its changes are kept on the tablet but the server refuses them.

**Sync route.** The tablet sends batches to `POST /api/judge/[pageantId]/sync` (JSON, same-origin only). Each judge's section of the sheet (their scores, checklist ticks and comment for one contestant in one category) is saved as a unit with a version number that only goes up, and the newest version wins. The server checks that the judge belongs to the pageant, that judging is open, and that every score fits the category's current range, and replies per section with ok, stale (with the server's copy) or invalid. See [src/app/api/judge/[pageantId]/sync/route.js](src/app/api/judge/[pageantId]/sync/route.js) and [src/lib/sheet-sync.js](src/lib/sheet-sync.js).

## Judge assignments, submission and the change log

- **Assignments.** On the **Contestants & judges** tab, each judge can be set to score all divisions or chosen ones, and all categories or chosen ones. A judge's home, score sheet, progress and submission cover only what they're assigned to, and results expect scores only from the judges assigned to each contestant and category. The tab warns about any contestant and category no judge is assigned to. Contestants without a division are only scored by "All divisions" judges.
- **Submitting.** A judge's home lists any scores still to enter. Once every assigned score is in and the tablet shows "All changes saved", they press **Submit my scores**. Their sheet is then read-only and the sync route refuses changes from them (`409 submitted`) until the director reopens their scores with a reason.
- **Scoring tab.** A live grid of contestants × judges (✓, n of m, or — when not assigned) that refreshes every 10 seconds while judging is open, with a filter per category and a **Reopen** button for submitted judges.
- **Closing and sign-off.** Marking the pageant complete needs every judge to have submitted, or ticking "Close judging anyway" with a reason. The director then signs off the results (full name and "I've checked these results") before they can be published.
- **Change log.** The **Change log** tab lists, newest first, every score entered, changed or cleared, every comment and checklist change, and every submission, reopening, assignment change, status change, sign-off and publish, with who did it, when, the before and after values, and the reason where one is required. Entries are only ever added, in the same database transaction as the change. See [src/lib/audit.js](src/lib/audit.js).

## Lock mode and moving scores without internet

- **Lock mode.** On a judge's tablet, **Lock this tablet** asks for a PIN the judge chooses (stored on the tablet only as a salted hash). While locked, leaving judging is blocked (links, back-swipes, the header, sign out), closing or reloading asks first, and scoring and syncing carry on. The director's **tablet unlock code** (Contestants & judges tab) also unlocks it, even offline; tablets get a hash of the code when they load a page online, and fetch the current one whenever the unlock pad is opened online. Contestant photos and the "Sign in" link (shown if the tablet was signed out) still open while locked. Lock mode guards against stray taps; for a true lock, also turn on iPad Guided Access (Settings → Accessibility → Guided Access).
- **No internet at all.** On the judge's home page (the **No internet?** section) or on the score sheet once changes are stuck on the tablet, the judge packs every change the tablet hasn't sent into a signed transfer: a series of QR codes (with auto-play) or a file to AirDrop or share. On the **Scoring** tab, the director or a tabulator chooses the file or scans the codes with a camera (needs HTTPS or localhost) and imports it. It's saved exactly as a sync would save it: the same checks, newest change wins, refused once the judge has submitted or judging is closed. Importing twice, or the tablet syncing later, changes nothing. Each import is in the change log. Each judge's transfer key is replaced when the director resets their PIN, and signing out forgets it on that tablet.
- **Signing.** Every judge has a random transfer key, sent only to their own tablet. Transfers are signed with HMAC-SHA256 ([src/lib/sha256.js](src/lib/sha256.js), plain JavaScript so it works over plain HTTP on a venue network) and checked against that judge's key, so a transfer can't be forged or edited without that tablet. See [src/lib/transfer.js](src/lib/transfer.js).

## Judge PINs and tabulators

- **PIN sign-in.** On the **Contestants & judges** tab, the director turns on PIN sign-in, which gives the pageant an event code such as `K7M-PQ2` (no look-alike characters), and adds judges by name. Each new judge's 6-digit PIN is shown once; only a bcrypt hash is stored. Judges go to `/join`, type the event code, tap their name and enter their PIN. A PIN judge has no email or password, can only judge that one pageant, and is signed in for 3 days.
- **Guessing limits.** 5 wrong PINs for a judge in 15 minutes lock that judge; 30 wrong PINs across the pageant lock PIN sign-in for the pageant. While locked, PINs aren't even checked. Locks are recorded in the change log, and the director can lift them, reset a judge's PIN (which signs that judge's tablet out) or change the event code (tablets already signed in stay signed in). Every attempt is kept in `PinAttempt`. See [src/lib/pin.js](src/lib/pin.js).
- **Tabulators.** The director creates a **Tabulator** invite link. A tabulator sees only the Scoring, Results, Print & export and Change log tabs, can print and export (logged under their name), and can import a judge's signed transfer from a tablet with no internet, but can't reopen judges, publish or change anything else. Someone who judges or competes in a pageant can't also tabulate it. Removing a tabulator takes effect on their next page load.

## Print and export

The **Print & export** tab (directors only) has:

- **Emcee cards**: one card per division (places read from lowest to the winner; you choose how many places), then that division's optional events, then each award in the Awards tab's order.
- **Master tally sheet** (landscape): every contestant by division with each judge's scores, category points, total, percentage and rank. Scores from a judge who isn't assigned to that contestant and category are shown but marked as not counting.
- **Score sheets** per judge and per contestant. Contestant sheets show judges as Judge 1, 2, 3, like the contestant's own view, and the judges' comments can be left out.
- **CSV downloads**: results (one row per contestant) and every individual score (one row per judge's score). Text that a spreadsheet would treat as a formula is defused. Each download is recorded in the change log.

Printouts are ordinary pages, so use the browser's Print and choose "Save as PDF" for a PDF. Each printout is stamped as final (signed off, with who and when) or provisional. See [src/lib/output.js](src/lib/output.js).

## Scoring

- **A category's result** is the average score across the judges who scored it, divided by the maximum, times the category's weight: `average ÷ max × weight` points. With sub-scores, each is weighted by `max × weight` before dividing. The average uses only the judges who scored that contestant; a score no judge has given yet counts as 0, so results show how complete each contestant's scoring is (and mark incomplete totals provisional).
- **The overall total** is the sum of the category points for the compulsory categories in the contestant's division, out of the sum of their weights (100 when the weights add up to 100%).
- **Drop high and low** (optional, on the **Awards** tab). For each score that 3 or more judges gave, the single highest and single lowest are left out before averaging.
- **Ranking** is within each division by total points (rounded to 2 decimal places). Contestants with no division are ranked together under "No division".
- **Tie-breaks.** Equal totals are separated by the tie-break categories set on the **Awards** tab, in order: the better result in the first one places higher, then the next. A contestant not scored in a tie-break category counts below one who was. Anyone still level shares the rank and is flagged "Tied" for the director to decide.
- **Awards.** Set up on the **Awards** tab, in announcement order. An *overall* award ranks contestants across the chosen divisions by their percentage of the possible total, so divisions with different categories compare fairly. A *category* award ranks one category or optional event. Each has a number of places (ties can add names), and can skip anyone who already placed in an award above it. Unscored contestants can't place. An award stays provisional until everyone in its scope is fully scored; an award that skips earlier winners also stays provisional while any award above it is.
- **Optional events** are ranked separately, within each division, among the contestants who entered them, by their result. Ties are broken by the same tie-break categories (other than the event itself).
- Any score outside its category's current range is flagged on the judge's sheet and in results.

See [src/lib/scoring.js](src/lib/scoring.js), [src/lib/tabulation.js](src/lib/tabulation.js) and [src/lib/scales.js](src/lib/scales.js).

## Project layout

```
prisma/schema.prisma        data model
prisma/seed.mjs             demo data (refuses to run in production)
src/lib/auth.js             password hashing, DB-backed sessions
src/lib/access.js           requireDirector / requireJudge / requireHolder / requireHeldContestant / requireStaff
src/lib/scoring.js          pure scoring and ranking logic (unit tested)
src/lib/tabulation.js       tie-breaks and awards (unit tested)
src/lib/output.js           CSV export and emcee card order (unit tested)
src/lib/transfer.js         offline score transfers and lock hashes (unit tested)
src/lib/sha256.js           SHA-256 / HMAC-SHA256 in plain JS (unit tested against node:crypto)
src/lib/scales.js           score ranges: validation, formatting, tap grid (unit tested)
src/lib/templates.js        pageant templates (unit tested)
src/lib/setup-checks.js     setup errors and warnings (unit tested)
src/lib/sheet.js            score sheet rules shared by tablet and server (unit tested)
src/lib/sheet-sync.js       the tablet's offline queue (unit tested)
src/lib/sheet-store.js      loading and saving score sheets (server only)
src/lib/photo-processing.js image validation and re-encoding (unit tested)
src/lib/consent.js          waiver and photo consent records, guardian rules (unit tested)
src/lib/consent-display.js  consent badges, paper-form answers and labels (unit tested)
src/lib/holder.js           account holder registration helpers (unit tested)
src/lib/registration-fields.js  reading and checking registration forms (server only)
src/app/api/photos/         authorized photo delivery
src/app/api/judge/          score sheet sync route
src/app/actions/            server actions; every mutation re-checks role, status and ownership
src/app/manage/[id]/        director workspace
src/app/judge/[id]/         judge workspace
src/app/compete/[id]/       account holder workspace: entries, then /[cid] and /[cid]/register
src/app/invite/[token]/     invite acceptance
tests/                      node:test unit tests (npm test)
```

## Security notes

- Passwords are hashed with bcrypt (cost 12). Session tokens are random 256-bit values, stored only as SHA-256 hashes, and sent in `httpOnly`, `SameSite=Lax` cookies (`Secure` in production).
- Authorization is enforced in every server action and page, not in middleware. Users who lack access to a pageant get a 404.
- PINs are 6 random digits, hashed with bcrypt and shown to the director once; they only ever sign in a judge account with no email, so a PIN can never unlock a full account. PIN attempts are rate-limited per judge and per pageant (above). The `/join` event-code lookup itself isn't rate-limited yet; see the production checklist.
- Judge and tabulator invite links are always single-use. Contestant links can be single-use or reusable, and any link can be revoked.
- `Referrer-Policy: no-referrer` keeps invite tokens from leaking to other sites.

## Production checklist

- Switch the Prisma `provider` to `postgresql` and point `DATABASE_URL` at a managed database.
- Add rate limiting to login, registration and the `/join` event-code lookup (per IP, at the proxy or with a shared store). PIN attempts are already limited per judge and per pageant.
- Add email delivery for invites and password resets (both are currently link-based or missing).
- Move photo storage to a private object store (e.g. S3 with no public access). The local disk doesn't survive redeploys and isn't shared across instances. Define a retention policy for contestant photos, which may include minors.
- Serve the app over HTTPS and install it to the Home Screen on judge tablets. Safari can clear a site's stored data (including unsynced score sheet changes) after 7 days without use otherwise. See the offline pitfalls in [ROADMAP.md](ROADMAP.md#offline-and-tablet-pitfalls).
