import { z } from "zod";
import {
  getSafeAIConfig,
  readAIConfig,
  updateAIConfigFromAdmin,
  writeAIConfig,
} from "@/lib/ai/config-store";
import {
  discoverProviderModels,
  mergeDiscoveredModels,
} from "@/lib/ai/model-discovery";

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

const syncSchema = z.object({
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
  providerId: z.string(),
  providers: z.array(providerDraftSchema),
  tools: toolsDraftSchema,
});

const headers = {
  "Cache-Control": "no-store",
};

export async function PATCH(request: Request) {
  let parsed: z.infer<typeof syncSchema>;

  try {
    parsed = syncSchema.parse(await request.json());
  } catch {
    return Response.json({ error: "Invalid AI config" }, { status: 400 });
  }

  try {
    updateAIConfigFromAdmin(parsed);
    const current = readAIConfig();
    const provider = current.providers[parsed.providerId];

    if (!provider) {
      return Response.json({ error: "Unknown provider" }, { status: 404 });
    }

    const discoveredModels = await discoverProviderModels(provider);

    if (discoveredModels.length === 0) {
      return Response.json(
        { error: "No chat models returned from /models" },
        { status: 400 }
      );
    }

    const merged = mergeDiscoveredModels({
      discoveredModels,
      existingModels: current.models.items,
    });

    writeAIConfig({
      ...current,
      models: {
        default: current.models.default,
        items: merged.models,
      },
      providers: {
        ...current.providers,
        [provider.id]: provider,
      },
    });

    return Response.json(
      {
        ...getSafeAIConfig(),
        sync: {
          added: merged.added,
          providerId: provider.id,
          total: merged.total,
          updated: merged.updated,
        },
      },
      { headers }
    );
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to sync provider models",
      },
      { status: 502 }
    );
  }
}
