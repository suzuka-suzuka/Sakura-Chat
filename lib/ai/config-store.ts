import "server-only";

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse, stringify } from "yaml";
import { z } from "zod";
import type { ChatModel } from "./models";

const CONFIG_PATH = path.join(process.cwd(), "config", "ai.yaml");
const MASKED_SECRET = "****************";

export type AIProviderMode =
  | "gateway"
  | "openai"
  | "gemini"
  | "google"
  | "openrouter"
  | "auto";

export type ProviderConfig = {
  id: string;
  name: string;
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
};

export type RuntimeConfig = {
  mockAI: boolean;
  provider: AIProviderMode;
};

export type ModelSetting = ChatModel & {
  enabled: boolean;
};

export type WebSearchToolConfig = {
  enabled: boolean;
  apiKey: string;
  maxResults: number;
  searchDepth: "basic" | "advanced" | "fast" | "ultra-fast";
  includeAnswer: boolean;
  includeFavicon: boolean;
  includeImages: boolean;
  includeRawContent: "false" | "markdown" | "text";
};

export type ToolsConfig = {
  webSearch: WebSearchToolConfig;
};

export type AIConfig = {
  runtime: RuntimeConfig;
  models: {
    default: string;
    items: ModelSetting[];
  };
  providers: Record<string, ProviderConfig>;
  tools: ToolsConfig;
};

export type SafeProviderConfig = Omit<ProviderConfig, "apiKey"> & {
  configured: boolean;
  keyPreview: string;
};

export type SafeWebSearchToolConfig = Omit<WebSearchToolConfig, "apiKey"> & {
  configured: boolean;
  keyPreview: string;
};

export type SafeToolsConfig = {
  webSearch: SafeWebSearchToolConfig;
};

export type SafeAIConfig = Omit<AIConfig, "providers" | "tools"> & {
  providers: Record<string, SafeProviderConfig>;
  tools: SafeToolsConfig;
};

const providerSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean().default(false),
  apiKey: z.string().default(""),
  baseUrl: z.string().default(""),
});

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  provider: z.string(),
  description: z.string(),
  enabled: z.boolean().default(true),
  gatewayOrder: z.array(z.string()).optional(),
  reasoningEffort: z
    .enum(["none", "minimal", "low", "medium", "high"])
    .optional(),
});

const webSearchToolSchema = z.object({
  enabled: z.boolean().default(true),
  apiKey: z.string().default(""),
  maxResults: z.number().int().min(1).max(20).default(10),
  searchDepth: z
    .enum(["basic", "advanced", "fast", "ultra-fast"])
    .default("advanced"),
  includeAnswer: z.boolean().default(true),
  includeFavicon: z.boolean().default(false),
  includeImages: z.boolean().default(false),
  includeRawContent: z.enum(["false", "markdown", "text"]).default("markdown"),
});

const webSearchDefault = {
  enabled: true,
  apiKey: "",
  maxResults: 10,
  searchDepth: "advanced" as const,
  includeAnswer: true,
  includeFavicon: false,
  includeImages: false,
  includeRawContent: "markdown" as const,
};

const toolsSchema = z
  .object({
    webSearch: webSearchToolSchema.default(webSearchDefault),
  })
  .default({ webSearch: webSearchDefault });

const aiConfigSchema = z.object({
  runtime: z
    .object({
      mockAI: z.boolean().default(true),
      provider: z
        .enum(["gateway", "openai", "gemini", "google", "openrouter", "auto"])
        .default("gateway"),
    })
    .default({ mockAI: true, provider: "gateway" }),
  models: z
    .object({
      default: z.string().default(""),
      items: z.array(modelSchema).default([]),
    })
    .default({ default: "", items: [] }),
  providers: z.record(providerSchema).default({}),
  tools: toolsSchema,
});

const defaultProviders: Record<string, ProviderConfig> = {
  gateway: {
    id: "gateway",
    name: "Vercel AI Gateway",
    enabled: true,
    apiKey: "",
    baseUrl: "https://ai-gateway.vercel.sh/v3/ai",
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    enabled: false,
    apiKey: "",
    baseUrl: "https://api.openai.com/v1",
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    enabled: false,
    apiKey: "",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    enabled: false,
    apiKey: "",
    baseUrl: "https://openrouter.ai/api/v1",
  },
};

function defaultTools(): ToolsConfig {
  return {
    webSearch: { ...webSearchDefault },
  };
}

function defaultConfig(): AIConfig {
  return {
    runtime: {
      mockAI: true,
      provider: "gateway",
    },
    models: {
      default: "",
      items: [],
    },
    providers: Object.fromEntries(
      Object.entries(defaultProviders).map(([id, provider]) => [
        id,
        { ...provider },
      ])
    ),
    tools: defaultTools(),
  };
}

function ensureConfigFile() {
  if (existsSync(CONFIG_PATH)) {
    return;
  }

  mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, stringify(defaultConfig()), "utf8");
}

function mergeModels(items: ModelSetting[]) {
  const knownIds = new Set<string>();
  const sanitized: ModelSetting[] = [];

  for (const model of items) {
    if (knownIds.has(model.id)) {
      continue;
    }

    knownIds.add(model.id);
    sanitized.push({
      ...model,
      enabled: Boolean(model.enabled),
    });
  }

  return sanitized;
}

