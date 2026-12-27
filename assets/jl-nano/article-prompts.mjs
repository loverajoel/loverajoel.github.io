export const articlePrompts = [
  "Write the technical story of JL-1.0 Nano as a first-person post about training a model that runs in the browser.",
  "Write a dispatch from the browser describing why I built JL-1.0 Nano and how this page writes itself locally.",
];

export function articleParagraphs(answer) {
  const paragraphs = answer.split("|").map((paragraph) => paragraph.trim()).filter(Boolean);
  const topics = [/JL-1\.0 Nano/i, /trained.*from scratch/i, /next token/i, /browser/i,
    /JavaScript worker/i, /weights/i, /model API/i, /bio/i, /hover (?:previews|over)/i];
  return paragraphs.length === 4 && answer.endsWith(".") && topics.every((topic) => topic.test(answer))
    ? paragraphs : null;
}
