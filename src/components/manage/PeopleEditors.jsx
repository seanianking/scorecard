"use client";

import { useEffect, useState } from "react";
import { formatAgeRange } from "@/lib/age";
import { appliesToDivision } from "@/lib/sheet";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Select } from "@/components/ui";

const shortRole = (label) => label.replace(/\s*\(.*\)$/, "");

/** roles: INVITE_ROLES ({ CONTESTANT: "Contestant", JUDGE: "Judge", TABULATOR: "Tabulator (…)" }). */
export function CreateInvite({ action, roles = { CONTESTANT: "Contestant", JUDGE: "Judge" } }) {
  const [role, setRole] = useState("CONTESTANT");
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <Field label="Role" className="w-40">
        <Select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          {Object.entries(roles).map(([value, label]) => (
            <option key={value} value={value}>
              {shortRole(label)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="For (optional)" className="min-w-48 flex-1">
        <Input name="label" maxLength={200} placeholder="Name or email, to help you keep track" />
      </Field>
      <div className="pb-2">
        {role === "CONTESTANT" ? (
          <Checkbox name="singleUse" label="Single use" defaultChecked />
        ) : (
          <span className="text-xs text-stone-500">{shortRole(roles[role] ?? "Judge")} links are always single use</span>
        )}
      </div>
      <SubmitButton>Create invite link</SubmitButton>
      {role === "TABULATOR" && (
        <p className="basis-full text-xs text-stone-500">
          A tabulator sees the Scoring grid, Results, Print &amp; export and the Change log, but can&rsquo;t change setup,
          people or results. They need an email account.
        </p>
      )}
    </ActionForm>
  );
}

export function RevokeInvite({ action }) {
  return (
    <ActionForm action={action} confirm="Revoke this invite? The link will stop working.">
      <SubmitButton variant="ghost" className="!px-2 !py-1 text-xs text-red-700">
        Revoke
      </SubmitButton>
    </ActionForm>
  );
}

export function RemoveButton({ action, confirm, label = "Remove" }) {
  return (
    <ActionForm action={action} confirm={confirm}>
      <SubmitButton variant="danger" className="!px-2.5 !py-1 text-xs">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}

/**
 * Director's edit form for a contestant: number, division, the optional events they entered and, for
 * a walk-in (`contestant.walkIn`), the parent or guardian named on their paper form. `divisions` are { id, name, minAge, maxAge }; `optionalEvents` are { id, name, description,
 * allAgeGroups, ageGroupIds }. Events not offered in the chosen division aren't submitted.
 */
export function ContestantAdminForm({ action, contestant, divisions, optionalEvents = [], enteredEventIds = [] }) {
  const [divisionId, setDivisionId] = useState(contestant.ageGroupId ?? "");
  const [eventIds, setEventIds] = useState(enteredEventIds);
  const offered = optionalEvents.filter((e) => appliesToDivision(e, divisionId || null));
  return (
    <ActionForm action={action} className="grid gap-4" showSuccess>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Contestant #" className="w-32">
          <Input name="contestantNumber" type="number" min={1} max={9999} defaultValue={contestant.contestantNumber ?? ""} />
        </Field>
        <Field label="Division" className="min-w-48 flex-1">
          <Select name="ageGroupId" value={divisionId} onChange={(e) => setDivisionId(e.target.value)}>
            <option value="">No division</option>
            {divisions.map((g) => {
              const range = formatAgeRange(g);
              return (
                <option key={g.id} value={g.id}>
                  {range ? `${g.name} (${range})` : g.name}
                </option>
              );
            })}
          </Select>
        </Field>
      </div>
      {contestant.walkIn && (
        <Field label="Parent or guardian name" hint="From their paper registration form. Leave blank for an adult contestant.">
          <input type="hidden" name="editGuardian" value="1" />
          <Input name="guardianName" maxLength={100} autoComplete="off" defaultValue={contestant.guardianName ?? ""} />
        </Field>
      )}
      {optionalEvents.length > 0 && (
        <fieldset className="grid gap-1">
          <input type="hidden" name="editEvents" value="1" />
          <legend className="text-sm font-medium text-stone-700">Additional events</legend>
          {offered.length ? (
            <div className="grid gap-x-4 sm:grid-cols-2">
              {offered.map((e) => (
                <Checkbox
                  key={e.id}
                  name="eventId"
                  value={e.id}
                  checked={eventIds.includes(e.id)}
                  onChange={(ev) =>
                    setEventIds((list) => (ev.target.checked ? [...list, e.id] : list.filter((x) => x !== e.id)))
                  }
                  label={e.name}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-stone-500">No additional events are offered in this division.</p>
          )}
          <p className="text-xs text-stone-500">
            Taking someone out of an event hides any scores already entered for it; ticking it again brings them back.
          </p>
        </fieldset>
      )}
      <div>
        <SubmitButton variant="secondary">Save</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** A date and time in the viewer's own time zone (the server's may differ). */
export function LocalTime({ value, fallback = "—" }) {
  const [text, setText] = useState(null);
  useEffect(() => {
    if (!value) return;
    const d = new Date(value);
    const sameDay = d.toDateString() === new Date().toDateString();
    setText(
      sameDay
        ? `today at ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
        : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
    );
  }, [value]);
  if (!value) return fallback;
  return <time dateTime={new Date(value).toISOString()}>{text ?? new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC"}</time>;
}
