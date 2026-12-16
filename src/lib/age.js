// Whole years between dateOfBirth and onDate (UTC calendar dates).
export function ageOn(dateOfBirth, onDate = new Date()) {
  const dob = new Date(dateOfBirth);
  const on = new Date(onDate);
  let age = on.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    on.getUTCMonth() < dob.getUTCMonth() ||
    (on.getUTCMonth() === dob.getUTCMonth() && on.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function eligibilityDate(pageant) {
  return pageant.eventDate ?? new Date();
}

// Parse a yyyy-mm-dd string from <input type="date"> as a UTC date. Returns null if invalid.
export function parseDateInput(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toDateInput(date) {
  return date ? new Date(date).toISOString().slice(0, 10) : "";
}

export function formatDate(date) {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** "Ages 5–7", "Ages 13 and up", "Up to age 4", or "" when the division has no age limits. */
export function formatAgeRange(group) {
  const { minAge: min, maxAge: max } = group ?? {};
  if (min != null && max != null) return min === max ? `Age ${min}` : `Ages ${min}–${max}`;
  if (min != null) return `Ages ${min} and up`;
  if (max != null) return `Up to age ${max}`;
  return "";
}

/** True when the division has an age limit at all. */
export function hasAgeLimits(group) {
  return group?.minAge != null || group?.maxAge != null;
}

/** True when a contestant of this age may enter the division. Divisions without limits take anyone. */
export function fitsAgeGroup(group, age) {
  if (!hasAgeLimits(group)) return true;
  if (age == null) return false;
  return (group.minAge == null || age >= group.minAge) && (group.maxAge == null || age <= group.maxAge);
}
