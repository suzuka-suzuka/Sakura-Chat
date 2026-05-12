import { tool } from "ai";
import { z } from "zod";
import {
  type CanvasKind,
  normalizeCanvasKind,
  normalizeCanvasLanguage,
  normalizeCanvasTitle,
} from "@/lib/canvas";
import {
  applyCanvasEditOperations,
  type CanvasEditOperation,
} from "@/lib/canvas-edit";

type CanvasContextDocument = {
  content: string;
  id: string;
  kind?: CanvasKind;
  language?: string;
  title: string;
};

export type EditCanvasToolOutput = {
  action: "update";
  appliedOperations: number;
  canvasId: string;
  content: string;
  editMode: "operations" | "rewrite";
  failedOperations: string[];
  fallbackUsed: boolean;
  kind: CanvasKind;
  language?: string;
  title: string;
};

const replaceTextOperationSchema = z.object({
  replacement: z.string().describe("The replacement text."),
  replaceAll: z
    .boolean()
    .optional()
    .describe("Replace all exact matches instead of only the first one."),
  target: z.string().min(1).describe("Exact text to replace."),
  type: z.literal("replace_text"),
});

const insertAfterOperationSchema = z.object({
  target: z.string().min(1).describe("Exact text to insert around."),
  text: z.string().min(1).describe("Text to insert."),
  type: z.literal("insert_after"),
});

const insertBeforeOperationSchema = z.object({
  target: z.string().min(1).describe("Exact text to insert around."),
  text: z.string().min(1).describe("Text to insert."),
  type: z.literal("insert_before"),
});

const rewriteSelectionOperationSchema = z.object({
  replacement: z.string().describe("Replacement text for the selected text."),
  selection: z.string().min(1).describe("Exact selected text to rewrite."),
  type: z.literal("rewrite_selection"),
});

const appendOperationSchema = z.object({
  text: z.string().min(1).describe("Text to append to the document."),
  type: z.literal("append"),
});

const updateTableCellOperationSchema = z.object({
  columnIndex: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Zero-based column index."),
  columnName: z
    .string()
    .optional()
    .describe("Header text of the target column."),
  rowIndex: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Zero-based data row index, excluding the header row."),
  rowLabel: z
    .string()
    .optional()
    .describe("Text in the first cell of the target row."),
  type: z.literal("update_table_cell"),
  value: z.string().describe("New cell value."),
});

const editOperationSchema = z.discriminatedUnion("type", [
  replaceTextOperationSchema,
  insertAfterOperationSchema,
  insertBeforeOperationSchema,
  rewriteSelectionOperationSchema,
  appendOperationSchema,
  updateTableCellOperationSchema,
]);

function createCanvasId() {
  return crypto.randomUUID();
}

export const editCanvas = ({
  activeCanvasId,
  canvases,
}: {
  activeCanvasId?: string;
  canvases?: CanvasContextDocument[];
}) =>
  tool({
    description:
      "Edit an existing Canvas document. Prefer structured operations for small targeted edits. Use fallbackContent for broad rewrites or when exact targets may fail.",
    inputSchema: z.object({
      canvasId: z
        .string()
        .min(1)
        .max(120)
        .optional()
        .describe(
          "The existing Canvas id to edit. Omit to edit the active Canvas."
        ),
      fallbackContent: z
        .string()
        .max(100_000)
        .optional()
        .describe(
          "Complete rewritten file content. Use this for large edits or as fallback if operations fail. For code files, provide raw code without Markdown fences."
        ),
      kind: z
        .enum(["markdown", "code"])
        .optional()
        .describe(
          "Optional updated Canvas kind. Omit to preserve the existing kind."
        ),
      language: z
        .string()
        .max(40)
        .optional()
        .describe(
          "Optional updated language for code files, such as javascript, typescript, python, json, css, html, yaml, or markdown."
        ),
      operations: z
        .array(editOperationSchema)
        .default([])
        .describe("Structured local edit operations to apply first."),
      title: z
        .string()
        .min(1)
        .max(120)
        .optional()
        .describe("Optional updated title for the Canvas."),
    }),
    execute: ({
      canvasId,
      fallbackContent,
      kind,
      language,
      operations,
      title,
    }): Promise<EditCanvasToolOutput> => {
      const targetCanvasId =
        canvasId?.trim() ||
        activeCanvasId ||
        canvases?.[0]?.id ||
        createCanvasId();
      const targetCanvas = canvases?.find(
        (canvas) => canvas.id === targetCanvasId
      );
      const currentContent = targetCanvas?.content ?? "";
      const normalizedKind = normalizeCanvasKind(kind ?? targetCanvas?.kind);
      const normalizedLanguage =
        normalizedKind === "code"
          ? normalizeCanvasLanguage(language ?? targetCanvas?.language)
          : undefined;
      const normalizedTitle = normalizeCanvasTitle(
        title ?? targetCanvas?.title ?? "Canvas"
      );
      const operationResult = applyCanvasEditOperations(
        currentContent,
        operations as CanvasEditOperation[]
      );
      const shouldUseFallback =
        Boolean(fallbackContent) &&
        (operations.length === 0 ||
          operationResult.failedOperations.length > 0);
      const nextContent = shouldUseFallback
        ? (fallbackContent ?? currentContent)
        : operationResult.content;

      return Promise.resolve({
        action: "update",
        appliedOperations: shouldUseFallback ? 0 : operationResult.appliedCount,
        canvasId: targetCanvasId,
        content: nextContent,
        editMode: shouldUseFallback ? "rewrite" : "operations",
        failedOperations: shouldUseFallback
          ? []
          : operationResult.failedOperations,
        fallbackUsed: shouldUseFallback,
        kind: normalizedKind,
        language: normalizedLanguage,
        title: normalizedTitle,
      });
    },
  });
