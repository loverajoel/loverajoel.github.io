import { bioPrompts } from "./bio-prompts.mjs";
import { enablePostTooltips } from "./home-tooltips.mjs";

const bio = document.querySelector("#homepage-bio");
const controls = document.querySelector("#bio-controls");
const regenerate = document.querySelector("#redo-bio");
const initialBio = [...bio.childNodes];
const links = [...bio.querySelectorAll("a[href]")];
const linkTargets = new Map(links.map((link) => [
  link.textContent.includes("Zurich") ? "Zurich, Switzerland" : link.textContent.trim(),
  link.href,
]));
let variant = Math.floor(Math.random() * bioPrompts.length);
let worker;

function renderBio(text) {
  const paragraph = document.createElement("p");
  for (const part of text.split(/(Digital Asset|Zurich, Switzerland)/g)) {
    const destination = linkTargets.get(part);
    if (destination) {
      const link = document.createElement("a");
      link.href = destination;
      link.textContent = part;
      paragraph.append(link);
    } else {
      paragraph.append(part);
    }
  }
  bio.replaceChildren(paragraph);
}

function restoreBio() {
  bio.replaceChildren(...initialBio);
  controls.hidden = true;
}

try {
  worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
  enablePostTooltips(worker);
  worker.addEventListener("message", ({ data }) => {
    if (data.type === "bio") {
      renderBio(data.bio);
      controls.hidden = false;
      regenerate.disabled = false;
    } else if (data.type === "bio-error") {
      restoreBio();
    }
  });
  worker.addEventListener("error", restoreBio);
  regenerate.addEventListener("click", () => {
    regenerate.disabled = true;
    variant = (variant + 1) % bioPrompts.length;
    worker.postMessage({ type: "bio", variant });
  });
  worker.postMessage({ type: "bio", variant });
} catch {
  restoreBio();
}
