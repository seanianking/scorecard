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
    help: "Judges score each category on their tablets, and scores keep saving even if the connection drops. Contestants can no longer edit their registration, but staff can still register walk-ins on the Register tab.",
  },
  COMPLETE: {
    label: "Complete",
    help: "Scoring is locked. Publish results to let contestants see their placements, scores and judges' feedback.",
  },
};

export const QUESTION_TYPES = {
  SHORT_TEXT: "Short answer",
  LONG_TEXT: "Paragraph",
};

export const INVITE_ROLES = {
  CONTESTANT: "Contestant",
  JUDGE: "Judge",
};

export const SESSION_COOKIE = "sc_session";
export const SESSION_TTL_DAYS = 30;
