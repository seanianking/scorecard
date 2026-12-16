// Pageant templates: starting points a director edits afterwards.
//
// Content is copied word for word from the old-scorecard prototype (src/data/templates.ts).
// The Natural template is the original All American Girl comment sheet; the other weights and
// comments are placeholders, not any organization's official scoring.

import { DEFAULT_SCALE } from "./scales.js";
import { DEFAULT_QUICK_COMMENTS } from "./quick-comments.js";

const MISS_DIVISIONS = [
  "Baby Miss",
  "Tiny Miss",
  "Mini Miss",
  "Little Miss",
  "Young Miss",
  "Jr. Teen Miss",
  "Teen Miss",
  "Miss",
];

const STAGE_MARKS = ["Stopped at 1st X", "2nd X", "3rd X", "Walked through 2nd X on way to 4th X", "4th X"];

/** Keyed by the value stored in Pageant.template. */
export const TEMPLATES = {
  NATURAL: {
    label: "Natural",
    description:
      "Based on the All American Girl comment sheet: Interview/Playtime, Personal Introduction, Casual Wear and Party Wear/Formal Wear, with Liberty Girl, Fun Fashion and Talent as optional events.",
    divisions: MISS_DIVISIONS,
    compulsory: [
      {
        name: "Interview/Playtime",
        weight: 25,
        comments: [
          "Great Energy",
          "Good Eye Contact/Posture",
          "Engaging Conversation/Responses",
          "Seems Nervous",
          "Bubbly Personality",
          "Poised",
        ],
      },
      {
        name: "Personal Introduction",
        weight: 25,
        checklist: ["Name", "Age", "Where from?"],
        comments: [
          "Great Energy",
          "Clear and easy to underst/Well spoken",
          "Great Speaker",
          "Work on Projection",
          "Slow down",
          "Add more personality",
        ],
      },
      {
        name: "Casual Wear",
        weight: 25,
        checklist: STAGE_MARKS,
        comments: [
          "Great Energy",
          "Good Eye Contact",
          "Loved your outfit",
          "Work on your turns",
          "Pretty feet needs work",
          "Great Modeling",
        ],
      },
      {
        name: "Party wear/Formal wear",
        weight: 25,
        checklist: STAGE_MARKS,
        comments: [
          "Great Energy/Beautiful Smile",
          "Great Modeling",
          "Stunning",
          "Work on projection/Lost Smile",
          "Pretty feet needs work",
          "Good Eye Contact",
        ],
      },
    ],
    optional: [{ name: "Liberty Girl" }, { name: "Fun Fashion" }, { name: "Talent" }],
  },
  GLITZ: {
    label: "Glitz",
    description: "Beauty/Formal Wear and Outfit of Choice, with Photogenic, Talent and Theme Wear as optional events.",
    divisions: MISS_DIVISIONS,
    compulsory: [
      {
        name: "Beauty/Formal Wear",
        weight: 50,
        comments: [
          "Beautiful smile",
          "Great facial expressions",
          "Stunning presentation",
          "Confident modeling",
          "Work on your turns",
          "Connect with the judges",
        ],
      },
      {
        name: "Outfit of Choice",
        weight: 50,
        comments: [
          "Great energy",
          "Fun routine",
          "Outfit fits the theme",
          "Great showmanship",
          "Practice routine timing",
          "Keep smiling",
        ],
      },
    ],
    optional: [
      { name: "Photogenic", comments: ["Beautiful photo", "Natural expression", "Great lighting and pose"] },
      { name: "Talent", comments: ["Great performance", "Strong stage presence", "Work on timing"] },
      { name: "Theme Wear", comments: ["Creative outfit", "Great energy", "Fits the theme"] },
    ],
  },
  SCHOLARSHIP: {
    label: "Scholarship",
    description: "Private Interview, Talent, Evening Gown and On-Stage Question, with Photogenic as an optional event.",
    divisions: ["Junior Teen", "Teen", "Miss"],
    compulsory: [
      {
        name: "Private Interview",
        weight: 30,
        comments: [
          "Confident and articulate",
          "Knowledgeable about current events",
          "Strong connection to social impact initiative",
          "Answers felt rehearsed",
          "Expand on your answers",
          "Great eye contact",
        ],
      },
      {
        name: "Talent",
        weight: 30,
        comments: [
          "Excellent technical skill",
          "Strong stage presence",
          "Engaging performance",
          "Polish your transitions",
          "Work on timing",
          "Piece suited you well",
        ],
      },
      {
        name: "Evening Gown",
        weight: 20,
        comments: [
          "Elegant and poised",
          "Gown fit beautifully",
          "Confident walk",
          "Work on posture",
          "Slow down",
          "Great eye contact",
        ],
      },
      {
        name: "On-Stage Question",
        weight: 20,
        comments: [
          "Clear, concise answer",
          "Answered the question asked",
          "Composed under pressure",
          "Answer wandered",
          "Speak with more conviction",
          "Great poise",
        ],
      },
    ],
    optional: [{ name: "Photogenic", comments: ["Beautiful photo", "Natural expression"] }],
  },
  BLANK: {
    label: "Blank",
    description: "Start from scratch and add your own divisions, categories and optional events.",
    divisions: [],
    compulsory: [],
    optional: [],
  },
};

export const TEMPLATE_ORDER = ["NATURAL", "GLITZ", "SCHOLARSHIP", "BLANK"];

export function isTemplateKey(value) {
  return Object.hasOwn(TEMPLATES, value);
}

/** The bio question every non-blank template starts with (the prototype always asked for a bio). */
export const TEMPLATE_BIO_QUESTION = Object.freeze({ prompt: "Bio", type: "LONG_TEXT", required: false });

/** Name of the single score criterion a new category gets. */
export const DEFAULT_CRITERION_NAME = "Score";

function categoryPlan(kind, def, index, scale) {
  return {
    name: def.name,
    kind,
    weight: kind === "COMPULSORY" ? (def.weight ?? 0) : 0,
    allAgeGroups: true,
    sortOrder: index,
    criteria: [
      { name: DEFAULT_CRITERION_NAME, minScore: scale.min, maxScore: scale.max, step: scale.step, weight: 1, sortOrder: 0 },
    ],
    checklist: (def.checklist ?? []).map((label, i) => ({ label, sortOrder: i })),
    quickComments: (def.comments ?? []).map((text, i) => ({ text, sortOrder: i })),
  };
}

/**
 * Everything a new pageant starts with, as plain rows to insert. Pure so it can be unit tested.
 * Optional events are listed after the compulsory categories, like the prototype.
 */
export function templatePlan(templateKey, scale = DEFAULT_SCALE) {
  const def = TEMPLATES[templateKey];
  if (!def) throw new Error(`Unknown template: ${templateKey}`);
  const compulsory = def.compulsory.map((c, i) => categoryPlan("COMPULSORY", c, i, scale));
  const optional = def.optional.map((c, i) => categoryPlan("OPTIONAL", c, compulsory.length + i, scale));
  return {
    defaultScale: { ...scale },
    ageGroups: def.divisions.map((name, i) => ({ name, sortOrder: i })),
    events: [...compulsory, ...optional],
    questions: templateKey === "BLANK" ? [] : [{ ...TEMPLATE_BIO_QUESTION, sortOrder: 0 }],
    // The general list judges can use in every category (the user's Nov 23 request).
    generalQuickComments: DEFAULT_QUICK_COMMENTS.map((text, i) => ({ text, sortOrder: i })),
  };
}
