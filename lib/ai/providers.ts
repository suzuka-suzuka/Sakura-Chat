import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModelV3 } from "@ai-sdk/provider";
import {
  createGateway,
  customProvider,
  extractReasoningMiddleware,
  wrapLanguageModel,
} from "ai";
import { isTestEnvironment } from "../constants";
import type { ModelSetting } from "./config-store";
import {
  type AIConfig,
  type AIProviderMode,
  type ProviderConfig,
  readAIConfig,
} from "./config-store";
import {
  createReasoningContentFetch,
  isReasoningContentCompatibleProvider,
} from "./reasoning-compat";

const { chatModel: mockChatModel, titleModel: mockTitleModel } =
  require("./models.mock");

export const myProvider = customProvider({
  languageModels: {
    "chat-model": mockChatModel,
    "title-model": mockTitleModel,
  },
});

function normalizeProviderMode(mode: AIProviderMode) {
  return mode === "google" ? "gemini" : mode;
}

function stripProviderPrefix(modelId: string, provider: string) {
  const prefix = `${provider}/`;
  return modelId.startsWith(prefix) ? modelId.slice(prefix.length) : modelId;
}

function stripKnownProviderPrefix(modelId: string, providers: string[]) {
  return providers.reduce(
    (currentModelId, provider) => stripProviderPrefix(currentModelId, provider),
    modelId
  );
}

function resolveDirectModelId({
  defaultModelId,
  modelId,
  providers,
}: {
  defaultModelId: string;
  modelId: string;
  providers: string[];
}) {
  if (providers.some((provider) => modelId.startsWith(`${provider}/`))) {
    return stripKnownProviderPrefix(modelId, providers);
  }

  return modelId.includes("/")
    ? stripKnownProviderPrefix(defaultModelId, providers)
    : modelId;
}

function getProviderFromModelId(modelId: string) {
  return modelId.includes("/") ? modelId.split("/")[0] : "";
}

function getFirstEnabledModelId(
  config: AIConfig,
  predicate?: (model: ModelSetting) => boolean
) {
  return (
    config.models.items.find(
      (model) => model.enabled && (!predicate || predicate(model))
    )?.id ?? ""
  );
}

function modelBelongsToProviders(model: ModelSetting, providers: string[]) {
  return providers.some(
    (provider) =>
      model.provider === provider || model.id.startsWith(`${provider}/`)
  );
}

function getPreferredEnabledModelId(
  config: AIConfig,
  predicate?: (model: ModelSetting) => boolean
) {
  const enabledModels = config.models.items.filter((model) => model.enabled);
  const defaultModel = enabledModels.find(
    (model) =>
      model.id === config.models.default && (!predicate || predicate(model))
  );

  return defaultModel?.id ?? getFirstEnabledModelId(config, predicate);
}

function requireModelId(modelId: string, message: string) {
  if (!modelId) {
    throw new Error(message);
  }

  return modelId;
}

function isConfigured(provider?: ProviderConfig) {
  return Boolean(provider?.enabled && provider.apiKey.trim());
}

function requireProvider(config: AIConfig, id: string) {
  const provider = config.providers[id];

  if (!isConfigured(provider)) {
    throw new Error(
      `${provider?.name ?? id} is not enabled or missing an API key in config/ai.yaml`
    );
  }

  return provider;
}

function requireGateway(config: AIConfig) {
  const provider = config.providers.gateway;

  if (!provider?.enabled) {
    throw new Error("Vercel AI Gateway is disabled in config/ai.yaml");
  }

  return createGateway({
    apiKey: provider.apiKey ?? "",
    baseURL: provider.baseUrl || undefined,
  });
}

function createOpenAIFromConfig(config: AIConfig) {
  const provider = requireProvider(config, "openai");
  const useReasoningCompat = isReasoningContentCompatibleProvider(
    provider.baseUrl
  );

  return createOpenAI({
    apiKey: provider.apiKey,
    baseURL: provider.baseUrl || undefined,
    ...(useReasoningCompat && { fetch: createReasoningContentFetch() }),
  });
}

function createGeminiFromConfig(config: AIConfig) {
  const provider = requireProvider(config, "gemini");

  return createGoogleGenerativeAI({
    apiKey: provider.apiKey,
    baseURL: provider.baseUrl || undefined,
  });
}

function createOpenRouterFromConfig(config: AIConfig) {
  const provider = requireProvider(config, "openrouter");

  return createOpenAI({
    apiKey: provider.apiKey,
    baseURL: provider.baseUrl || undefined,
    name: "openrouter",
  });
}

function isOpenAICompatibleBaseUrl(provider: ProviderConfig) {
  return !provider.baseUrl.includes("api.openai.com");
}

function withReasoningContentCompatibility(
  model: LanguageModelV3,
  provider: ProviderConfig
) {
  if (!isReasoningContentCompatibleProvider(provider.baseUrl)) {
    return model;
  }

  return wrapLanguageModel({
    middleware: extractReasoningMiddleware({
      separator: "\n",
      tagName: "think",
    }),
    model,
  });
}

