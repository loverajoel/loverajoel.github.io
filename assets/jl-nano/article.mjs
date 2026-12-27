import { articlePrompts } from "./article-prompts.mjs";

const form = document.querySelector("#nano-prompt-form");
const input = document.querySelector("#nano-edit-prompt");
const regenerate = document.querySelector("#redo-nano-article");
const status = document.querySelector("#nano-article-status");
const body = document.querySelector("#nano-article-body");
input.value = articlePrompts[Math.floor(Math.random() * articlePrompts.length)];

function showCheckpoint(info) {
  document.querySelector("#nano-article-model").textContent =
    `JL-1.0 Nano · ${info.parameters.toLocaleString("en")} parameters · ${info.bytes.toLocaleString("en")} weight bytes · browser CPU`;
  document.querySelector("#nano-weights-label").textContent =
    `Question embedding, first row · first ${info.sample.length} signed 8-bit values · scale ${info.scale.toPrecision(4)}`;
  document.querySelector("#nano-weights-values").textContent = info.sample.reduce((rows, value, index) => {
    return rows + (index && index % 8 === 0 ? "\n" : "") + String(value).padStart(5);
  }, "");
  document.querySelector("#nano-weights-sample").hidden = false;
}

function setBusy(busy) {
  input.disabled = busy;
  regenerate.disabled = busy;
  body.setAttribute("aria-busy", String(busy));
}

function showOutput(paragraphs) {
  body.replaceChildren(...paragraphs.map((text) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    return paragraph;
  }));
  status.textContent = "";
  setBusy(false);
}

try {
  const worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
  let displayedVariant = -1;
  let requestedVariant = -1;

  function generate() {
    const prompt = input.value.trim();
    if (!prompt) return;
    requestedVariant = articlePrompts.indexOf(prompt);
    if (requestedVariant >= 0 && requestedVariant === displayedVariant) {
      requestedVariant = (requestedVariant + 1) % articlePrompts.length;
      input.value = articlePrompts[requestedVariant];
    }
    setBusy(true);
    status.textContent = "JL-1.0 Nano is writing…";
    worker.postMessage(requestedVariant < 0
      ? { type: "edited-prompt", prompt }
      : { type: "article", variant: requestedVariant });
  }

  worker.addEventListener("message", ({ data }) => {
    if (data.type === "checkpoint") {
      showCheckpoint(data.info);
    } else if (data.type === "article") {
      displayedVariant = requestedVariant;
      showOutput(data.paragraphs);
    } else if (data.type === "edited-output") {
      displayedVariant = -1;
      const paragraphs = data.answer.split("|").map((part) => part.trim()).filter(Boolean);
      showOutput(paragraphs.length ? paragraphs : ["The model returned an empty answer."]);
    } else if (data.type === "article-error" || data.type === "edited-error") {
      status.textContent = "The model couldn’t finish the response.";
      setBusy(false);
    }
  });
  worker.addEventListener("error", () => {
    status.textContent = "The model couldn’t start in this browser.";
    body.removeAttribute("aria-busy");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!regenerate.disabled) generate();
  });
  worker.postMessage({ type: "checkpoint" });
  generate();
} catch {
  status.textContent = "The model couldn’t start in this browser.";
}
