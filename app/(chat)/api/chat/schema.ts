import { z } from "zod";

const textPartSchema = z.object({
  type: z.enum(["text"]),
  text: z.string().min(1).max(2000),
});

const filePartSchema = z.object({
  type: z.enum(["file"]),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  name: z.string().min(1).max(100),
  url: z.string().url(),
});

const partSchema = z.union([textPartSchema, filePartSchema]);

const userMessageSchema = z.object({
  id: z.string().uuid(),
  role: z.enum(["user"]),
  parts: z.array(partSchema),
});

const canvasDocumentSchema = z.object({
  content: z.string().max(10_000),
  id: z.string().min(1).max(120),
  isActive: z.boolean().optional(),
  kind: z.enum(["markdown", "code"]).default("markdown"),
  language: z.string().max(40).optional(),
  title: z.string().max(120),
});

const canvasSchema = z.object({
  activeCanvasId: z.string().max(120).optional(),
  canvases: z.array(canvasDocumentSchema).max(12).optional(),
  content: z.string().max(20_000).optional(),
  enabled: z.boolean().default(false),
  kind: z.enum(["markdown", "code"]).optional(),
  language: z.string().max(40).optional(),
  selectedText: z.string().max(5000).optional(),
  title: z.string().max(120).optional(),
});

const webSearchSchema = z.object({
  enabled: z.boolean().default(false),
});

export const postRequestBodySchema = z.object({
  canvas: canvasSchema.optional(),
  id: z.string().uuid(),
  message: userMessageSchema,
  selectedChatModel: z.string(),
  selectedVisibilityType: z.enum(["public", "private"]),
  webSearch: webSearchSchema.optional(),
});

export type PostRequestBody = z.infer<typeof postRequestBodySchema>;
