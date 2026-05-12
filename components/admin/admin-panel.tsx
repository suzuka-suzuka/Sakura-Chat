"use client";

import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  KeyRound,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import {
  type MouseEventHandler,
  type ReactNode,
  useMemo,
  useState,
} from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

type RuntimeProvider =
  | "gateway"
  | "openai"
  | "gemini"
  | "google"
  | "openrouter"
  | "auto";

type AdminModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
  enabled?: boolean;
  gatewayOrder?: string[];
  reasoningEffort?: "none" | "minimal" | "low" | "medium" | "high";
};

type ServiceStatus = {
  id: string;
  name: string;
  description: string;
  configured: boolean;
  detail: string;
};

type AgentTool = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  approval: string;
};

type WebSearchToolDraft = {
  enabled: boolean;
  keyPreview: string;
  configured: boolean;
  maxResults: number;
  searchDepth: "basic" | "advanced" | "fast" | "ultra-fast";
  includeAnswer: boolean;
  includeFavicon: boolean;
  includeImages: boolean;
  includeRawContent: "false" | "markdown" | "text";
};

type ProviderCredential = {
  id: string;
  name: string;
  enabled: boolean;
  configured: boolean;
  keyPreview: string;
  baseUrl: string;
};

type EnvironmentState = {
  configPath: string;
  memoryDb: boolean;
  mockAI: boolean;
  nodeEnv: string;
  provider: RuntimeProvider;
};

type AdminPanelProps = {
  defaultModelId: string;
  environment: EnvironmentState;
  models: AdminModel[];
  providerCredentials: ProviderCredential[];
  services: ServiceStatus[];
  tools: AgentTool[];
  webSearchTool: WebSearchToolDraft;
};

type DraftModel = AdminModel & {
  enabled: boolean;
};

type RuntimeDraft = {
  mockAI: boolean;
  provider: RuntimeProvider;
};

type SafeWebSearchToolResponse = {
  enabled: boolean;
  configured: boolean;
  keyPreview: string;
  maxResults: number;
  searchDepth: "basic" | "advanced" | "fast" | "ultra-fast";
  includeAnswer: boolean;
  includeFavicon: boolean;
  includeImages: boolean;
  includeRawContent: "false" | "markdown" | "text";
};

type AIConfigResponse = {
  runtime: RuntimeDraft;
  models: {
    default: string;
    items: AdminModel[];
  };
  providers: Record<string, ProviderCredential>;
  tools: {
    webSearch: SafeWebSearchToolResponse;
  };
  sync?: {
    added: number;
    providerId: string;
    total: number;
    updated: number;
  };
};

const MASKED_SECRET = "****************";

const tabs = [
  { id: "models", label: "模型", icon: Bot },
  { id: "providers", label: "渠道", icon: KeyRound },
  { id: "tools", label: "工具", icon: Wrench },
  { id: "runtime", label: "运行", icon: Activity },
] as const;

const runtimeModes = [
  { id: "gateway", label: "Gateway" },
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Gemini" },
  { id: "google", label: "Google" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "auto", label: "Auto" },
] as const;

type TabId = (typeof tabs)[number]["id"];

function normalizeModels(models: AdminModel[]): DraftModel[] {
  return models.map((model) => ({ ...model, enabled: model.enabled ?? true }));
}

function getFirstEnabledModelId(models: DraftModel[]) {
  return models.find((model) => model.enabled)?.id ?? "";
}

function normalizeDefaultModelId(models: DraftModel[], modelId: string) {
  return models.some((model) => model.enabled && model.id === modelId)
    ? modelId
    : getFirstEnabledModelId(models);
}

function normalizeActiveModelId(
  models: DraftModel[],
  modelId: string,
  defaultModelId: string
) {
  if (models.some((model) => model.id === modelId)) {
    return modelId;
  }

  return defaultModelId || models[0]?.id || "";
}

function orderProviders(providers: ProviderCredential[]) {
  const order = ["gateway", "openai", "gemini", "openrouter"];

  return [
    ...order
      .map((id) => providers.find((provider) => provider.id === id))
      .filter((provider): provider is ProviderCredential => Boolean(provider)),
    ...providers.filter((provider) => !order.includes(provider.id)),
  ];
}

