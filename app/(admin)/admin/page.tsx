import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminPanel } from "@/components/admin/admin-panel";
import {
  getConfigPath,
  getSafeAIConfig,
  type SafeAIConfig,
} from "@/lib/ai/config-store";

export const metadata: Metadata = {
  title: "Admin - Sakura Agent Web",
  description: "Visual administration for Sakura Agent Web.",
};

function getProviderCredentials(config: SafeAIConfig) {
  const order = ["gateway", "openai", "gemini", "openrouter"];
  const providers = Object.values(config.providers);

  return [
    ...order
      .map((id) => providers.find((provider) => provider.id === id))
      .filter((provider): provider is NonNullable<typeof provider> =>
        Boolean(provider)
      ),
    ...providers.filter((provider) => !order.includes(provider.id)),
  ];
}

function getServiceStatus(config: SafeAIConfig) {
  const gateway = config.providers.gateway;
  const openai = config.providers.openai;
  const gemini = config.providers.gemini;

  return [
    {
      id: "ai-gateway",
      name: "Vercel AI Gateway",
      description: "统一模型网关。",
      configured: Boolean(gateway?.configured),
      detail: config.runtime.mockAI ? "Mock 模式" : config.runtime.provider,
    },
    {
      id: "openai",
      name: "OpenAI",
      description: "OpenAI 官方 API 或 OpenAI-compatible Base URL。",
      configured: Boolean(openai?.configured),
      detail: openai?.enabled ? "已启用" : "未启用",
    },
    {
      id: "gemini",
      name: "Gemini",
      description: "Google Gemini API。",
      configured: Boolean(gemini?.configured),
      detail: gemini?.enabled ? "已启用" : "未启用",
    },
    {
      id: "postgres",
      name: "Postgres",
      description: "用户、会话、消息和 Agent 记忆。",
      configured: Boolean(process.env.POSTGRES_URL),
      detail: process.env.SAKURA_MEMORY_DB === "1" ? "内存模式" : "持久化",
    },
    {
      id: "redis",
      name: "Redis",
      description: "限流、缓存和流式恢复。",
      configured: Boolean(process.env.REDIS_URL),
      detail: process.env.REDIS_URL ? "已配置" : "未启用",
    },
    {
      id: "blob",
      name: "Blob Storage",
      description: "附件、图片和文件上传。",
      configured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      detail: process.env.BLOB_READ_WRITE_TOKEN ? "已配置" : "未启用",
    },
  ];
}

export default function AdminPage() {
  return (
    <Suspense fallback={<AdminPageFallback />}>
      <AdminPanelData />
    </Suspense>
  );
}

async function AdminPanelData() {
  await connection();

  const config = getSafeAIConfig();

  return (
    <AdminPanel
      defaultModelId={config.models.default}
      environment={{
        configPath: getConfigPath(),
        memoryDb: process.env.SAKURA_MEMORY_DB === "1",
        mockAI: config.runtime.mockAI,
        nodeEnv: process.env.NODE_ENV ?? "development",
        provider: config.runtime.provider,
      }}
      models={config.models.items}
      providerCredentials={getProviderCredentials(config)}
      services={getServiceStatus(config)}
      tools={[]}
      webSearchTool={{
        configured: config.tools.webSearch.configured,
        enabled: config.tools.webSearch.enabled,
        includeAnswer: config.tools.webSearch.includeAnswer,
        includeFavicon: config.tools.webSearch.includeFavicon,
        includeImages: config.tools.webSearch.includeImages,
        includeRawContent: config.tools.webSearch.includeRawContent,
        keyPreview: config.tools.webSearch.keyPreview,
        maxResults: config.tools.webSearch.maxResults,
        searchDepth: config.tools.webSearch.searchDepth,
      }}
    />
  );
}

function AdminPageFallback() {
  return (
    <main className="min-h-dvh bg-background p-6 text-foreground">
      <div className="rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
        <div className="font-semibold text-sm">Sakura Admin</div>
        <div className="mt-2 text-muted-foreground text-sm">
          Loading config...
        </div>
      </div>
    </main>
  );
}
