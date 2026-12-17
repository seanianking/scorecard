// Demo data for local development. Refuses to run in production.
// Usage: npm run db:seed   (all demo accounts use the password "password123")
//
// The demo pageant is built from the Natural template, the same way the New pageant page builds
// one: divisions, a Bio question, categories with weights, required checklists and canned
// comments, optional events, and the general quick comments. Running the seed again replaces the
// demo pageant (and frees the demo invite token); nothing else in the database is touched.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { templatePlan } from "../src/lib/templates.js";
import { DEFAULT_SCALE, isValidScore, scaleOf } from "../src/lib/scales.js";
import { consentRows, PAPER, PARENT_GUARDIAN, PHOTO_JUDGING, PHOTO_PUBLICITY, SELF, WAIVER } from "../src/lib/consent.js";

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}

const db = new PrismaClient();
const PASSWORD = "password123";
const PAGEANT_NAME = "Sunshine State Natural Pageant 2027 (demo)";
// Names earlier versions of this seed used, so re-seeding doesn't leave an old demo behind.
const OLD_PAGEANT_NAMES = ["Miss Sunshine State 2027 (demo)"];
const EVENT_DATE = new Date("2027-04-17T00:00:00Z");

// Ages are optional. Some divisions get both limits, some only one, to show each kind.
const DIVISION_AGES = {
  "Baby Miss": { minAge: null, maxAge: 2 },
  "Tiny Miss": { minAge: 3, maxAge: 4 },
  "Mini Miss": { minAge: 5, maxAge: 6 },
  "Little Miss": { minAge: 7, maxAge: 9 },
  "Young Miss": { minAge: 10, maxAge: 12 },
  "Jr. Teen Miss": { minAge: 13, maxAge: 15 },
  "Teen Miss": { minAge: 16, maxAge: 18 },
  Miss: { minAge: 19, maxAge: null },
};

// [account holder's email, or null for a walk-in; name, date of birth, division, optional events
//  entered, bio]. The parent account holds two contestants (ROADMAP items 8 and 12).
const PARENT = { email: "parent@example.com", name: "Morgan Martinez" };
const PEOPLE = [
  [PARENT.email, "Ava Martinez", "2014-03-02", "Jr. Teen Miss", ["Talent"], "Ava loves piano and volunteers at her local library."],
  [PARENT.email, "Mia Chen", "2013-09-18", "Jr. Teen Miss", [], "Mia is a competitive swimmer who wants to be a marine biologist."],
  ["zoe@example.com", "Zoe Okafor", "2010-01-25", "Teen Miss", ["Talent", "Fun Fashion"], "Zoe sings in her school choir and runs a food drive every winter."],
  ["lily@example.com", "Lily Johnson", "2009-07-11", "Teen Miss", [], "Lily twirls baton and coaches younger girls at her studio."],
  ["grace@example.com", "Grace Patel", "2004-05-30", "Miss", ["Talent"], "Grace is a nursing student who promotes literacy in her community."],
  [null, "Sophie Nguyen", "2020-06-01", "Mini Miss", ["Liberty Girl"], "Sophie loves dancing and her puppy, Biscuit."],
  [null, "Harper Brooks", "2018-02-10", "Little Miss", [], ""],
];
// Parents who hold their child's entry on an account with the child's old email. The account is named
// after the parent, who signs the consents.
const HOLDER_NAMES = { "zoe@example.com": "Ngozi Okafor", "lily@example.com": "Chris Johnson" };
// Accounts kept from earlier versions of this seed, when every contestant had their own. They no
// longer hold contestants but can still sign in.
const FORMER_CONTESTANT_ACCOUNTS = [
  ["ava@example.com", "Ava Martinez"],
  ["mia@example.com", "Mia Chen"],
];
// Consent details by contestant: who holds the entry, who signed and whether the photo may be shared
// publicly. Walk-ins have a guardian named on paper; only Sophie's paper form has been entered.
const CONSENT = {
  "Ava Martinez": { relation: PARENT_GUARDIAN, signedName: PARENT.name, publicity: true },
  "Mia Chen": { relation: PARENT_GUARDIAN, signedName: PARENT.name, publicity: false },
  "Zoe Okafor": { relation: PARENT_GUARDIAN, signedName: "Ngozi Okafor", publicity: true },
  "Lily Johnson": { relation: PARENT_GUARDIAN, signedName: "Chris Johnson", publicity: false },
  "Grace Patel": { relation: SELF, signedName: "Grace Patel", publicity: true },
  "Sophie Nguyen": { guardianName: "Linh Nguyen", paper: true, publicity: false },
  "Harper Brooks": { guardianName: "Jamie Brooks" },
};
const WAIVER_TEXT = `Demo waiver (sample wording only, not legal advice).

I am the contestant's parent or legal guardian, or the contestant is 18 or older and is signing for themselves.

I understand that taking part in the pageant involves walking on stage, changing outfits and moving around a busy venue. I accept those everyday risks and release the pageant, its director, staff, judges and venue from claims for injury, loss or damage, except where caused by their negligence.

I agree to follow the director's and venue's rules and to keep the contestant supervised whenever they are not on stage.`;