function providersFromResponse(record: Record<string, ProviderCredential>) {
  return orderProviders(Object.values(record));
}

function isProviderConfigured(provider: ProviderCredential) {
  const key = provider.keyPreview.trim();

  if (!key) {
    return false;
  }

  return provider.configured || key !== MASKED_SECRET;
}

function isWebSearchConfigured(tool: WebSearchToolDraft) {
  const key = tool.keyPreview.trim();

  if (!key) {
    return false;
  }

  return tool.configured || key !== MASKED_SECRET;
}

function notifyModelConfigUpdated() {
  const timestamp = String(Date.now());

  window.dispatchEvent(new CustomEvent("sakura-ai-models-updated"));
  window.localStorage.setItem("sakura-ai-models-updated", timestamp);
}

export function AdminPanel({
  defaultModelId,
  environment,
  models,
  providerCredentials,
  services,
  tools,
  webSearchTool,
}: AdminPanelProps) {
  const initialModels = normalizeModels(models);
  const initialDefaultModelId = normalizeDefaultModelId(
    initialModels,
    defaultModelId
  );
  const [activeTab, setActiveTab] = useState<TabId>("models");
  const [activeModelId, setActiveModelId] = useState(
    normalizeActiveModelId(initialModels, defaultModelId, initialDefaultModelId)
  );
  const [defaultModelDraftId, setDefaultModelDraftId] = useState(
    initialDefaultModelId
  );
  const [runtimeDraft, setRuntimeDraft] = useState<RuntimeDraft>({
    mockAI: environment.mockAI,
    provider: environment.provider,
  });
  const [modelDrafts, setModelDrafts] = useState<DraftModel[]>(initialModels);
  const [providerDrafts, setProviderDrafts] = useState<ProviderCredential[]>(
    orderProviders(providerCredentials)
  );
  const [toolDrafts, setToolDrafts] = useState(tools);
  const [webSearchDraft, setWebSearchDraft] =
    useState<WebSearchToolDraft>(webSearchTool);
  const [isSaving, setIsSaving] = useState(false);
  const [syncingProviderId, setSyncingProviderId] = useState<string | null>(
    null
  );
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const visibleTabs = tabs;

  const activeModel = modelDrafts.find((model) => model.id === activeModelId);
  const defaultModel = modelDrafts.find(
    (model) => model.id === defaultModelDraftId
  );
  const serviceDrafts = useMemo(
    () =>
      services.map((service) => {
        const providerId = service.id === "ai-gateway" ? "gateway" : service.id;
        const provider = providerDrafts.find(
          (draft) => draft.id === providerId
        );

        if (!provider) {
          return service;
        }

        return {
          ...service,
          configured: isProviderConfigured(provider),
          detail:
            service.id === "ai-gateway"
              ? runtimeDraft.mockAI
                ? "Mock 模式"
                : runtimeDraft.provider
              : provider.enabled
                ? "已启用"
                : "未启用",
        };
      }),
    [providerDrafts, runtimeDraft.mockAI, runtimeDraft.provider, services]
  );
  const enabledModelCount = modelDrafts.filter((model) => model.enabled).length;
  const enabledModelDrafts = modelDrafts.filter((model) => model.enabled);
  const configuredProviderCount =
    providerDrafts.filter(isProviderConfigured).length;
  const configuredToolCount =
    toolDrafts.filter((tool) => tool.enabled).length +
    (webSearchDraft.enabled && isWebSearchConfigured(webSearchDraft) ? 1 : 0);
  const totalToolCount = toolDrafts.length + 1;

  const providers = useMemo(
    () =>
      Array.from(new Set(modelDrafts.map((model) => model.provider))).sort(),
    [modelDrafts]
  );

  function updateActiveModel(patch: Partial<DraftModel>) {
    setModelDrafts((current) =>
      current.map((model) =>
        model.id === activeModelId ? { ...model, ...patch } : model
      )
    );
  }

  function toggleModel(modelId: string) {
    const nextModels = modelDrafts.map((model) =>
      model.id === modelId ? { ...model, enabled: !model.enabled } : model
    );

    setModelDrafts(nextModels);
    setDefaultModelDraftId((current) =>
      normalizeDefaultModelId(nextModels, current)
    );
  }

  function toggleTool(toolId: string) {
    setToolDrafts((current) =>
      current.map((tool) =>
        tool.id === toolId ? { ...tool, enabled: !tool.enabled } : tool
      )
    );
  }

  function updateProvider(
    providerId: string,
    patch: Partial<ProviderCredential>
  ) {
    setProviderDrafts((current) =>
      current.map((provider) =>
        provider.id === providerId ? { ...provider, ...patch } : provider
      )
    );
  }

  function resetDrafts() {
    const nextModels = normalizeModels(models);
    const nextDefaultModelId = normalizeDefaultModelId(
      nextModels,
      defaultModelId
    );

    setActiveModelId(
      normalizeActiveModelId(nextModels, defaultModelId, nextDefaultModelId)
    );
    setDefaultModelDraftId(nextDefaultModelId);
    setRuntimeDraft({
      mockAI: environment.mockAI,
      provider: environment.provider,
    });
    setModelDrafts(nextModels);
    setProviderDrafts(orderProviders(providerCredentials));
    setToolDrafts(tools);
    setWebSearchDraft(webSearchTool);
    setSavedAt(null);
    setSaveError(null);
    setSyncStatus(null);
  }

  function buildConfigPayload() {
    return {
      defaultModelId: normalizeDefaultModelId(modelDrafts, defaultModelDraftId),
      models: modelDrafts,
      providers: providerDrafts.map(
        ({ configured: _configured, keyPreview, ...provider }) => ({
          ...provider,
          apiKey: keyPreview,
        })
      ),
      runtime: runtimeDraft,
      tools: {
        webSearch: {
          apiKey: webSearchDraft.keyPreview,
          enabled: webSearchDraft.enabled,
          includeAnswer: webSearchDraft.includeAnswer,
          includeFavicon: webSearchDraft.includeFavicon,
          includeImages: webSearchDraft.includeImages,
          includeRawContent: webSearchDraft.includeRawContent,
          maxResults: webSearchDraft.maxResults,
          searchDepth: webSearchDraft.searchDepth,
        },
      },
    };
  }

  function applyConfigResponse(result: AIConfigResponse) {
    const nextModels = normalizeModels(result.models.items);
    const nextDefaultModelId = normalizeDefaultModelId(
      nextModels,
      result.models.default
    );

    setRuntimeDraft(result.runtime);
    setDefaultModelDraftId(nextDefaultModelId);
    setModelDrafts(nextModels);
    setProviderDrafts(providersFromResponse(result.providers));
    if (result.tools?.webSearch) {
      setWebSearchDraft(result.tools.webSearch);
    }
    setActiveModelId((current) =>
      normalizeActiveModelId(nextModels, current, nextDefaultModelId)
    );
    setSavedAt(
      new Intl.DateTimeFormat("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date())
    );
    notifyModelConfigUpdated();
  }

  async function saveDrafts() {
    setIsSaving(true);
    setSaveError(null);
    setSyncStatus(null);

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/admin/ai-config`,
        {
          body: JSON.stringify(buildConfigPayload()),
          headers: { "Content-Type": "application/json" },
          method: "PATCH",
        }
      );

      if (!response.ok) {
        throw new Error("Failed to save AI config");
      }

      const result = (await response.json()) as AIConfigResponse;
      applyConfigResponse(result);
    } catch {
      setSaveError("保存失败，请检查后台日志或配置内容。");
    } finally {
      setIsSaving(false);
    }
  }

  async function syncProviderModels(providerId: string) {
    setSyncingProviderId(providerId);
    setSaveError(null);
    setSyncStatus(null);

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/admin/ai-config/sync-models`,
        {
          body: JSON.stringify({
            ...buildConfigPayload(),
            providerId,
          }),
          headers: { "Content-Type": "application/json" },
          method: "PATCH",
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.error ?? "同步模型失败。");
      }

      applyConfigResponse(result as AIConfigResponse);
      setSyncStatus(
        `已同步 ${result.sync?.total ?? 0} 个模型，新增 ${result.sync?.added ?? 0} 个`
      );
      setActiveTab("models");
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "同步模型失败，请检查 URL 和 API Key。"
      );
    } finally {
      setSyncingProviderId(null);
    }
  }

  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="flex min-h-dvh flex-col lg:flex-row">
        <aside className="border-border border-b bg-sidebar/70 lg:sticky lg:top-0 lg:h-dvh lg:w-64 lg:border-r lg:border-b-0">
          <div className="flex h-full flex-col gap-6 p-4">
            <div className="flex items-center gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg border bg-background shadow-[var(--shadow-card)]">
                <Settings2 className="size-4" />
              </div>
              <div>
                <h1 className="font-semibold text-sm">Sakura Admin</h1>
                <p className="text-muted-foreground text-xs">Agent 控制台</p>
              </div>
            </div>

            <nav
              className={cn(
                "grid gap-1 lg:grid-cols-1",
                visibleTabs.length === 4 ? "grid-cols-4" : "grid-cols-3"
              )}
            >
              {visibleTabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;

                return (
                  <button
                    className={cn(
                      "flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm transition-colors lg:justify-start",
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    type="button"
                  >
                    <Icon className="size-4" />
                    <span className="hidden lg:inline">{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-auto hidden rounded-lg border bg-background p-3 shadow-[var(--shadow-card)] lg:block">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-sm">运行模式</span>
                <Badge variant={runtimeDraft.mockAI ? "secondary" : "default"}>
                  {runtimeDraft.mockAI ? "Mock" : "Live"}
                </Badge>
              </div>
              <div className="mt-3 grid gap-2 text-muted-foreground text-xs">
                <div className="flex items-center justify-between">
                  <span>路由</span>
                  <span>{runtimeDraft.provider}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>数据库</span>
                  <span>{environment.memoryDb ? "Memory" : "Postgres"}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>环境</span>
                  <span>{environment.nodeEnv}</span>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-10 border-border border-b bg-background/90 backdrop-blur">
            <div className="flex min-h-16 flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between lg:px-6">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">YAML</Badge>
                  <span className="text-muted-foreground text-xs">
                    {savedAt ? `已保存 ${savedAt}` : "未保存"}
                  </span>
                  {saveError && (
                    <span className="text-destructive text-xs">
                      {saveError}
                    </span>
                  )}
                  {syncStatus && !saveError && (
                    <span className="text-muted-foreground text-xs">
                      {syncStatus}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 font-semibold text-lg">
                  AI Agent 管理面板
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href="/">
                    <MessageSquare className="size-4" />
                    聊天
                  </Link>
                </Button>
                <Button onClick={resetDrafts} size="sm" variant="outline">
                  <RotateCcw className="size-4" />
                  重置
                </Button>
                <Button disabled={isSaving} onClick={saveDrafts} size="sm">
                  <Save className="size-4" />
                  {isSaving ? "保存中" : "保存"}
                </Button>
              </div>
            </div>
          </header>

          <div className="grid gap-4 p-4 lg:p-6">
            <section className="grid gap-3 md:grid-cols-4">
              <MetricTile
                icon={Bot}
                label="启用模型"
                value={`${enabledModelCount}/${modelDrafts.length}`}
              />
              <MetricTile
                icon={KeyRound}
                label="已配置渠道"
                value={`${configuredProviderCount}/${providerDrafts.length}`}
              />
              <MetricTile
                icon={Wrench}
                label="启用工具"
                value={`${configuredToolCount}/${totalToolCount}`}
              />
              <MetricTile
                icon={ShieldCheck}
                label="默认模型"
                value={defaultModel?.name ?? "未选择"}
              />
            </section>

            {activeTab === "models" && (
              <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="rounded-lg border bg-card shadow-[var(--shadow-card)]">
                  <div className="flex items-center justify-between border-border border-b p-4">
                    <div>
                      <h3 className="font-semibold text-sm">模型列表</h3>
                      <p className="text-muted-foreground text-xs">
                        {providers.join(" / ")}
                      </p>
                    </div>
                    <Badge variant="outline">
                      {defaultModelDraftId || "未选择"}
                    </Badge>
                  </div>
                  <div className="divide-y divide-border">
                    {modelDrafts.length === 0 && (
                      <div className="p-4 text-muted-foreground text-sm">
                        请先在渠道页填写 URL 和 API Key，然后同步模型。
                      </div>
                    )}
                    {modelDrafts.map((model) => (
                      <div
                        className={cn(
                          "grid w-full grid-cols-[1fr_auto] gap-3 p-4 transition-colors hover:bg-muted/60 md:grid-cols-[1fr_120px_88px_96px]",
                          activeModelId === model.id && "bg-muted"
                        )}
                        key={model.id}
                      >
                        <button
                          className="min-w-0 text-left"
                          onClick={() => setActiveModelId(model.id)}
                          type="button"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-sm">
                              {model.name}
                            </span>
                            <Badge variant="secondary">{model.provider}</Badge>
                            {model.id === defaultModelDraftId && (
                              <Badge variant="default">默认</Badge>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-1 text-muted-foreground text-xs">
                            {model.id}
                          </p>
                        </button>
                        <button
                          className="hidden items-center text-left text-muted-foreground text-xs md:flex"
                          onClick={() => setActiveModelId(model.id)}
                          type="button"
                        >
                          {(model.gatewayOrder ?? []).join(", ") || "direct"}
                        </button>
                        <Button
                          disabled={!model.enabled}
                          onClick={() => setDefaultModelDraftId(model.id)}
                          size="xs"
                          variant={
                            model.id === defaultModelDraftId
                              ? "secondary"
                              : "outline"
                          }
                        >
                          设为默认
                        </Button>
                        <div className="flex items-center justify-end">
                          <ToggleButton
                            active={model.enabled}
                            label={model.enabled ? "启用" : "停用"}
                            onClick={() => toggleModel(model.id)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="size-4" />
                    <h3 className="font-semibold text-sm">模型配置</h3>
                  </div>
                  {activeModel && (
                    <div className="mt-4 grid gap-4">
                      <Field label="模型 ID">
                        <Input disabled value={activeModel.id} />
                      </Field>
                      <Field label="显示名称">
                        <Input
                          onChange={(event) =>
                            updateActiveModel({ name: event.target.value })
                          }
                          value={activeModel.name}
                        />
                      </Field>
                      <Field label="说明">
                        <Input
                          onChange={(event) =>
                            updateActiveModel({
                              description: event.target.value,
                            })
                          }
                          value={activeModel.description}
                        />
                      </Field>
                      <Field label="Provider">
                        <Select
                          onValueChange={(provider) =>
                            updateActiveModel({ provider })
                          }
                          value={activeModel.provider}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {providers.map((provider) => (
                              <SelectItem key={provider} value={provider}>
                                {provider}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label="Reasoning">
                        <Select
                          onValueChange={(reasoningEffort) =>
                            updateActiveModel({
                              reasoningEffort:
                                reasoningEffort as DraftModel["reasoningEffort"],
                            })
                          }
                          value={activeModel.reasoningEffort ?? "none"}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {["none", "minimal", "low", "medium", "high"].map(
                              (effort) => (
                                <SelectItem key={effort} value={effort}>
                                  {effort}
                                </SelectItem>
                              )
                            )}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label="默认模型">
                        {enabledModelDrafts.length > 0 ? (
                          <Select
                            onValueChange={setDefaultModelDraftId}
                            value={defaultModelDraftId}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {enabledModelDrafts.map((model) => (
                                <SelectItem key={model.id} value={model.id}>
                                  {model.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input disabled value="请先启用模型" />
                        )}
                      </Field>
                    </div>
                  )}
                </div>
              </section>
            )}

            {activeTab === "providers" && (
              <section className="grid gap-4">
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {serviceDrafts.map((service) => (
                    <ServiceTile key={service.id} service={service} />
                  ))}
                </div>

                <div className="rounded-lg border bg-card shadow-[var(--shadow-card)]">
                  <div className="flex items-center justify-between border-border border-b p-4">
                    <div>
                      <h3 className="font-semibold text-sm">Provider 凭据</h3>
                      <p className="text-muted-foreground text-xs">
                        保存后写入 config/ai.yaml
                      </p>
                    </div>
                    <Badge variant="outline">API</Badge>
                  </div>
                  <div className="divide-y divide-border">
                    {providerDrafts.map((provider) => (
                      <div
                        className="grid gap-4 p-4 xl:grid-cols-[160px_minmax(0,1fr)_minmax(0,1fr)_auto_auto] xl:items-center"
                        key={provider.id}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm">
                              {provider.name}
                            </span>
                            <Badge
                              variant={
                                isProviderConfigured(provider)
                                  ? "default"
                                  : "secondary"
                              }
                            >
                              {isProviderConfigured(provider) ? "已配置" : "空"}
                            </Badge>
                          </div>
                          <p className="mt-1 text-muted-foreground text-xs">
                            {provider.id}
                          </p>
                        </div>
                        <Field label="API Key">
                          <Input
                            autoComplete="off"
                            onChange={(event) =>
                              updateProvider(provider.id, {
                                keyPreview: event.target.value,
                              })
                            }
                            placeholder="sk-..."
                            type="password"
                            value={provider.keyPreview}
                          />
                        </Field>
                        <Field label="Base URL">
                          <Input
                            onChange={(event) =>
                              updateProvider(provider.id, {
                                baseUrl: event.target.value,
                              })
                            }
                            value={provider.baseUrl}
                          />
                        </Field>
                        <ToggleButton
                          active={provider.enabled}
                          label={provider.enabled ? "启用" : "停用"}
                          onClick={() =>
                            updateProvider(provider.id, {
                              enabled: !provider.enabled,
                            })
                          }
                        />
                        <Button
                          disabled={
                            isSaving ||
                            Boolean(syncingProviderId) ||
                            !provider.baseUrl.trim()
                          }
                          onClick={() => syncProviderModels(provider.id)}
                          size="sm"
                          variant="outline"
                        >
                          <RefreshCw
                            className={cn(
                              "size-4",
                              syncingProviderId === provider.id &&
                                "animate-spin"
                            )}
                          />
                          {syncingProviderId === provider.id
                            ? "同步中"
                            : "同步模型"}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {activeTab === "tools" && (
              <section className="grid gap-4">
                <div className="rounded-lg border bg-card shadow-[var(--shadow-card)]">
                  <div className="flex items-center justify-between border-border border-b p-4">
                    <div>
                      <h3 className="font-semibold text-sm">联网搜索</h3>
                      <p className="text-muted-foreground text-xs">
                        通过 Tavily 获取最新的网页信息。
                      </p>
                    </div>
                    <Badge
                      variant={
                        isWebSearchConfigured(webSearchDraft)
                          ? "default"
                          : "secondary"
                      }
                    >
                      {isWebSearchConfigured(webSearchDraft)
                        ? "已配置"
                        : "未配置"}
                    </Badge>
                  </div>
                  <div className="grid gap-4 p-4 md:grid-cols-2">
                    <Field label="Tavily API Key">
                      <Input
                        autoComplete="off"
                        onChange={(event) =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            keyPreview: event.target.value,
                          }))
                        }
                        placeholder="tvly-..."
                        type="password"
                        value={webSearchDraft.keyPreview}
                      />
                    </Field>
                    <Field label="工具状态">
                      <ToggleButton
                        active={webSearchDraft.enabled}
                        label={webSearchDraft.enabled ? "启用" : "停用"}
                        onClick={() =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            enabled: !current.enabled,
                          }))
                        }
                      />
                    </Field>

                    <Field
                      hint="作为 Tavily MCP 的默认参数"
                      label="默认返回图标"
                      tag="includeFavicon"
                    >
                      <ToggleButton
                        active={webSearchDraft.includeFavicon}
                        label={webSearchDraft.includeFavicon ? "开启" : "关闭"}
                        onClick={() =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            includeFavicon: !current.includeFavicon,
                          }))
                        }
                      />
                    </Field>
                    <Field
                      hint="作为 Tavily MCP 的默认参数"
                      label="默认返回图片"
                      tag="includeImages"
                    >
                      <ToggleButton
                        active={webSearchDraft.includeImages}
                        label={webSearchDraft.includeImages ? "开启" : "关闭"}
                        onClick={() =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            includeImages: !current.includeImages,
                          }))
                        }
                      />
                    </Field>
                    <Field
                      hint="false=不返回, markdown=返回 Markdown 正文, text=返回纯文本正文"
                      label="正文返回模式"
                      tag="includeRawContent"
                    >
                      <Select
                        onValueChange={(value) =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            includeRawContent: value as
                              | "false"
                              | "markdown"
                              | "text",
                          }))
                        }
                        value={webSearchDraft.includeRawContent}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="false">false</SelectItem>
                          <SelectItem value="markdown">markdown</SelectItem>
                          <SelectItem value="text">text</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field
                      hint="basic/advanced/fast/ultra-fast"
                      label="默认搜索深度"
                      tag="searchDepth"
                    >
                      <Select
                        onValueChange={(value) =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            searchDepth: value as
                              | "basic"
                              | "advanced"
                              | "fast"
                              | "ultra-fast",
                          }))
                        }
                        value={webSearchDraft.searchDepth}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="basic">basic</SelectItem>
                          <SelectItem value="advanced">advanced</SelectItem>
                          <SelectItem value="fast">fast</SelectItem>
                          <SelectItem value="ultra-fast">ultra-fast</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field
                      hint="当前 Tavily 搜索结果上限为 20"
                      label="默认结果数量"
                      tag="maxResults"
                    >
                      <Input
                        max={20}
                        min={1}
                        onChange={(event) => {
                          const value = Number.parseInt(event.target.value, 10);
                          setWebSearchDraft((current) => ({
                            ...current,
                            maxResults: Number.isFinite(value)
                              ? Math.min(20, Math.max(1, value))
                              : current.maxResults,
                          }));
                        }}
                        type="number"
                        value={webSearchDraft.maxResults}
                      />
                    </Field>
                    <Field
                      hint="Tavily 根据搜索结果给出综述，作为结果卡片的第一段显示"
                      label="包含 AI 摘要"
                      tag="includeAnswer"
                    >
                      <ToggleButton
                        active={webSearchDraft.includeAnswer}
                        label={webSearchDraft.includeAnswer ? "开启" : "关闭"}
                        onClick={() =>
                          setWebSearchDraft((current) => ({
                            ...current,
                            includeAnswer: !current.includeAnswer,
                          }))
                        }
                      />
                    </Field>
                  </div>
                </div>

                {toolDrafts.length > 0 && (
                  <section className="grid gap-3 lg:grid-cols-2">
                    {toolDrafts.map((tool) => (
                      <ToolRow
                        key={tool.id}
                        onToggle={() => toggleTool(tool.id)}
                        tool={tool}
                      />
                    ))}
                  </section>
                )}
              </section>
            )}

            {activeTab === "runtime" && (
              <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
                  <div className="flex items-center gap-2">
                    <Activity className="size-4" />
                    <h3 className="font-semibold text-sm">运行配置</h3>
                  </div>
                  <div className="mt-4 grid gap-4">
                    <Field label="模型路由">
                      <Select
                        onValueChange={(provider) =>
                          setRuntimeDraft((current) => ({
                            ...current,
                            provider: provider as RuntimeProvider,
                          }))
                        }
                        value={runtimeDraft.provider}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {runtimeModes.map((mode) => (
                            <SelectItem key={mode.id} value={mode.id}>
                              {mode.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <div className="flex items-center justify-between rounded-lg border p-3">
                      <div>
                        <div className="font-medium text-sm">Mock AI</div>
                        <div className="text-muted-foreground text-xs">
                          {runtimeDraft.mockAI ? "本地模拟响应" : "真实 API"}
                        </div>
                      </div>
                      <ToggleButton
                        active={runtimeDraft.mockAI}
                        label={runtimeDraft.mockAI ? "开启" : "关闭"}
                        onClick={() =>
                          setRuntimeDraft((current) => ({
                            ...current,
                            mockAI: !current.mockAI,
                          }))
                        }
                      />
                    </div>
                    <Field label="配置文件">
                      <Input disabled value={environment.configPath} />
                    </Field>
                  </div>
                </div>

                <div className="grid gap-4">
                  <RuntimeTile
                    label="模型调用"
                    status={runtimeDraft.mockAI ? "Mock 响应" : "真实 API 响应"}
                    tone={runtimeDraft.mockAI ? "warn" : "ok"}
                  />
                  <RuntimeTile
                    label="数据存储"
                    status={environment.memoryDb ? "内存存储" : "Postgres"}
                    tone={environment.memoryDb ? "warn" : "ok"}
                  />
                  <RuntimeTile
                    label="Node 环境"
                    status={environment.nodeEnv}
                    tone={environment.nodeEnv === "production" ? "ok" : "idle"}
                  />
                </div>
              </section>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function Field({
  children,
  hint,
  label,
  tag,
}: {
  children: ReactNode;
  hint?: string;
  label: string;
  tag?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        <span className="font-medium text-muted-foreground text-xs">
          {label}
        </span>
        {tag && (
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {tag}
          </span>
        )}
      </div>
      {hint && (
        <span className="text-[11px] text-muted-foreground/80">{hint}</span>
      )}
      {children}
    </div>
  );
}

function MetricTile({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground text-xs">{label}</span>
        <Icon className="size-4 text-muted-foreground" />
      </div>
      <div className="mt-3 truncate font-semibold text-xl">{value}</div>
    </div>
  );
}

function ServiceTile({ service }: { service: ServiceStatus }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex size-9 items-center justify-center rounded-lg border bg-background">
          {service.id === "postgres" ? (
            <Database className="size-4" />
          ) : (
            <KeyRound className="size-4" />
          )}
        </div>
        <Badge variant={service.configured ? "default" : "secondary"}>
          {service.detail}
        </Badge>
      </div>
      <h3 className="mt-4 font-semibold text-sm">{service.name}</h3>
      <p className="mt-1 min-h-10 text-muted-foreground text-xs">
        {service.description}
      </p>
      <div className="mt-4 flex items-center gap-2 text-xs">
        {service.configured ? (
          <CheckCircle2 className="size-4 text-emerald-600" />
        ) : (
          <XCircle className="size-4 text-muted-foreground" />
        )}
        <span>{service.configured ? "已连接" : "未配置"}</span>
      </div>
    </div>
  );
}

function ToolRow({
  onToggle,
  tool,
}: {
  onToggle: () => void;
  tool: AgentTool;
}) {
  return (
    <div className="grid gap-3 rounded-lg border bg-card p-4 shadow-[var(--shadow-card)] md:grid-cols-[1fr_auto] md:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-sm">{tool.name}</span>
          <Badge variant="outline">{tool.id}</Badge>
          <Badge variant={tool.approval === "auto" ? "secondary" : "default"}>
            {tool.approval === "auto" ? "自动" : "审核"}
          </Badge>
        </div>
        <p className="mt-1 text-muted-foreground text-xs">{tool.description}</p>
      </div>
      <ToggleButton
        active={tool.enabled}
        label={tool.enabled ? "启用" : "停用"}
        onClick={onToggle}
      />
    </div>
  );
}

function ToggleButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 min-w-20 items-center justify-center gap-2 rounded-lg border px-3 font-medium text-xs transition-colors",
        active
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-border bg-muted text-muted-foreground"
      )}
      onClick={onClick}
      type="button"
    >
      <span
        className={cn(
          "size-2 rounded-full",
          active ? "bg-emerald-500" : "bg-muted-foreground"
        )}
      />
      {label}
    </button>
  );
}

function RuntimeTile({
  label,
  status,
  tone,
}: {
  label: string;
  status: string;
  tone: "ok" | "warn" | "idle";
}) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground text-xs">{label}</span>
        <Badge
          variant={
            tone === "ok"
              ? "default"
              : tone === "warn"
                ? "secondary"
                : "outline"
          }
        >
          {tone === "ok" ? "Ready" : tone === "warn" ? "Local" : "Idle"}
        </Badge>
      </div>
      <div className="mt-3 font-semibold text-lg">{status}</div>
    </div>
  );
}
