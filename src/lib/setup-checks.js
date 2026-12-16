// Is the pageant set up well enough to judge? Pure so the Overview, the Categories page and the
// status change all agree.
//
// `events` use the shape from src/lib/sheet.js (criteria with minScore, maxScore, step, weight).
// Errors block starting judging (and marking complete); warnings are shown but don't block.

import { roundTo, scaleOf, scaleProblems } from "./scales.js";
import { COMPULSORY, appliesToDivision } from "./sheet.js";

export function setupChecks({ events, divisions = [] }) {
  const errors = [];
  const warnings = [];
  const compulsory = events.filter((e) => e.kind === COMPULSORY);
  const scored = compulsory.filter((e) => e.criteria.length > 0);

  if (scored.length === 0) errors.push("Add at least one compulsory category with a score.");
  const totalWeight = compulsory.reduce((sum, e) => sum + e.weight, 0);
  if (compulsory.length > 0 && totalWeight <= 0) errors.push("Give the compulsory categories weights above 0%.");

  for (const e of events) {
    for (const c of e.criteria) {
      const problems = scaleProblems(scaleOf(c));
      if (problems.length) {
        const label = e.criteria.length > 1 ? `${e.name}, ${c.name}` : e.name;
        errors.push(`${label}: ${problems[0]}`);
      }
    }
    if (e.criteria.length === 0) {
      warnings.push(`${e.name} has no score yet, so judges can't score it.`);
    }
    if (e.kind === COMPULSORY && e.weight <= 0 && totalWeight > 0) {
      warnings.push(`${e.name} is worth 0% of the total, so its scores won't count.`);
    }
    if (!e.allAgeGroups && (e.ageGroupIds ?? []).length === 0) {
      warnings.push(`${e.name} isn't offered in any division.`);
    }
  }
  // Each division's total is out of the weights of the compulsory categories offered in it, so check
  // the totals per division (categories limited to some divisions don't add up across the pageant).
  const weightIn = (divisionId) =>
    roundTo(compulsory.filter((e) => appliesToDivision(e, divisionId)).reduce((sum, e) => sum + e.weight, 0), 2);
  const totals = divisions.length ? divisions.map((d) => ({ name: d.name, total: weightIn(d.id) })) : [{ name: null, total: weightIn(null) }];
  const scopedTotals = totals.filter((t) => t.total > 0);
  const off = scopedTotals.filter((t) => Math.abs(t.total - 100) > 0.01);
  const sameTotal = scopedTotals.length > 0 && scopedTotals.every((t) => t.total === scopedTotals[0].total);
  if (compulsory.length > 0 && totalWeight > 0 && off.length) {
    if (sameTotal) {
      const t = scopedTotals[0].total;
      warnings.push(`Compulsory category weights add up to ${t}%, not 100%. Totals will be out of ${t} points.`);
    } else {
      for (const t of off) {
        warnings.push(`In ${t.name}, compulsory category weights add up to ${t.total}%, not 100%. Totals there will be out of ${t.total} points.`);
      }
    }
  }
  // A division where some compulsory categories don't apply is fine, but one with none is a mistake.
  for (const d of divisions) {
    const any = compulsory.some((e) => e.allAgeGroups || (e.ageGroupIds ?? []).includes(d.id));
    if (compulsory.length > 0 && !any) warnings.push(`No compulsory category is offered in ${d.name}.`);
  }
  // The figure to show directors: the per-division total when every division has the same one.
  const shownTotal = sameTotal ? scopedTotals[0].total : roundTo(totalWeight, 2);
  return { errors, warnings, totalWeight: shownTotal };
}
