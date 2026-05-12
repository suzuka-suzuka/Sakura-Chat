export type ModelCapabilities = {
  tools: boolean;
  vision: boolean;
  reasoning: boolean;
};

export type ChatModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
  gatewayOrder?: string[];
  reasoningEffort?: "none" | "minimal" | "low" | "medium" | "high";
};

function getDefaultCapabilities(model: ChatModel): ModelCapabilities {
  return {
    reasoning: Boolean(model.reasoningEffort),
    tools: false,
    vision: false,
  };
}

export function getCapabilities(
  models: ChatModel[] = []
): Record<string, ModelCapabilities> {
  return Object.fromEntries(
    models.map((model) => [model.id, getDefaultCapabilities(model)])
  );
}
