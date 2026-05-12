import type { UIMessage } from "ai";
import { z } from "zod";
import type { ArtifactKind } from "@/components/chat/artifact";
import type { CanvasKind } from "@/lib/canvas";
import type { Suggestion } from "./db/schema";

export const messageMetadataSchema = z.object({
  createdAt: z.string(),
});

export type MessageMetadata = z.infer<typeof messageMetadataSchema>;

export type ChatTools = {
  createCanvas: {
    input: {
      canvasId?: string;
      title: string;
      content: string;
      kind?: CanvasKind;
      language?: string;
    };
    output: {
      action: "create";
      canvasId: string;
      title: string;
      content: string;
      kind: CanvasKind;
      language?: string;
    };
  };
  editCanvas: {
    input: {
      canvasId?: string;
      fallbackContent?: string;
      kind?: CanvasKind;
      language?: string;
      operations?: Array<
        | {
            replacement: string;
            replaceAll?: boolean;
            target: string;
            type: "replace_text";
          }
        | {
            target: string;
            text: string;
            type: "insert_after" | "insert_before";
          }
        | {
            replacement: string;
            selection: string;
            type: "rewrite_selection";
          }
        | {
            text: string;
            type: "append";
          }
        | {
            columnIndex?: number;
            columnName?: string;
            rowIndex?: number;
            rowLabel?: string;
            type: "update_table_cell";
            value: string;
          }
      >;
      title?: string;
    };
    output: {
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
  };
  webSearch: {
    input: {
      query: string;
    };
    output: {
      answer?: string;
      noResults: boolean;
      query: string;
      results: Array<{
        content: string;
        score: number;
        title: string;
        url: string;
      }>;
    };
  };
};

export type CustomUIDataTypes = {
  textDelta: string;
  imageDelta: string;
  sheetDelta: string;
  codeDelta: string;
  suggestion: Suggestion;
  appendMessage: string;
  id: string;
  title: string;
  kind: ArtifactKind;
  clear: null;
  finish: null;
  "chat-title": string;
};

export type ChatMessage = UIMessage<
  MessageMetadata,
  CustomUIDataTypes,
  ChatTools
>;

export type Attachment = {
  name: string;
  url: string;
  contentType: string;
};
