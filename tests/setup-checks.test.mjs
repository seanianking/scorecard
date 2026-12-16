import { test } from "node:test";
import assert from "node:assert/strict";
import { setupChecks } from "../src/lib/setup-checks.js";
import { templatePlan } from "../src/lib/templates.js";

const criterion = (extra = {}) => ({ id: "s", name: "Score", minScore: 1, maxScore: 10, step: 0.1, weight: 1, ...extra });
const cat = (name, kind = "COMPULSORY", weight = 25, extra = {}) => ({
  id: name,
  name,
  kind,
  weight,
  allAgeGroups: true,
  ageGroupIds: [],
  criteria: [criterion({ id: `${name}-score` })],
  checklist: [],
  comments: [],
  ...extra,
});
const four = () => ["A", "B", "C", "D"].map((n) => cat(n));

test("a template pageant is ready to judge", () => {
  const plan = templatePlan("NATURAL");
  const events = plan.events.map((e, i) => ({ ...e, id: `e${i}`, ageGroupIds: [] }));
  const divisions = plan.ageGroups.map((g, i) => ({ ...g, id: `d${i}` }));
  assert.deepEqual(setupChecks({ events, divisions }), { errors: [], warnings: [], totalWeight: 100 });
});

test("errors: nothing to score", () => {
  assert.deepEqual(setupChecks({ events: [] }).errors, ["Add at least one compulsory category with a score."]);
  // Optional events alone don't count.
  assert.match(setupChecks({ events: [cat("Talent", "OPTIONAL", 0)] }).errors[0], /at least one compulsory category/);
  // A compulsory category without a score doesn't either.
  const { errors, warnings } = setupChecks({ events: [cat("A", "COMPULSORY", 100, { criteria: [] })] });
  assert.ok(errors.includes("Add at least one compulsory category with a score."));
  assert.ok(warnings.includes("A has no score yet, so judges can't score it."));
});

test("errors: compulsory weights all zero", () => {
  const events = four().map((e) => ({ ...e, weight: 0 }));
  const { errors, warnings, totalWeight } = setupChecks({ events });
  assert.deepEqual(errors, ["Give the compulsory categories weights above 0%."]);
  assert.equal(totalWeight, 0);
  assert.ok(!warnings.some((w) => /worth 0%/.test(w)), "no per-category 0% warning when every weight is 0");
  assert.ok(!warnings.some((w) => /add up to/.test(w)));
});

test("errors: a bad score range names the category (and sub-score)", () => {
  const events = four();
  events[0] = cat("A", "COMPULSORY", 25, { criteria: [criterion({ minScore: 10, maxScore: 1 })] });
  events[1] = cat("B", "COMPULSORY", 25, {
    criteria: [criterion({ id: "p", name: "Poise" }), criterion({ id: "m", name: "Modeling", step: 0 })],
  });
  events.push(cat("Talent", "OPTIONAL", 0, { criteria: [criterion({ minScore: 0, maxScore: 10, step: 0.3 })] }));
  assert.deepEqual(setupChecks({ events }).errors, [
    "A: max must be greater than min",
    "B, Modeling: step must be greater than 0",
    "Talent: the range 0 to 10 doesn't divide evenly into steps of 0.3",
  ]);
});

test("warnings: weights that don't add up to 100", () => {
  const events = four();
  events[3] = cat("D", "COMPULSORY", 15.5);
  const { errors, warnings, totalWeight } = setupChecks({ events });
  assert.deepEqual(errors, []);
  assert.equal(totalWeight, 90.5);
  assert.deepEqual(warnings, [
    "Compulsory category weights add up to 90.5%, not 100%. Totals will be out of 90.5 points.",
  ]);
  // Optional events have no weight and don't affect the total.
  const withOptional = setupChecks({ events: [...four(), cat("Talent", "OPTIONAL", 0)] });
  assert.deepEqual(withOptional, { errors: [], warnings: [], totalWeight: 100 });
});

test("warnings: a compulsory category worth 0%", () => {
  const events = four();
  events.push(cat("E", "COMPULSORY", 0));
  assert.deepEqual(setupChecks({ events }).warnings, ["E is worth 0% of the total, so its scores won't count."]);
});

test("warnings: a category without a score", () => {
  const events = [...four(), cat("Talent", "OPTIONAL", 0, { criteria: [] })];
  const { errors, warnings } = setupChecks({ events });
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, ["Talent has no score yet, so judges can't score it."]);
});

test("warnings: divisions with no compulsory category, and categories in no division", () => {
  const divisions = [
    { id: "tiny", name: "Tiny Miss" },
    { id: "teen", name: "Teen Miss" },
  ];
  const events = [
    cat("A", "COMPULSORY", 50, { allAgeGroups: false, ageGroupIds: ["teen"] }),
    cat("B", "COMPULSORY", 50, { allAgeGroups: false, ageGroupIds: ["teen"] }),
    cat("Talent", "OPTIONAL", 0, { allAgeGroups: false, ageGroupIds: [] }),
  ];
  assert.deepEqual(setupChecks({ events, divisions }).warnings, [
    "Talent isn't offered in any division.",
    "No compulsory category is offered in Tiny Miss.",
  ]);
  // An all-divisions category covers every division.
  events[0] = cat("A", "COMPULSORY", 50);
  assert.deepEqual(setupChecks({ events, divisions }).warnings, [
    "Talent isn't offered in any division.",
    "In Tiny Miss, compulsory category weights add up to 50%, not 100%. Totals there will be out of 50 points.",
  ]);
});

test("weights are totalled per division, counting only the categories offered there", () => {
  const divisions = [
    { id: "a", name: "Division A" },
    { id: "b", name: "Division B" },
  ];
  // Every division is scored out of 100, though the pageant-wide sum is 150.
  const events = [
    cat("Interview", "COMPULSORY", 50),
    cat("Talent", "COMPULSORY", 50, { allAgeGroups: false, ageGroupIds: ["a"] }),
    cat("Gown", "COMPULSORY", 50, { allAgeGroups: false, ageGroupIds: ["b"] }),
  ];
  const checked = setupChecks({ events, divisions });
  assert.deepEqual(checked.warnings, []);
  assert.equal(checked.totalWeight, 100);
});
