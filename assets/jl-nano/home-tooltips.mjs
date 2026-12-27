const unavailable = "The model couldn’t summarize this post.";

export function enablePostTooltips(worker) {
  const posts = new Map();
  for (const link of document.querySelectorAll(".home-list [data-post-id]")) {
    const row = link.closest("li");
    const id = link.dataset.postId;
    const tooltip = document.getElementById(link.getAttribute("aria-describedby"));
    const text = tooltip.querySelector(".post-preview-text");
    const credit = tooltip.querySelector(".post-preview-credit");
    let requested = false;
    let hovered = false;

    function show() {
      tooltip.hidden = false;
      if (!requested) {
        requested = true;
        text.textContent = "Generating preview…";
        worker.postMessage({ type: "preview", id });
      }
    }

    function hide() {
      tooltip.hidden = true;
    }

    link.addEventListener("mouseenter", () => {
      hovered = true;
      show();
    });
    row.addEventListener("mouseleave", () => {
      hovered = false;
      if (document.activeElement !== link) hide();
    });
    link.addEventListener("focus", show);
    link.addEventListener("blur", () => {
      if (!hovered) hide();
    });
    posts.set(id, { tooltip, text, credit });
  }

  worker.addEventListener("message", ({ data }) => {
    if (data.type !== "preview") return;
    const post = posts.get(data.id);
    if (!post) return;
    post.text.textContent = data.summary || unavailable;
    post.credit.hidden = !data.summary;
  });
  worker.addEventListener("error", () => {
    for (const { text, credit } of posts.values()) {
      text.textContent = unavailable;
      credit.hidden = true;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      for (const { tooltip } of posts.values()) tooltip.hidden = true;
    }
  });
}
