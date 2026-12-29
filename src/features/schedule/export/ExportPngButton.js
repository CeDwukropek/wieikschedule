import { toPng } from "html-to-image";

// usuwa ogonki i zamienia spacje/znaki na podkreślenia
const sanitizeFileName = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // bez diakrytyków
    .replace(/[^a-zA-Z0-9._-]+/g, "_") // tylko bezpieczne znaki
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

// generuje nazwę pliku na podstawie widoku i zakresu
export function pngFileName({ viewMode, viewedWeekRange, selection, combinedOptions = [] }) {
  if (viewMode === "week") {
    const range = viewedWeekRange || "Tydzień";
    return sanitizeFileName(`Tydzień_${range.replaceAll(" ", "")}`) + ".png";
  }
  // dla dnia: "Poniedziałek_06.10"
  const sel = combinedOptions.find((o) => o.value === selection);
  return sanitizeFileName(sel ? `${sel.label}_${sel.date}` : "Dzień") + ".png";
}

// Saves the shown plan (the node of the week or day grid) as a PNG file.
export async function exportPlanPng(node, filename) {
  if (!node) return;
  // (opcjonalnie) poczekaj na fonty, żeby tekst się nie „przesunął”
  if (document.fonts?.ready) await document.fonts.ready;
  // Today's marks and faded past classes are hints on screen, not part of the exported plan.
  node.classList.add("is-exporting");
  let dataUrl;
  try {
    dataUrl = await toPng(node, {
      pixelRatio: 2, // wyraźniejszy eksport
      backgroundColor: "#000", // wymuszamy czarne, pełne tło (bez przezroczystości)
      cacheBust: true,
      // Faded cancelled/moved-from tiles and the current-time line are left out.
      filter: node => !node.dataset?.ghost && !node.dataset?.now,
    });
  } finally {
    node.classList.remove("is-exporting");
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.click();
}