function normalizeConfig(config: AIConfig): AIConfig {
  const models = mergeModels(config.models.items);
  const enabledModels = models.filter((model) => model.enabled);
  let defaultModelId = config.models.default || "";

  if (!enabledModels.some((model) => model.id === defaultModelId)) {
    defaultModelId = enabledModels[0]?.id ?? "";
  }

  const providers = Object.fromEntries(
    Object.entries({ ...defaultProviders, ...config.providers }).map(
      ([id, provider]) => [
        id,
        { ...(defaultProviders[id] ?? {}), ...provider, id },
      ]
    )
  );

  const fallbackTools = defaultTools();
  const tools: ToolsConfig = {
    webSearch: {
      ...fallbackTools.webSearch,
      ...(config.tools?.webSearch ?? {}),
    },
  };

  return {
    ...config,
    models: {
      default: defaultModelId,
      items: models,
    },
    providers,
    tools,
  };
}

export function readAIConfig(): AIConfig {
  ensureConfigFile();

  try {
    const raw = readFileSync(CONFIG_PATH, "utf8");
    const parsed = aiConfigSchema.parse(parse(raw) ?? {}) as AIConfig;
    return normalizeConfig(parsed);
  } catch {
    return defaultConfig();
  }
}

export function writeAIConfig(nextConfig: AIConfig) {
  const normalized = normalizeConfig(nextConfig);
  mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  writeFileSync(CONFIG_PATH, stringify(normalized), "utf8");
  return normalized;
}

export function getSafeAIConfig(): SafeAIConfig {
  const config = readAIConfig();
  const providers = Object.fromEntries(
    Object.entries(config.providers).map(([id, provider]) => {
      const { apiKey: _apiKey, ...safeProvider } = provider;

      return [
        id,
        {
          ...safeProvider,
          configured: Boolean(provider.apiKey),
          keyPreview: provider.apiKey ? MASKED_SECRET : "",
        },
      ];
    })
  ) as Record<string, SafeProviderConfig>;

  const { apiKey: webSearchApiKey, ...safeWebSearch } = config.tools.webSearch;
  const tools: SafeToolsConfig = {
    webSearch: {
      ...safeWebSearch,
      configured: Boolean(webSearchApiKey),
      keyPreview: webSearchApiKey ? MASKED_SECRET : "",
    },
  };

  return {
    ...config,
    providers,
    tools,
  };
}

export function getWebSearchToolConfig(): WebSearchToolConfig {
  return readAIConfig().tools.webSearch;
}

export function updateAIConfigFromAdmin(input: {
  runtime: RuntimeConfig;
  defaultModelId: string;
  models: ModelSetting[];
  providers: Array<
    Omit<SafeProviderConfig, "configured" | "keyPreview"> & {
      apiKey?: string;
      keyPreview?: string;
    }
  >;
  tools?: {
    webSearch?: Partial<Omit<WebSearchToolConfig, "apiKey">> & {
      apiKey?: string;
      keyPreview?: string;
    };
  };
}) {
  const current = readAIConfig();
  const providers = { ...current.providers };

  for (const providerDraft of input.providers) {
    const {
      apiKey: draftApiKey,
      keyPreview: draftKeyPreview,
      ...providerPatch
    } = providerDraft;
    const currentProvider = providers[providerDraft.id] ?? {
      ...defaultProviders[providerDraft.id],
      id: providerDraft.id,
      name: providerDraft.name,
      enabled: providerDraft.enabled,
      apiKey: "",
      baseUrl: providerDraft.baseUrl,
    };
    const incomingApiKey = draftApiKey ?? draftKeyPreview;
    const nextApiKey =
      incomingApiKey === undefined || incomingApiKey === MASKED_SECRET
        ? currentProvider.apiKey
        : incomingApiKey;

    providers[providerDraft.id] = {
      ...currentProvider,
      ...providerPatch,
      apiKey: nextApiKey,
    };
  }

  const currentWebSearch = current.tools.webSearch;
  const webSearchDraft = input.tools?.webSearch ?? {};
  const incomingWebSearchKey =
    webSearchDraft.apiKey ?? webSearchDraft.keyPreview;
  const nextWebSearchKey =
    incomingWebSearchKey === undefined || incomingWebSearchKey === MASKED_SECRET
      ? currentWebSearch.apiKey
      : incomingWebSearchKey;

  const tools: ToolsConfig = {
    webSearch: {
      ...currentWebSearch,
      ...(webSearchDraft.enabled !== undefined && {
        enabled: webSearchDraft.enabled,
      }),
      ...(webSearchDraft.maxResults !== undefined && {
        maxResults: webSearchDraft.maxResults,
      }),
      ...(webSearchDraft.searchDepth !== undefined && {
        searchDepth: webSearchDraft.searchDepth,
      }),
      ...(webSearchDraft.includeAnswer !== undefined && {
        includeAnswer: webSearchDraft.includeAnswer,
      }),
      ...(webSearchDraft.includeFavicon !== undefined && {
        includeFavicon: webSearchDraft.includeFavicon,
      }),
      ...(webSearchDraft.includeImages !== undefined && {
        includeImages: webSearchDraft.includeImages,
      }),
      ...(webSearchDraft.includeRawContent !== undefined && {
        includeRawContent: webSearchDraft.includeRawContent,
      }),
      apiKey: nextWebSearchKey,
    },
  };

  return writeAIConfig({
    runtime: input.runtime,
    models: {
      default: input.defaultModelId,
      items: input.models,
    },
    providers,
    tools,
  });
}

export function getConfigPath() {
  return CONFIG_PATH;
}
