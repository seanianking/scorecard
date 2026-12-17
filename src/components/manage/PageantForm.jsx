"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Textarea } from "@/components/ui";
import TemplatePicker from "@/components/manage/TemplatePicker";
import { MAX_WAIVER_LENGTH } from "@/lib/consent";

// `chooseTemplate` shows the template cards (new pageants only; a template can't be changed later).
export default function PageantForm({ action, pageant, submitLabel = "Save", showSuccess = false, chooseTemplate = false }) {
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2" showSuccess={showSuccess}>
      <Field label="Pageant name" className="sm:col-span-2">
        <Input name="name" required maxLength={120} defaultValue={pageant?.name} placeholder="e.g. Miss Sunshine State 2027" />
      </Field>
      {chooseTemplate && (
        <div className="sm:col-span-2">
          <TemplatePicker />
        </div>
      )}
      <Field label="Event date" hint="Contestant ages are calculated as of this date.">
        <Input type="date" name="eventDate" defaultValue={pageant?.eventDateInput} />
      </Field>
      <Field label="Location">
        <Input name="location" maxLength={200} defaultValue={pageant?.location} placeholder="Venue, city" />
      </Field>
      <Field label="Description" className="sm:col-span-2" hint="Shown to invited contestants and judges.">
        <Textarea name="description" maxLength={2000} defaultValue={pageant?.description} />
      </Field>
      <div className="sm:col-span-2">
        <Checkbox
          name="requirePhoto"
          label="Require contestants to upload a photo before registering (helps judges identify them)"
          defaultChecked={pageant?.requirePhoto ?? true}
        />
      </div>
      <Field
        label="Registration waiver (optional)"
        className="sm:col-span-2"
        hint="If you add one, whoever registers a contestant (a parent or guardian, or an adult contestant) must agree to it. If you change it later, people who agreed to the earlier wording are asked again the next time they edit their registration."
      >
        <Textarea
          name="waiverText"
          rows={6}
          maxLength={MAX_WAIVER_LENGTH}
          defaultValue={pageant?.waiverText ?? ""}
          placeholder="Leave blank for no waiver. Have a lawyer check the wording for your state."
        />
      </Field>
      <div className="sm:col-span-2">
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}
