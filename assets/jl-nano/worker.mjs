import { createModel } from "./model.mjs";
import { bioPrompts, isCompleteBio } from "./bio-prompts.mjs";
import { postPreview } from "./post-prompts.mjs";
import { articleParagraphs, articlePrompts } from "./article-prompts.mjs";

async function loadAsset(file, parse) {
  const response = await fetch(new URL(`./checkpoint/${file}`, import.meta.url));
  if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status})`);
  return response[parse]();
}

const assets = Promise.all([
  loadAsset("model.json", "json"),
  loadAsset("weights.bin", "arrayBuffer"),
]);
const model = assets.then(([metadata, weights]) => createModel(metadata, weights));
model.catch(() => {});

function complete(inference, prompt) {
  let answer = "";
  for (const partial of inference.generate(prompt)) answer = partial;
  return answer;
}

self.addEventListener("message", async ({ data }) => {
  if (data.type === "checkpoint") {
    try {
      const [metadata, weights] = await assets;
      const [offset, rows, columns] = metadata.tensors.question;
      self.postMessage({ type: "checkpoint", info: {
        parameters: metadata.parameters,
        bytes: weights.byteLength,
        sample: [...new Int8Array(weights, offset + rows * 4, Math.min(32, columns))],
        scale: new DataView(weights).getFloat32(offset, true),
      } });
    } catch {
      // The article page can still show the static download links.
    }
    return;
  }
  if (data.type === "article") {
    try {
      const prompt = articlePrompts[data.variant];
      if (!prompt) throw new Error("Unrecognized article prompt");
      const answer = complete(await model, prompt);
      const paragraphs = articleParagraphs(answer);
      if (!paragraphs) throw new Error("The generated article is incomplete");
      self.postMessage({ type: "article", paragraphs });
    } catch {
      self.postMessage({ type: "article-error" });
    }
    return;
  }
  if (data.type === "edited-prompt") {
    try {
      if (typeof data.prompt !== "string" || !data.prompt.trim() || data.prompt.length > 400) {
        throw new Error("Invalid prompt");
      }
      self.postMessage({ type: "edited-output", answer: complete(await model, data.prompt) });
    } catch {
      self.postMessage({ type: "edited-error" });
    }
    return;
  }
  if (data.type === "preview") {
    let summary = null;
    try {
      summary = postPreview(await model, data.id);
    } catch {
      // The tooltip handles a missing result.
    }
    self.postMessage({ type: "preview", id: data.id, summary });
    return;
  }
  try {
    const prompt = bioPrompts[data.variant];
    if (!prompt) throw new Error("Unrecognized biography prompt");
    const bio = complete(await model, prompt);
    if (!isCompleteBio(bio)) throw new Error("The generated biography is incomplete");
    self.postMessage({ type: "bio", bio });
  } catch {
    self.postMessage({ type: "bio-error" });
  }
});
