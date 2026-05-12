export const DEFAULT_CANVAS_TITLE = "未命名画布";

export type CanvasKind = "markdown" | "code";

export const DEFAULT_CANVAS_KIND: CanvasKind = "markdown";

export function normalizeCanvasTitle(title: unknown) {
  if (typeof title !== "string") {
    return DEFAULT_CANVAS_TITLE;
  }

  const normalizedTitle = title
    .trim()
    .replace(/\.(md|markdown)$/i, "")
    .trim();
  return normalizedTitle || DEFAULT_CANVAS_TITLE;
}

export function normalizeCanvasKind(kind: unknown): CanvasKind {
  return kind === "code" ? "code" : DEFAULT_CANVAS_KIND;
}

export function normalizeCanvasLanguage(language: unknown) {
  if (typeof language !== "string") {
    return undefined;
  }

  const normalizedLanguage = language.trim().toLowerCase();
  if (!normalizedLanguage) {
    return undefined;
  }

  const aliases: Record<string, string> = {
    js: "javascript",
    jsx: "javascript",
    md: "markdown",
    py: "python",
    ts: "typescript",
    tsx: "typescript",
    yml: "yaml",
  };

  return aliases[normalizedLanguage] ?? normalizedLanguage;
}
