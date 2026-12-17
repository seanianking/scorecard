export const PAGEANT_STATUSES = ["SETUP", "REGISTRATION", "JUDGING", "COMPLETE"];

export const STATUS_INFO = {
  SETUP: {
    label: "Setup",
    help: "Set up divisions, bio questions, categories and any optional events. Contestants can't register yet.",
  },
  REGISTRATION: {
    label: "Registration open",
    help: "Invited contestants can register, pick their division and optional events, and edit their bio. Staff can register walk-ins on the Register tab.",
  },
  JUDGING: {
    label: "Judging",
    help: "Judges score on their tablets (scores keep saving even if the connection drops), then submit their scores once every contestant has every score. Watch their progress on the Scoring tab. Contestants can no longer edit their registration, but staff can still register walk-ins on the Register tab.",
  },
  COMPLETE: {
    label: "Complete",
    help: "Scoring is locked. Check the results, sign them off, then publish them to let contestants see their placements, scores and judges' feedback.",
  },
};

export const QUESTION_TYPES = {
  SHORT_TEXT: "Short answer",
  LONG_TEXT: "Paragraph",
};

export const INVITE_ROLES = {
  CONTESTANT: "Contestant",
  JUDGE: "Judge",
  // Read-only results staff: Scoring, Results, Print & export and the Change log (ROADMAP item 6).
  TABULATOR: "Tabulator (sees scoring and results, can't change anything)",
};

export const SESSION_COOKIE = "sc_session";
export const SESSION_TTL_DAYS = 30;