// Demo-only PIN sign-in details (the seed refuses to run in production).
const DEMO_EVENT_CODE = "SUNST7";
const DEMO_PIN = "246810";

async function user(email, name, passwordHash) {
  return db.user.upsert({ where: { email }, update: {}, create: { email, name, passwordHash } });
}

// Deterministic "random" scores between 7.0 and 9.9, always on the 0.1 step.
let seed = 7;
function nextScore(scale) {
  seed = (seed * 9301 + 49297) % 233280;
  const value = Math.round(70 + (seed / 233280) * 29) / 10;
  if (!isValidScore(value, scale)) throw new Error(`Seed produced an invalid score: ${value}`);
  return value;
}

async function createPageantFromTemplate(directorId) {
  const plan = templatePlan("NATURAL", DEFAULT_SCALE);
  const pageant = await db.pageant.create({
    data: {
      name: PAGEANT_NAME,
      description: "A natural pageant for all ages, based on the All American Girl comment sheet.",
      location: "Orlando, FL",
      eventDate: EVENT_DATE,
      status: "JUDGING",
      requirePhoto: false,
      waiverText: WAIVER_TEXT,
      template: "NATURAL",
      defaultScaleMin: plan.defaultScale.min,
      defaultScaleMax: plan.defaultScale.max,
      defaultScaleStep: plan.defaultScale.step,
      directorId,
      ageGroups: {
        create: plan.ageGroups.map((g) => ({ ...g, ...(DIVISION_AGES[g.name] ?? {}) })),
      },
      questions: { create: plan.questions },
      quickComments: { create: plan.generalQuickComments },
    },
    include: { ageGroups: true, questions: true },
  });

  // Categories one at a time: their canned comments also belong to the pageant.
  const events = [];
  for (const e of plan.events) {
    events.push(
      await db.event.create({
        data: {
          pageantId: pageant.id,
          name: e.name,
          kind: e.kind,
          weight: e.weight,
          allAgeGroups: e.allAgeGroups,
          sortOrder: e.sortOrder,
          criteria: { create: e.criteria },
          checklist: { create: e.checklist },
          quickComments: { create: e.quickComments.map((c) => ({ ...c, pageantId: pageant.id })) },
        },
        include: {
          criteria: { orderBy: { sortOrder: "asc" } },
          checklist: { orderBy: { sortOrder: "asc" } },
          quickComments: { orderBy: { sortOrder: "asc" } },
        },
      }),
    );
  }
  return { pageant, events };
}

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const director = await user("director@example.com", "Dana Director", passwordHash);
  const judgeUsers = await Promise.all([
    user("judge1@example.com", "Jordan Judge", passwordHash),
    user("judge2@example.com", "Riley Reviewer", passwordHash),
  ]);
  const tabulatorUser = await user("tabulator@example.com", "Taylor Tabulator", passwordHash);
  const parentUser = await user(PARENT.email, PARENT.name, passwordHash);
  await Promise.all(FORMER_CONTESTANT_ACCOUNTS.map(([email, name]) => user(email, name, passwordHash)));
  const contestantUsers = await Promise.all(
    PEOPLE.map(([email, name]) => (email === PARENT.email ? parentUser : email ? user(email, HOLDER_NAMES[email] ?? name, passwordHash) : null)),
  );
  // Databases seeded before parents held entries have these accounts under the child's name.
  for (const [email, name] of Object.entries(HOLDER_NAMES)) await db.user.update({ where: { email }, data: { name } });

  // Replace this director's demo pageant (scores, invites and so on cascade with it).
  await db.pageant.deleteMany({
    where: { directorId: director.id, name: { in: [PAGEANT_NAME, ...OLD_PAGEANT_NAMES] } },
  });
  // The demo invite token is unique across the database; free it if something else holds it.
  await db.invite.deleteMany({ where: { token: "demo-contestant-invite" } });
  // PIN-only judge accounts belong to one pageant; drop any left behind by the pageant just deleted.
  await db.user.deleteMany({ where: { email: null, judgeIn: { none: {} } } });
  await db.pageant.updateMany({ where: { eventCode: DEMO_EVENT_CODE }, data: { eventCode: null } });

  const { pageant, events } = await createPageantFromTemplate(director.id);
  const divisionId = Object.fromEntries(pageant.ageGroups.map((g) => [g.name, g.id]));
  const eventByName = Object.fromEntries(events.map((e) => [e.name, e]));
  const bio = pageant.questions.find((q) => q.prompt === "Bio");

  const contestants = [];
  for (const [i, [, name, dob, division, entered, bioText]] of PEOPLE.entries()) {
    if (!divisionId[division]) throw new Error(`Unknown division: ${division}`);
    contestants.push(
      await db.contestant.create({
        data: {
          pageantId: pageant.id,
          userId: contestantUsers[i]?.id ?? null, // null = walk-in registered by the director
          holderRelation: contestantUsers[i] ? CONSENT[name].relation : null,
          guardianName: CONSENT[name].guardianName ?? "",
          displayName: name,
          dateOfBirth: new Date(`${dob}T00:00:00Z`),
          ageGroupId: divisionId[division],
          contestantNumber: i + 1,
          registeredAt: new Date(),
          answers: bio && bioText ? { create: [{ questionId: bio.id, value: bioText }] } : undefined,
          events: {
            create: entered.map((eventName) => {
              const event = eventByName[eventName];
              if (!event || event.kind !== "OPTIONAL") throw new Error(`Not an optional event: ${eventName}`);
              return { eventId: event.id };
            }),
          },
        },
        include: { events: true },
      }),
    );
  }

  // Consents: online for every held contestant; on paper, entered by the director, for one walk-in.
  let consentCount = 0;
  for (const [i, c] of contestants.entries()) {
    const info = CONSENT[c.displayName];
    const holder = contestantUsers[i];
    if (!holder && !info.paper) continue;
    const rows = consentRows({
      answers: { [WAIVER]: true, [PHOTO_JUDGING]: true, [PHOTO_PUBLICITY]: info.publicity },
      pageant,
      existing: [],
      signedName: holder ? info.signedName : info.guardianName,
      relation: holder ? info.relation : PARENT_GUARDIAN,
      ...(holder ? {} : { method: PAPER }),
      recordedBy: holder ?? director,
    });
    await db.consent.createMany({ data: rows.map((r) => ({ ...r, contestantId: c.id })) });
    consentCount += rows.length;
  }

  const judges = await Promise.all(
    judgeUsers.map((u) => db.judge.create({ data: { pageantId: pageant.id, userId: u.id } })),
  );

  // Judge 1 has scored every compulsory category and every optional event entry.
  // Judge 2 is partway through: the first two categories for the first four contestants.
  const compulsory = events.filter((e) => e.kind === "COMPULSORY");
  const sections = [];
  for (const c of contestants) {
    const enteredIds = new Set(c.events.map((ce) => ce.eventId));
    for (const e of events) {
      if (e.kind === "COMPULSORY" || enteredIds.has(e.id)) sections.push({ judge: judges[0], contestant: c, event: e });
    }
  }
  for (const c of contestants.slice(0, 4)) {
    for (const e of compulsory.slice(0, 2)) sections.push({ judge: judges[1], contestant: c, event: e });
  }

  let version = Date.now() - sections.length * 60_000;
  for (const [n, { judge, contestant, event }] of sections.entries()) {
    for (const crit of event.criteria) {
      await db.score.create({
        data: { judgeId: judge.id, contestantId: contestant.id, criterionId: crit.id, value: nextScore(scaleOf(crit)) },
      });
    }
    // Tick the first few checklist items, as a judge would while watching the walk.
    const ticked = event.checklist.slice(0, Math.max(0, event.checklist.length - (n % 3)));
    if (ticked.length) {
      await db.checklistTick.createMany({
        data: ticked.map((item) => ({ judgeId: judge.id, contestantId: contestant.id, checklistItemId: item.id })),
      });
    }
    // Every saved section has a Feedback row carrying its sync version; some have no comment.
    const picks = event.quickComments.length ? [event.quickComments[n % event.quickComments.length].text] : [];
    if (n % 2 === 0 && event.quickComments.length > 1) {
      picks.push(event.quickComments[(n + 1) % event.quickComments.length].text);
    }
    const comment = n % 4 === 3 ? "" : picks.join("\n");
    version += 60_000;
    await db.feedback.create({
      data: {
        judgeId: judge.id,
        contestantId: contestant.id,
        eventId: event.id,
        comment,
        clientUpdatedAt: new Date(version),
      },
    });
  }
  await db.judge.updateMany({ where: { pageantId: pageant.id }, data: { lastSyncedAt: new Date() } });

  // PIN sign-in (ROADMAP item 6): a judge with no email who signs in at /join with the event code and
  // a PIN. Assigned to the last category only and hasn't scored yet.
  await db.pageant.update({ where: { id: pageant.id }, data: { eventCode: DEMO_EVENT_CODE } });
  const pinUser = await db.user.create({ data: { name: "Pat Panelist" } });
  await db.judge.create({
    data: {
      pageantId: pageant.id,
      userId: pinUser.id,
      pinHash: await bcrypt.hash(DEMO_PIN, 10),
      allCategories: false,
      categories: { create: [{ eventId: compulsory[compulsory.length - 1].id }] },
    },
  });
  await db.tabulator.create({ data: { pageantId: pageant.id, userId: tabulatorUser.id } });

  await db.invite.create({
    data: {
      pageantId: pageant.id,
      role: "CONTESTANT",
      label: "Open registration link",
      singleUse: false,
      token: "demo-contestant-invite",
    },
  });

  const walkIns = PEOPLE.filter(([email]) => !email).map(([, name]) => name);
  console.log(`Seeded "${pageant.name}" from the Natural template (status: Judging).`);
  console.log(`  ${pageant.ageGroups.length} divisions, ${events.length} categories and optional events, ${contestants.length} contestants (walk-ins: ${walkIns.join(", ")}), ${judges.length} judges, ${sections.length} score sheet sections, ${consentCount} consent records.`);
  console.log(`Every demo account's password is "${PASSWORD}":`);
  console.log(`  Director:    ${director.email}`);
  console.log(`  Judges:      ${judgeUsers.map((u) => u.email).join(", ")}`);
  console.log(`  Parent:      ${parentUser.email} (holds Ava Martinez and Mia Chen)`);
  console.log(`  Contestants: ${[...new Set(contestantUsers.filter((u) => u && u.id !== parentUser.id).map((u) => u.email))].join(", ")}`);
  console.log(`  No entries:  ${FORMER_CONTESTANT_ACCOUNTS.map(([email]) => email).join(", ")}`);
  console.log(`  Tabulator:   ${tabulatorUser.email}`);
  console.log(`PIN judge Pat Panelist: go to /join, event code ${DEMO_EVENT_CODE}, PIN ${DEMO_PIN}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
