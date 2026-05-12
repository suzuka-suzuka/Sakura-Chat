import "server-only";

import { createMCPClient } from "@ai-sdk/mcp";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { getWebSearchToolConfig } from "@/lib/ai/config-store";

export type TavilyMCPSession = {
  close: () => Promise<void>;
  tools: Record<string, unknown>;
  toolNames: string[];
};

const TAVILY_MCP_ENDPOINT = "https://mcp.tavily.com/mcp/";
const CONNECT_TIMEOUT_MS = 8000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string) {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      }
    );
  });
}

type TavilyDefaultParameters = {
  include_answer?: boolean;
  include_favicon?: boolean;
  include_images?: boolean;
  include_raw_content?: boolean | "markdown" | "text";
  max_results?: number;
  search_depth?: "basic" | "advanced" | "fast" | "ultra-fast";
};

function buildDefaultParameters(settings: {
  includeAnswer: boolean;
  includeFavicon: boolean;
  includeImages: boolean;
  includeRawContent: "false" | "markdown" | "text";
  maxResults: number;
  searchDepth: "basic" | "advanced" | "fast" | "ultra-fast";
}): TavilyDefaultParameters {
  const rawContent: TavilyDefaultParameters["include_raw_content"] =
    settings.includeRawContent === "false" ? false : settings.includeRawContent;

  return {
    include_answer: settings.includeAnswer,
    include_favicon: settings.includeFavicon,
    include_images: settings.includeImages,
    include_raw_content: rawContent,
    max_results: settings.maxResults,
    search_depth: settings.searchDepth,
  };
}

/**
 * Create an MCP client connected to Tavily's hosted Streamable-HTTP MCP
 * server. The caller must call `close()` after the stream finishes to release
 * the underlying HTTP connection.
 *
 * Returns `null` when Tavily is not configured (no api key) so callers can
 * skip registering the tools.
 */
export async function openTavilyMCP(): Promise<TavilyMCPSession | null> {
  const settings = getWebSearchToolConfig();
  const apiKey = settings.apiKey?.trim();

  if (!(settings.enabled && apiKey)) {
    return null;
  }

  const url = new URL(TAVILY_MCP_ENDPOINT);
  url.searchParams.set("tavilyApiKey", apiKey);

  const defaultParameters = buildDefaultParameters(settings);
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: {
        DEFAULT_PARAMETERS: JSON.stringify(defaultParameters),
      },
    },
  });
  const client = await withTimeout(
    createMCPClient({ transport }),
    CONNECT_TIMEOUT_MS,
    "Tavily MCP connect"
  );

  try {
    const tools = (await withTimeout(
      client.tools(),
      CONNECT_TIMEOUT_MS,
      "Tavily MCP tools"
    )) as Record<string, unknown>;

    return {
      close: async () => {
        try {
          await client.close();
        } catch {
          /* ignore close errors */
        }
      },
      toolNames: Object.keys(tools),
      tools,
    };
  } catch (error) {
    try {
      await client.close();
    } catch {
      /* ignore */
    }
    throw error;
  }
}
