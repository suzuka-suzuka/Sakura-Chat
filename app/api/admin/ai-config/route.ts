import { z } from "zod";
import {
  getSafeAIConfig,
  updateAIConfigFromAdmin,
} from "@/lib/ai/config-store";

const modelSettingSchema = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  gatewayOrder: z
    .array(z.string())
    .nullish()
    .transform((value) => value ?? undefined),
  reasoningEffort: z
    .enum(["none", "minimal", "low", "medium", "high"])
    .nullish()
    .transform((value) => value ?? undefined),
});

const providerDraftSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  baseUrl: z.string(),
  apiKey: z.string().optional(),
  keyPreview: z.string().optional(),
});

const webSearchToolDraftSchema = z
  .object({
    enabled: z.boolean().optional(),
    maxResults: z.number().int().min(1).max(20).optional(),
    searchDepth: z.enum(["basic", "advanced", "fast", "ultra-fast"]).optional(),
    includeAnswer: z.boolean().optional(),
    includeFavicon: z.boolean().optional(),
    includeImages: z.boolean().optional(),
    includeRawContent: z.enum(["false", "markdown", "text"]).optional(),
    apiKey: z.string().optional(),
    keyPreview: z.string().optional(),
  })
  .optional();

const toolsDraftSchema = z
  .object({
    webSearch: webSearchToolDraftSchema,
  })
  .optional();

const patchSchema = z.object({
  runtime: z.object({
    mockAI: z.boolean(),
    provider: z.enum([
      "gateway",
      "openai",
      "gemini",
      "google",
      "openrouter",
      "auto",
    ]),
  }),
  defaultModelId: z.string(),
  models: z.array(modelSettingSchema),
  providers: z.array(providerDraftSchema),
  tools: toolsDraftSchema,
});

const headers = {
  "Cache-Control": "no-store",
};

export function GET() {
  return Response.json(getSafeAIConfig(), { headers });
}

export async function PATCH(request: Request) {
  let parsed: z.infer<typeof patchSchema>;

  try {
    parsed = patchSchema.parse(await request.json());
  } catch {
    return Response.json({ error: "Invalid AI config" }, { status: 400 });
  }

  updateAIConfigFromAdmin(parsed);

  return Response.json(getSafeAIConfig(), { headers });
}
