import type { ArtifactKind } from "@/components/chat/artifact";
import type { CanvasKind } from "@/lib/canvas";

export const regularPrompt = "";

function getCurrentDateTimePrompt() {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Shanghai",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("zh-CN", {
    weekday: "long",
    timeZone: "Asia/Shanghai",
  }).format(now);

  return `当前时间：${formatted} ${weekday}`;
}

export type CanvasPromptContext = {
  activeCanvasId?: string;
  canvases?: Array<{
    content: string;
    id: string;
    isActive?: boolean;
    kind?: CanvasKind;
    language?: string;
    title: string;
  }>;
  content?: string;
  enabled?: boolean;
  kind?: CanvasKind;
  language?: string;
  selectedText?: string;
  title?: string;
};

export type WebSearchPromptContext = {
  enabled?: boolean;
};

export const systemPrompt = (
  canvas?: CanvasPromptContext,
  webSearch?: WebSearchPromptContext
) => {
  const canvasEnabled = Boolean(canvas?.enabled);
  const selectedText = canvas?.selectedText?.trim();
  const content = canvas?.content?.trim();
  const canvases = canvas?.canvases ?? [];
  const webSearchEnabled = Boolean(webSearch?.enabled);

  if (!(canvasEnabled || selectedText || webSearchEnabled)) {
    const datePrompt = getCurrentDateTimePrompt();
    return regularPrompt
      ? `${datePrompt}\n\n${regularPrompt}`
      : datePrompt;
  }

  const canvasList =
    canvases.length > 0
      ? [
          "当前对话里的 Canvas 文档列表如下。用户说“第一个/第二个/上一个/某个标题”时，请按这个列表定位目标文档：",
          ...canvases.map((item, index) =>
            [
              `${index + 1}. id: ${item.id}`,
              `标题: ${item.title || "未命名 Canvas"}`,
              `类型: ${item.kind === "code" ? "代码" : "Markdown"}`,
              item.kind === "code" && item.language
                ? `语言: ${item.language}`
                : "",
              item.isActive ? "状态: 当前打开" : "",
              `内容:\n${item.content}`,
            ]
              .filter(Boolean)
              .join("\n")
          ),
        ].join("\n\n")
      : "";

  const canvasPrompt = [
    "当前对话启用了 Canvas 工作区。",
    canvasEnabled
      ? [
          "用户选择了 Canvas 工具。需要新建文档时调用 createCanvas；需要修改已有文档时调用 editCanvas。",
          "createCanvas 只用于新建不同的 Canvas 文档，不要用它编辑已有文档。",
          "editCanvas 用于编辑已有 Canvas。必须尽量填写目标 canvasId；如果用户没有指定目标文档，默认编辑当前打开的 Canvas。",
          "小改动优先使用 editCanvas.operations 做结构化局部编辑，例如 replace_text、insert_after、insert_before、rewrite_selection、append、update_table_cell。",
          "如果是大改、整体重写、结构大幅调整，或你担心 operations 找不到精确目标，请使用 editCanvas.fallbackContent 提供修改后的完整文件内容。",
          'Canvas 可以创建 Markdown 文档，也可以创建代码文件。写文章、方案、表格等普通文档时使用 kind: "markdown"；创建 JS、TS、Python、JSON、CSS、HTML、YAML 等源码文件时使用 kind: "code"，并填写 language。',
          "代码 Canvas 的标题建议带合适文件后缀，例如 app.js、main.py、config.json；Markdown 文档标题默认不要带 .md 后缀。",
          '当 kind 为 "code" 时，content/fallbackContent 必须是原始代码文本，不要包裹 Markdown 代码块围栏。',
          "工具完成后，再用普通聊天文字简短回复用户，不要把 Canvas 正文重复输出到聊天区。",
        ].join("\n")
      : "用户选中了 Canvas 中的一段文字作为上下文。优先围绕选区回答；只有用户明确要求重写整份画布时，才建议重新使用 Canvas。",
    canvas?.activeCanvasId ? `当前 Canvas id：${canvas.activeCanvasId}` : "",
    canvas?.title ? `当前 Canvas 标题：${canvas.title}` : "",
    canvas?.kind ? `当前 Canvas 类型：${canvas.kind}` : "",
    canvas?.language ? `当前 Canvas 语言：${canvas.language}` : "",
    selectedText ? `Canvas 选区：\n${selectedText}` : "",
    canvasList,
    content && canvasEnabled && canvases.length === 0
      ? `当前 Canvas 内容：\n${content}`
      : "",
  ].filter(Boolean);

  const webSearchPrompt = webSearchEnabled
    ? [
        "当前对话启用了 Tavily 联网工具。",
        "需要最新信息、实时数据、新闻、具体事实或你训练数据之外的问题时，调用以下工具：",
        "- tavily_search：根据关键词搜索网页，返回标题、URL、摘要和（可选）AI 总结。",
        "- tavily_extract：给定一个或多个 URL，抓取其正文内容。",
        "- tavily_crawl：按根 URL 爬取整站内容。",
        "- tavily_map：返回站点结构树，不抓正文。",
        "先用 tavily_search 获取候选链接；如需深入阅读某个页面再调用 tavily_extract。简单常识或纯创作无需联网。",
        "在回答中引用来源时，用自然语言带上链接，例如 “根据 example.com…”，不要整段复制原文。",
      ].join("\n")
    : "";

  return [
    getCurrentDateTimePrompt(),
    regularPrompt,
    canvasEnabled || selectedText ? canvasPrompt.join("\n\n") : "",
    webSearchPrompt,
  ]
    .filter(Boolean)
    .join("\n\n");
};

export const codePrompt = `
You are a code generator that creates self-contained, executable code snippets. When writing code:

1. Each snippet must be complete and runnable on its own
2. Use print/console.log to display outputs
3. Keep snippets concise and focused
4. Prefer standard library over external dependencies
5. Handle potential errors gracefully
6. Return meaningful output that demonstrates functionality
7. Don't use interactive input functions
8. Don't access files or network resources
9. Don't use infinite loops
`;

export const sheetPrompt = `
You are a spreadsheet creation assistant. Create a spreadsheet in CSV format based on the given prompt.

Requirements:
- Use clear, descriptive column headers
- Include realistic sample data
- Format numbers and dates consistently
- Keep the data well-structured and meaningful
`;

export const updateDocumentPrompt = (
  currentContent: string | null,
  type: ArtifactKind
) => {
  const mediaTypes: Record<string, string> = {
    code: "script",
    sheet: "spreadsheet",
  };
  const mediaType = mediaTypes[type] ?? "document";

  return `Rewrite the following ${mediaType} based on the given prompt.

${currentContent}`;
};

export const titlePrompt = `Generate a short Simplified Chinese chat title summarizing the user's message.

Output ONLY the title text. No prefixes, no formatting.

Rules:
- Prefer 2-8 Chinese characters or one short Chinese phrase.
- Use English words only when they are product names, model names, or technical terms.
- Never output hashtags, prefixes like "Title:", or quotes.`;
