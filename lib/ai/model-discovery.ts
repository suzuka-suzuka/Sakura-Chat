import "server-only";

import type { ModelSetting, ProviderConfig } from "./config-store";

type DiscoveryResult = {
  added: number;
  models: ModelSetting[];
  total: number;
  updated: number;
};

type ProviderModel = Omit<ModelSetting, "enabled">;

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : undefined;
}

function asString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function asArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function buildModelsUrl(baseUrl: string) {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");

  if (trimmed.endsWith("/models")) {
    return trimmed;
  }

  return `${trimmed}/models`;
}

function getAuthorizationHeaders(
  provider: ProviderConfig
): Record<string, string> {
  const apiKey = provider.apiKey.trim();

  if (!apiKey) {
    return {};
  }

  return {
    Authorization: `Bearer ${apiKey}`,
  };
}

async function fetchJson(url: string, headers: HeadersInit) {
  const response = await fetch(url, {
    cache: "no-store",
    headers,
  });

  if (!response.ok) {
    throw new Error(`/models returned ${response.status}`);
  }

  return response.json() as Promise<unknown>;
}

function titleFromId(id: string) {
  return (id.split("/").at(-1) ?? id)
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function getModelProviderFromId(id: string, fallback: string) {
  return id.includes("/") ? id.split("/")[0] : fallback;
}

function isLikelyTextGenerationModel(id: string) {
  const lowerId = id.toLowerCase();
  const blockedTerms = [
    "audio",
    "babbage",
    "dall-e",
    "davinci",
    "embedding",
    "image",
    "moderation",
    "rerank",
    "speech",
    "tts",
    "transcribe",
    "translation",
    "video",
    "whisper",
  ];

  return !blockedTerms.some((term) => lowerId.includes(term));
}

function normalizeOpenAIModelId(id: string, providerId: string) {
  if (providerId !== "openai") {
    return id;
  }

  return id.startsWith("openai/") ? id : `openai/${id}`;
}

function parseOpenAICompatibleModels(json: unknown, provider: ProviderConfig) {
  const root = asObject(json);
  const models = asArray(root?.data);

  return models
    .map((item): ProviderModel | null => {
      const model = asObject(item);
      const rawId = asString(model?.id);

      if (!rawId || !isLikelyTextGenerationModel(rawId)) {
        return null;
      }

      const id = normalizeOpenAIModelId(rawId, provider.id);
      const name =
        asString(model?.name) ||
        asString(model?.display_name) ||
        titleFromId(id);

      return {
        id,
        name,
        provider: getModelProviderFromId(id, provider.id),
        description:
          asString(model?.description) || `${provider.name} model: ${rawId}`,
        gatewayOrder: provider.id === "openai" ? ["openai"] : undefined,
      };
    })
    .filter((model): model is ProviderModel => Boolean(model));
}

function parseGeminiModels(json: unknown, provider: ProviderConfig) {
  const root = asObject(json);
  const models = asArray(root?.models);

  return models
    .map((item): ProviderModel | null => {
      const model = asObject(item);
      const rawName = asString(model?.name);
      const methods = asArray(model?.supportedGenerationMethods);

      if (!rawName) {
        return null;
      }

      if (
        methods.length > 0 &&
        !methods.some(
          (method) =>
            method === "generateContent" || method === "streamGenerateContent"
        )
      ) {
        return null;
      }

      const modelId = rawName.replace(/^models\//, "");
      const id = modelId.startsWith("google/") ? modelId : `google/${modelId}`;

      return {
        id,
        name: asString(model?.displayName) || titleFromId(id),
        provider: "google",
        description:
          asString(model?.description) || `${provider.name} model: ${modelId}`,
        gatewayOrder: ["google"],
      };
    })
    .filter((model): model is ProviderModel => Boolean(model));
}

function parseGatewayModels(json: unknown) {
  const root = asObject(json);
  const models = asArray(root?.data);

  return models
    .map((item): ProviderModel | null => {
      const model = asObject(item);
      const id = asString(model?.id);

      if (!id || asString(model?.type) !== "language") {
        return null;
      }

      return {
        id,
        name: asString(model?.name) || titleFromId(id),
        provider: getModelProviderFromId(id, "gateway"),
        description: asString(model?.description) || "Vercel AI Gateway model",
      };
    })
    .filter((model): model is ProviderModel => Boolean(model));
}

function getGatewayModelsUrl(provider: ProviderConfig) {
  if (provider.baseUrl.includes("ai-gateway.vercel.sh")) {
    return "https://ai-gateway.vercel.sh/v1/models";
  }

  return buildModelsUrl(provider.baseUrl);
}

export async function discoverProviderModels(provider: ProviderConfig) {
  if (!provider.baseUrl.trim()) {
    throw new Error(`${provider.name} Base URL is empty`);
  }

  if (provider.id === "gemini") {
    const json = await fetchJson(buildModelsUrl(provider.baseUrl), {
      "x-goog-api-key": provider.apiKey,
    });

    return parseGeminiModels(json, provider);
  }

  if (provider.id === "gateway") {
    const json = await fetchJson(
      getGatewayModelsUrl(provider),
      getAuthorizationHeaders(provider)
    );

    return parseGatewayModels(json);
  }

  const json = await fetchJson(
    buildModelsUrl(provider.baseUrl),
    getAuthorizationHeaders(provider)
  );

  return parseOpenAICompatibleModels(json, provider);
}

export function mergeDiscoveredModels({
  discoveredModels,
  existingModels,
}: {
  discoveredModels: ProviderModel[];
  existingModels: ModelSetting[];
}): DiscoveryResult {
  const models = [...existingModels];
  const knownIds = new Map(models.map((model, index) => [model.id, index]));
  let added = 0;
  let updated = 0;

  for (const discoveredModel of discoveredModels) {
    const existingIndex = knownIds.get(discoveredModel.id);

    if (existingIndex === undefined) {
      knownIds.set(discoveredModel.id, models.length);
      models.push({ ...discoveredModel, enabled: false });
      added += 1;
      continue;
    }

    const existingModel = models[existingIndex];
    models[existingIndex] = {
      ...existingModel,
      ...discoveredModel,
      enabled: existingModel.enabled,
      reasoningEffort: existingModel.reasoningEffort,
    };
    updated += 1;
  }

  return {
    added,
    models,
    total: discoveredModels.length,
    updated,
  };
}
