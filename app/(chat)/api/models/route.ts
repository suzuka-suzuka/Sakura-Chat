import { z } from "zod";
import {
  getDefaultModelId,
  getEnabledModels,
  getModelSettings,
  updateModelSettings,
} from "@/lib/ai/model-settings";
import { getCapabilities } from "@/lib/ai/models";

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

const patchSchema = z.object({
  defaultModelId: z.string().optional(),
  models: z.array(modelSettingSchema),
});

export async function GET() {
  const headers = {
    "Cache-Control": "no-store",
  };

  const models = getEnabledModels();
  const defaultModelId = getDefaultModelId();
  const capabilities = await getCapabilities(models);

  return Response.json({ capabilities, defaultModelId, models }, { headers });
}

export async function PATCH(request: Request) {
  let parsed: z.infer<typeof patchSchema>;

  try {
    parsed = patchSchema.parse(await request.json());
  } catch {
    return Response.json({ error: "Invalid model settings" }, { status: 400 });
  }

  const settings = updateModelSettings(parsed);

  return Response.json({
    defaultModelId: settings.defaultModelId,
    models: getModelSettings().models,
  });
}
