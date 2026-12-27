export const bioPrompts = [
  "Write my personal website bio in a warm first-person voice.",
  "Write my personal website bio in a direct first-person voice.",
  "Write my personal website bio in a conversational first-person voice.",
];

const coverage = {
  identity: /\bi'm joel\b/,
  builder: /\bbuilder\b|\bbuilding things\b/,
  role: /\bdirector of product\b/,
  employer: /\bdigital asset\b/,
  location: /\b(?:zurich|zürich), switzerland\b/,
  interests: /\b(?:problem solving|solving problems)\b/,
  strategy: /\bstrategy\b/,
  founders: /\bhelp(?:ing)? founders\b/,
  occasionally: /\b(?:occasionally|from time to time|every so often)\b/,
  writesForSelf: /\bwrite(?: here)?(?: mostly| mainly)? for myself\b/,
  thinksOutLoud: /\bthink out loud\b|\bshare what's on my mind\b/,
  sharesWithFriends: /\bshare\b[^.!?]*\bwith friends\b/,
};

export function missingBioFacts(answer) {
  const text = answer.toLowerCase().replaceAll("’", "'");
  return Object.entries(coverage).filter(([, pattern]) => !pattern.test(text)).map(([fact]) => fact);
}

export function isCompleteBio(answer) {
  return answer.trim().endsWith(".") && missingBioFacts(answer).length === 0;
}