function getOpenAIChatLanguageModel(config: AIConfig, modelId: string) {
  const openai = createOpenAIFromConfig(config);
  const resolvedModelId = resolveDirectModelId({
    defaultModelId: getOpenAIDefaultModel(config),
    modelId,
    providers: ["openai"],
  });
  const model = isOpenAICompatibleBaseUrl(config.providers.openai)
    ? openai.chat(resolvedModelId)
    : openai.languageModel(resolvedModelId);

  return withReasoningContentCompatibility(model, config.providers.openai);
}

function shouldUseOpenAI(config: AIConfig, modelId: string) {
  const mode = normalizeProviderMode(config.runtime.provider);

  if (mode === "openai") {
    return true;
  }

  return (
    mode === "auto" &&
    getProviderFromModelId(modelId) === "openai" &&
    isConfigured(config.providers.openai)
  );
}

function shouldUseGemini(config: AIConfig, modelId: string) {
  const mode = normalizeProviderMode(config.runtime.provider);
  const providerFromModel = getProviderFromModelId(modelId);

  if (mode === "gemini") {
    return true;
  }

  return (
    mode === "auto" &&
    (providerFromModel === "google" || providerFromModel === "gemini") &&
    isConfigured(config.providers.gemini)
  );
}

function getGatewayLanguageModel(config: AIConfig, modelId: string) {
  return requireGateway(config).languageModel(modelId);
}

function getOpenAIDefaultModel(config: AIConfig) {
  return stripKnownProviderPrefix(
    requireModelId(
      getPreferredEnabledModelId(config, (model) =>
        modelBelongsToProviders(model, ["openai"])
      ),
      "No OpenAI model is enabled in config/ai.yaml"
    ),
    ["openai"]
  );
}

function getGeminiDefaultModel(config: AIConfig) {
  return stripKnownProviderPrefix(
    requireModelId(
      getPreferredEnabledModelId(config, (model) =>
        modelBelongsToProviders(model, ["google", "gemini"])
      ),
      "No Gemini model is enabled in config/ai.yaml"
    ),
    ["google", "gemini"]
  );
}

function getOpenRouterDefaultModel(config: AIConfig) {
  return requireModelId(
    getPreferredEnabledModelId(config),
    "No OpenRouter model is enabled in config/ai.yaml"
  );
}

function getGatewayDefaultModel(config: AIConfig) {
  return requireModelId(
    getPreferredEnabledModelId(config),
    "No Gateway model is enabled in config/ai.yaml"
  );
}

function getOpenRouterModelId(modelId: string, defaultModelId: string) {
  return modelId.includes("/") ? modelId : defaultModelId;
}

export function getLanguageModel(modelId: string) {
  const config = readAIConfig();

  if (isTestEnvironment || config.runtime.mockAI) {
    return myProvider.languageModel("chat-model");
  }

  if (shouldUseOpenAI(config, modelId)) {
    return getOpenAIChatLanguageModel(config, modelId);
  }

  if (shouldUseGemini(config, modelId)) {
    const gemini = createGeminiFromConfig(config);

    return gemini.languageModel(
      resolveDirectModelId({
        defaultModelId: getGeminiDefaultModel(config),
        modelId,
        providers: ["google", "gemini"],
      })
    );
  }

  if (config.runtime.provider === "openrouter") {
    const openrouter = createOpenRouterFromConfig(config);

    return openrouter.chat(
      getOpenRouterModelId(modelId, getOpenRouterDefaultModel(config))
    );
  }

  return getGatewayLanguageModel(config, modelId);
}

export function getTitleModel() {
  const config = readAIConfig();
  const mode = normalizeProviderMode(config.runtime.provider);

  if (isTestEnvironment || config.runtime.mockAI) {
    return myProvider.languageModel("title-model");
  }

  if (mode === "openai") {
    return getOpenAIChatLanguageModel(config, getOpenAIDefaultModel(config));
  }

  if (mode === "gemini") {
    const gemini = createGeminiFromConfig(config);
    return gemini.languageModel(getGeminiDefaultModel(config));
  }

  if (mode === "openrouter") {
    const openrouter = createOpenRouterFromConfig(config);
    return openrouter.chat(getOpenRouterDefaultModel(config));
  }

  if (mode === "auto") {
    const defaultProvider = getProviderFromModelId(config.models.default);

    if (defaultProvider === "openai" && isConfigured(config.providers.openai)) {
      return getOpenAIChatLanguageModel(config, getOpenAIDefaultModel(config));
    }

    if (
      (defaultProvider === "google" || defaultProvider === "gemini") &&
      isConfigured(config.providers.gemini)
    ) {
      const gemini = createGeminiFromConfig(config);
      return gemini.languageModel(getGeminiDefaultModel(config));
    }

    if (isConfigured(config.providers.openai)) {
      return getOpenAIChatLanguageModel(config, getOpenAIDefaultModel(config));
    }

    if (isConfigured(config.providers.gemini)) {
      const gemini = createGeminiFromConfig(config);
      return gemini.languageModel(getGeminiDefaultModel(config));
    }
  }

  return getGatewayLanguageModel(config, getGatewayDefaultModel(config));
}
