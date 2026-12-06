import type { PointerEvent } from "react";

// Scale the rotation to each card so small controls and large cards respond equally.
export function tiltCard(event: PointerEvent<HTMLElement>) {
  if (
    event.pointerType !== "mouse" ||
    document.documentElement.classList.contains("reduce") ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const card = (event.target as HTMLElement).closest<HTMLElement>(
    ".stat-card,.course-card,.companion-promo",
  );
  if (!card) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty(
    "--tilt-x",
    ((0.5 - (event.clientY - rect.top) / rect.height) * 5).toFixed(2) + "deg",
  );
  card.style.setProperty(
    "--tilt-y",
    (((event.clientX - rect.left) / rect.width - 0.5) * 6).toFixed(2) + "deg",
  );
}
