import type { ModelSetting } from "./config-store";
import { readAIConfig, updateAIConfigFromAdmin } from "./config-store";

export type { ModelSetting } from "./config-store";

export function getModelSettings() {
  const config = readAIConfig();

  return {
    defaultModelId: config.models.default,
    models: config.models.items,
  };
}

export function getEnabledModels() {
  return readAIConfig().models.items.filter((model) => model.enabled);
}

export function getEnabledModelIds() {
  return new Set(getEnabledModels().map((model) => model.id));
}

export function getDefaultModelId() {
  const config = readAIConfig();
  const enabledModels = config.models.items.filter((model) => model.enabled);

  if (enabledModels.some((model) => model.id === config.models.default)) {
    return config.models.default;
  }

  return enabledModels[0]?.id ?? "";
}

export function updateModelSettings({
  defaultModelId,
  models,
}: {
  defaultModelId?: string;
  models: ModelSetting[];
}) {
  const current = readAIConfig();
  const next = updateAIConfigFromAdmin({
    runtime: current.runtime,
    defaultModelId: defaultModelId ?? current.models.default,
    models,
    providers: Object.values(current.providers),
  });

  return {
    defaultModelId: next.models.default,
    models: next.models.items,
  };
}
