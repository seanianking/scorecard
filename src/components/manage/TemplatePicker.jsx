import { TEMPLATE_ORDER, TEMPLATES } from "@/lib/templates";

/**
 * Radio cards for choosing what a new pageant starts with. The whole card is the label, so
 * tapping anywhere on it picks the template.
 */
export default function TemplatePicker({ name = "template", defaultValue = "NATURAL" }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-stone-700">Start from a template</legend>
      <p className="mb-2 text-xs text-stone-500">
        A template fills in divisions, categories, weights, checklists and canned comments. You can change all of it
        afterwards.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {TEMPLATE_ORDER.map((key) => (
          <label
            key={key}
            className="flex min-h-11 cursor-pointer gap-3 rounded-lg border-2 border-stone-200 bg-white p-4 transition-colors hover:border-plum-300 has-[:checked]:border-plum-600 has-[:checked]:bg-plum-50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-plum-200"
          >
            <input
              type="radio"
              name={name}
              value={key}
              defaultChecked={key === defaultValue}
              required
              className="mt-0.5 h-5 w-5 flex-none accent-plum-700"
            />
            <span className="flex flex-col gap-1">
              <span className="text-base font-semibold text-stone-900">{TEMPLATES[key].label}</span>
              <span className="text-sm text-stone-600">{TEMPLATES[key].description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
