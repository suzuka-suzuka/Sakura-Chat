"use client";

import MarkdownIt from "markdown-it";
import {
  defaultMarkdownParser,
  defaultMarkdownSerializer,
  MarkdownParser,
  MarkdownSerializer,
} from "prosemirror-markdown";
import type { Node } from "prosemirror-model";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";

import { documentSchema } from "./schema";
import type { UISuggestion } from "./suggestions";

const markdownParser = new MarkdownParser(
  documentSchema,
  MarkdownIt("default", { html: false }).enable("table"),
  {
    ...defaultMarkdownParser.tokens,
    table: { block: "table" },
    tbody: { ignore: true },
    td: { block: "table_cell" },
    th: { block: "table_header" },
    thead: { ignore: true },
    tr: { block: "table_row" },
  }
);

function serializeTableCell(cell: Node) {
  const paragraph = documentSchema.nodes.paragraph.create(null, cell.content);

  return defaultMarkdownSerializer
    .serialize(paragraph)
    .trim()
    .replace(/\n+/g, " ")
    .replace(/\|/g, "\\|");
}

function serializeTableRow(row: Node) {
  const cells: string[] = [];

  for (let index = 0; index < row.childCount; index++) {
    const cell = row.child(index);
    cells.push(serializeTableCell(cell));
  }

  return `| ${cells.join(" | ")} |`;
}

const markdownSerializer = new MarkdownSerializer(
  {
    ...defaultMarkdownSerializer.nodes,
    table(state, node) {
      const rows: Node[] = [];
      for (let index = 0; index < node.childCount; index++) {
        const row = node.child(index);
        rows.push(row);
      }

      if (rows.length === 0) {
        return;
      }

      const headerRow = rows[0];
      const separator = `| ${Array.from(
        { length: headerRow.childCount },
        () => "---"
      ).join(" | ")} |`;
      const bodyRows = rows.slice(1).map(serializeTableRow);

      state.write(
        [serializeTableRow(headerRow), separator, ...bodyRows].join("\n")
      );
      state.closeBlock(node);
    },
  },
  defaultMarkdownSerializer.marks
);

export const buildDocumentFromContent = (content: string) => {
  return markdownParser.parse(content || "");
};

export const buildContentFromDocument = (document: Node) => {
  return markdownSerializer.serialize(document);
};

export const createDecorations = (
  suggestions: UISuggestion[],
  _view: EditorView
) => {
  const decorations: Decoration[] = [];

  for (const suggestion of suggestions) {
    decorations.push(
      Decoration.inline(
        suggestion.selectionStart,
        suggestion.selectionEnd,
        {
          class: "suggestion-highlight",
          "data-suggestion-id": suggestion.id,
        },
        {
          suggestionId: suggestion.id,
          type: "highlight",
        }
      )
    );
  }

  return DecorationSet.create(_view.state.doc, decorations);
};
