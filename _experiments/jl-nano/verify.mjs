import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createModel } from "../../assets/jl-nano/model.mjs";
import { articleParagraphs, articlePrompts } from "../../assets/jl-nano/article-prompts.mjs";
import { bioPrompts, isCompleteBio } from "../../assets/jl-nano/bio-prompts.mjs";
import { postIds, postPreview } from "../../assets/jl-nano/post-prompts.mjs";

const fromHere = (path) => new URL(path, import.meta.url);
const candidate = process.argv[2];
const file = (name) => candidate ? resolve(candidate, name) : fromHere("../../assets/jl-nano/checkpoint/" + name);
const metadata = JSON.parse(await readFile(file("model.json"), "utf8"));
const bytes = await readFile(file("weights.bin"));
const model = createModel(metadata, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

const generated = (prompt) => [...model.generate(prompt)].at(-1) ?? "";
const articles = articlePrompts.map((prompt) => {
  const answer = generated(prompt);
  assert(articleParagraphs(answer), `Incomplete article for: ${prompt}\n${answer}`);
  return { prompt, answer };
});
assert.equal(new Set(articles.map(({ answer }) => answer)).size, articlePrompts.length);
const bios = bioPrompts.map((prompt) => {
  const answer = generated(prompt);
  assert(isCompleteBio(answer), `Incomplete bio for: ${prompt}\n${answer}`);
  return { prompt, answer };
});
const previews = Object.fromEntries(postIds.map((id) => {
  const answer = postPreview(model, id);
  assert(answer, `Missing preview for: ${id}`);
  return [id, answer];
}));

console.log(`${articles.length} distinct articles, ${bios.length} complete bios, and ${Object.keys(previews).length} post previews.`);
