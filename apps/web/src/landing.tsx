const rail = document.getElementById("rail")!;

async function renderRail() {
  const [{ createRoot }, { MapArt }] = await Promise.all([
    import("react-dom/client"),
    import("./Map"),
  ]);
  createRoot(rail).render(<MapArt />);
}

if ("IntersectionObserver" in window) {
  const preload = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      preload.disconnect();
      void renderRail();
    }
  }, { rootMargin: "800px" });
  preload.observe(rail);

  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("arrive");
        observer.unobserve(entry.target);
      }
    });
    document.querySelectorAll("h2, li, figure").forEach(element => observer.observe(element));
  }
} else {
  void renderRail();
}
