import { tool } from "ai";
import { z } from "zod";
import {
  type CanvasKind,
  normalizeCanvasKind,
  normalizeCanvasLanguage,
  normalizeCanvasTitle,
} from "@/lib/canvas";

export type CanvasToolOutput = {
  action: "create";
  canvasId: string;
  title: string;
  content: string;
  kind: CanvasKind;
  language?: string;
};

function createCanvasId() {
  return crypto.randomUUID();
}

export const createCanvas = () =>
  tool({
    description:
      "Create a new user-visible Canvas document. Do not use this to edit an existing Canvas; use editCanvas for existing documents.",
    inputSchema: z.object({
      canvasId: z
        .string()
        .min(1)
        .max(120)
        .optional()
        .describe("Optional id for the new Canvas. Usually omit this."),
      title: z
        .string()
        .min(1)
        .max(120)
        .describe("A short title for the Canvas."),
      content: z
        .string()
        .min(1)
        .max(100_000)
        .describe(
          "The complete file content that should be written into the Canvas. For code files, provide raw code without Markdown fences."
        ),
      kind: z
        .enum(["markdown", "code"])
        .default("markdown")
        .describe(
          "Use markdown for prose/documents and code for source files."
        ),
      language: z
        .string()
        .max(40)
        .optional()
        .describe(
          "Programming or markup language for code files, such as javascript, typescript, python, json, css, html, yaml, or markdown."
        ),
    }),
    execute: ({
      canvasId,
      title,
      content,
      kind,
      language,
    }): Promise<CanvasToolOutput> => {
      const normalizedKind = normalizeCanvasKind(kind);

      return Promise.resolve({
        action: "create",
        canvasId: canvasId?.trim() || createCanvasId(),
        title: normalizeCanvasTitle(title),
        content,
        kind: normalizedKind,
        language:
          normalizedKind === "code"
            ? normalizeCanvasLanguage(language)
            : undefined,
      });
    },
  });
