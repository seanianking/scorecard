"use client";

import { ActionForm, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Select } from "@/components/ui";
import { QUICK_COMMENT_MAX_LENGTH } from "@/lib/quick-comments";

const QUESTION_TYPES = { SHORT_TEXT: "Short answer", LONG_TEXT: "Paragraph" };

export function ItemControls({ moveUp, moveDown, remove, confirmText, isFirst, isLast, removeLabel = "Delete" }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {moveUp && (
        <ActionForm action={moveUp}>
          <SubmitButton variant="ghost" className="min-w-11 !px-2" disabled={isFirst}>
            <span aria-hidden="true">↑</span><span className="sr-only">Move up</span>
          </SubmitButton>
        </ActionForm>
      )}
      {moveDown && (
        <ActionForm action={moveDown}>
          <SubmitButton variant="ghost" className="min-w-11 !px-2" disabled={isLast}>
            <span aria-hidden="true">↓</span><span className="sr-only">Move down</span>
          </SubmitButton>
        </ActionForm>
      )}
      {remove && (
        <ActionForm action={remove} confirm={confirmText}>
          <SubmitButton variant="ghost" className="!px-2 text-red-700 hover:!bg-red-50 hover:!text-red-800">
            {removeLabel}
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

// ---------- Divisions ----------

function DivisionFields({ division }) {
  return (
    <>
      <Field label="Division name" className="min-w-40 flex-1">
        <Input name="name" required maxLength={80} defaultValue={division?.name} placeholder="e.g. Teen Miss" />
      </Field>
      <Field label="Min age" className="w-28">
        <Input name="minAge" type="number" inputMode="numeric" min={0} max={120} step={1} defaultValue={division?.minAge ?? ""} placeholder="Any" />
      </Field>
      <Field label="Max age" className="w-28">
        <Input name="maxAge" type="number" inputMode="numeric" min={0} max={120} step={1} defaultValue={division?.maxAge ?? ""} placeholder="Any" />
      </Field>
    </>
  );
}

export function DivisionRow({ division, update, controls }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 py-4">
      <ActionForm action={update} className="flex flex-1 flex-wrap items-end gap-3" showSuccess>
        <DivisionFields division={division} />
        <SubmitButton variant="secondary">Save</SubmitButton>
      </ActionForm>
      <ItemControls {...controls} />
    </div>
  );
}

export function AddDivision({ action }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <DivisionFields />
      <SubmitButton>Add division</SubmitButton>
    </ActionForm>
  );
}

// ---------- Questions ----------

function QuestionFields({ question }) {
  return (
    <>
      <Field label="Question" className="sm:col-span-3">
        <Input name="prompt" required maxLength={500} defaultValue={question?.prompt} placeholder="e.g. What is your platform?" />
      </Field>
      <Field label="Answer type">
        <Select name="type" defaultValue={question?.type ?? "SHORT_TEXT"}>
          {Object.entries(QUESTION_TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex items-end pb-2">
        <Checkbox name="required" label="Required" defaultChecked={question?.required ?? true} />
      </div>
    </>
  );
}

export function QuestionRow({ question, update, controls }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-end">
      <ActionForm action={update} className="grid flex-1 items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_12rem_auto_auto]" showSuccess>
        <QuestionFields question={question} />
        <SubmitButton variant="secondary">Save</SubmitButton>
      </ActionForm>
      <ItemControls {...controls} />
    </div>
  );
}

export function AddQuestion({ action }) {
  return (
    <ActionForm action={action} resetOnSuccess className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_12rem_auto_auto]">
      <QuestionFields />
      <SubmitButton>Add question</SubmitButton>
    </ActionForm>
  );
}

// ---------- Quick comments ----------

export function QuickCommentRow({ comment, update, controls }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <ActionForm action={update} className="flex flex-1 flex-wrap items-center gap-3" showSuccess>
        <Input name="text" required maxLength={QUICK_COMMENT_MAX_LENGTH} defaultValue={comment.text} aria-label="Comment" className="min-w-48 flex-1" />
        <SubmitButton variant="secondary">Save</SubmitButton>
      </ActionForm>
      <ItemControls {...controls} />
    </div>
  );
}

export function AddQuickComment({ action }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <Field label="Comment" className="min-w-48 flex-1">
        <Input name="text" required maxLength={QUICK_COMMENT_MAX_LENGTH} placeholder="e.g. Great energy on stage!" />
      </Field>
      <SubmitButton>Add comment</SubmitButton>
    </ActionForm>
  );
}

export function AddSuggestedQuickComments({ action }) {
  return (
    <ActionForm action={action} showSuccess>
      <SubmitButton variant="secondary">Add suggested comments</SubmitButton>
    </ActionForm>
  );
}
