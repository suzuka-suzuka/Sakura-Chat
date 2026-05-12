"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  Code2Icon,
  FileTextIcon,
} from "lucide-react";
import { Fragment, memo, useEffect, useMemo, useState } from "react";
import { type ActivityTimelineItem, useCanvas } from "@/hooks/use-canvas";
import { useSmoothedText } from "@/hooks/use-smoothed-text";
import {
  normalizeCanvasKind,
  normalizeCanvasLanguage,
  normalizeCanvasTitle,
} from "@/lib/canvas";
import type { Vote } from "@/lib/db/schema";
import type { ChatMessage } from "@/lib/types";
import { cn, sanitizeText } from "@/lib/utils";
import { MessageContent, MessageResponse } from "../ai-elements/message";
import { Shimmer } from "../ai-elements/shimmer";
import { SparklesIcon } from "./icons";
import { MessageActions } from "./message-actions";
import { retryAssistantMessage } from "./message-editor";
import { MessageReasoning } from "./message-reasoning";
import { PreviewAttachment } from "./preview-attachment";

function SmoothedMessageResponse({
  isStreaming,
  text,
}: {
  isStreaming: boolean;
  text: string;
}) {
  const smoothedText = useSmoothedText(text, isStreaming);

  return (
    <MessageResponse isStreaming={isStreaming}>{smoothedText}</MessageResponse>
  );
}

function isCanvasToolPart(part: ChatMessage["parts"][number]) {
  return part.type === "tool-createCanvas" || part.type === "tool-editCanvas";
}

function getDynamicToolName(part: ChatMessage["parts"][number]) {
  if (part.type === "dynamic-tool") {
    return (part as { toolName?: string }).toolName ?? "";
  }
  return "";
}

function isWebSearchToolPart(part: ChatMessage["parts"][number]) {
  if (part.type === "tool-webSearch") {
    return true;
  }
  return (
    part.type === "dynamic-tool" && getDynamicToolName(part) === "tavily_search"
  );
}

function isTavilyExtractToolPart(part: ChatMessage["parts"][number]) {
  return (
    part.type === "dynamic-tool" &&
    getDynamicToolName(part) === "tavily_extract"
  );
}

function isTavilyCrawlToolPart(part: ChatMessage["parts"][number]) {
  if (part.type !== "dynamic-tool") {
    return false;
  }
  const name = getDynamicToolName(part);
  return (
    name === "tavily_crawl" ||
    name === "tavily_map" ||
    name === "tavily_research"
  );
}

function isTavilyToolPart(part: ChatMessage["parts"][number]) {
  return (
    isWebSearchToolPart(part) ||
    isTavilyExtractToolPart(part) ||
    isTavilyCrawlToolPart(part)
  );
}

function isVisibleToolPart(part: ChatMessage["parts"][number]) {
  if (isCanvasToolPart(part) || isTavilyToolPart(part)) {
    return true;
  }

  return part.type.startsWith("tool-") || part.type === "dynamic-tool";
}

function isAgentTracePart(part: ChatMessage["parts"][number]) {
  return (
    (part.type === "reasoning" && part.text?.trim().length > 0) ||
    isVisibleToolPart(part)
  );
}

function isThinkingTimingPart(part: ChatMessage["parts"][number]) {
  return part.type === "reasoning" || isVisibleToolPart(part);
}

function isLatestThinkingPhase(parts: ChatMessage["parts"]) {
  for (let index = parts.length - 1; index >= 0; index--) {
    const part = parts[index];

    if (part.type === "text" && sanitizeText(part.text).trim().length > 0) {
      return false;
    }

    if (isThinkingTimingPart(part)) {
      return true;
    }
  }

  return false;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("zh-CN").format(value);
}

function getReasoningTitleAndBody(text: string) {
  const trimmedText = text.trim();

  if (!trimmedText) {
    return { title: "思考" };
  }

  return { body: trimmedText, title: "思考" };
}

function getToolCallId(part: ChatMessage["parts"][number], index: number) {
  return (part as { toolCallId?: string }).toolCallId ?? String(index);
}

function getCanvasToolTitle(part: ChatMessage["parts"][number]) {
  const input = (part as { input?: { title?: unknown } }).input;
  const output = (part as { output?: { title?: unknown } }).output;

  return normalizeCanvasTitle(output?.title ?? input?.title);
}

function getCanvasToolAction(part: ChatMessage["parts"][number]) {
  const input = (part as { input?: { action?: unknown } }).input;
  const output = (part as { output?: { action?: unknown } }).output;
  const action = output?.action ?? input?.action;

  if (part.type === "tool-editCanvas" || action === "update") {
    return "更新";
  }

  return "创建";
}

function buildCanvasToolActivityItem(
  part: ChatMessage["parts"][number],
  index: number
): ActivityTimelineItem {
  const title = getCanvasToolTitle(part);
  const quotedTitle = `Canvas「${title}」`;
  const actionText = getCanvasToolAction(part);
  const id = `canvas-${getToolCallId(part, index)}`;

  if (!isCanvasToolPart(part)) {
    return {
      id,
      status: "pending",
      title: "正在调用 Canvas",
      tool: "canvas",
      type: "tool",
    };
  }

  if (part.state === "output-available") {
    const output = part.output as {
      content?: unknown;
      title?: unknown;
    };
    const contentLength =
      typeof output.content === "string" ? output.content.trim().length : 0;

    return {
      id,
      result: contentLength
        ? `已写入 ${formatNumber(contentLength)} 字。`
        : `Canvas 已${actionText}。`,
      status: "done",
      title: `${actionText} ${quotedTitle}`,
      tool: "canvas",
      type: "tool",
    };
  }

  if (part.state === "output-error") {
    return {
      id,
      result: part.errorText || `Canvas ${actionText}失败`,
      status: "error",
      title: `${actionText} ${quotedTitle} 失败`,
      tool: "canvas",
      type: "tool",
    };
  }

  if (part.state === "input-available") {
    return {
      id,
      status: "pending",
      title: `正在${actionText} ${quotedTitle}`,
      tool: "canvas",
      type: "tool",
    };
  }

  return {
    id,
    status: "pending",
    title: `正在${actionText} Canvas`,
    tool: "canvas",
    type: "tool",
  };
}

function buildGenericToolActivityItem(
  part: ChatMessage["parts"][number],
  index: number
): ActivityTimelineItem {
  const id = `tool-${getToolCallId(part, index)}`;
  const toolName =
    part.type === "dynamic-tool"
      ? ((part as { toolName?: string }).toolName ?? "工具")
      : part.type.replace(/^tool-/, "");
  const state = (part as { state?: string }).state;

  if (state === "output-error") {
    return {
      id,
      result:
        (part as { errorText?: string }).errorText || `${toolName} 调用失败`,
      status: "error",
      title: `调用 ${toolName} 失败`,
      type: "tool",
    };
  }

  if (state === "output-available") {
    return {
      id,
      result: "工具已返回结果。",
      status: "done",
      title: `调用 ${toolName}`,
      type: "tool",
    };
  }

  return {
    id,
    status: "pending",
    title: `正在调用 ${toolName}`,
    type: "tool",
  };
}

function getWebSearchQuery(part: ChatMessage["parts"][number]) {
  const input = (part as { input?: { query?: unknown } }).input;
  const output = (part as { output?: Record<string, unknown> }).output;
  const structured =
    (output?.structuredContent as Record<string, unknown>) ?? output;
  const query = structured?.query ?? input?.query;

  return typeof query === "string" ? query : "";
}

function getTavilyToolLabel(part: ChatMessage["parts"][number]) {
  if (isWebSearchToolPart(part)) {
    return "联网搜索";
  }
  const name = getDynamicToolName(part);
  if (name === "tavily_extract") {
    return "正文提取";
  }
  if (name === "tavily_crawl") {
    return "站点爬取";
  }
  if (name === "tavily_map") {
    return "站点地图";
  }
  if (name === "tavily_research") {
    return "深度研究";
  }
  return "Tavily";
}

function buildWebSearchToolActivityItem(
  part: ChatMessage["parts"][number],
  index: number
): ActivityTimelineItem {
  const id = `websearch-${getToolCallId(part, index)}`;
  const label = getTavilyToolLabel(part);
  const query = getWebSearchQuery(part);
  const quoted = query ? `「${query}」` : "";
  const state = (part as { state?: string }).state;

  if (state === "output-available") {
    const rawOutput = (
      part as {
        output?: {
          noResults?: unknown;
          results?: unknown;
          structuredContent?: unknown;
        };
      }
    ).output;
    const structured =
      (rawOutput as { structuredContent?: Record<string, unknown> } | undefined)
        ?.structuredContent ?? rawOutput;
    const results = Array.isArray(
      (structured as { results?: unknown } | undefined)?.results
    )
      ? ((structured as { results: unknown[] }).results as unknown[])
      : [];
    const noResults = (structured as { noResults?: unknown } | undefined)
      ?.noResults;
    const count = results.length;
    return {
      id,
      result:
        noResults || count === 0
          ? "没有找到相关结果。"
          : `已获取 ${count} 条结果。`,
      status: "done",
      title: `${label}${quoted}`,
      tool: "web-search",
      type: "tool",
    };
  }

  if (state === "output-error") {
    const errorText = (part as { errorText?: string }).errorText;
    return {
      id,
      result: errorText || `${label}失败`,
      status: "error",
      title: `${label}${quoted}失败`,
      tool: "web-search",
      type: "tool",
    };
  }

  return {
    id,
    status: "pending",
    title: query ? `正在${label}${quoted}` : `正在${label}`,
    tool: "web-search",
    type: "tool",
  };
}

function buildActivityTimelineItems(parts: ChatMessage["parts"]) {
  const items: ActivityTimelineItem[] = [];

  for (const [index, part] of parts.entries()) {
    if (part.type === "reasoning" && part.text?.trim()) {
      items.push({
        id: `thinking-${index}`,
        type: "thinking",
        ...getReasoningTitleAndBody(part.text),
      });
      continue;
    }

    if (isCanvasToolPart(part)) {
      items.push(buildCanvasToolActivityItem(part, index));
      continue;
    }

    if (isTavilyToolPart(part)) {
      items.push(buildWebSearchToolActivityItem(part, index));
      continue;
    }

    if (isVisibleToolPart(part)) {
      items.push(buildGenericToolActivityItem(part, index));
    }
  }

  return items;
}

export type MessageBranchState = {
  currentIndex: number;
  onNext: () => void;
  onPrevious: () => void;
  total: number;
};

const PurePreviewMessage = ({
  chatId: _chatId,
  message,
  vote: _vote,
  isLoading,
  setMessages,
  regenerate,
  isReadonly,
  requiresScrollPadding: _requiresScrollPadding,
  branchState,
  onEdit,
}: {
  chatId: string;
  message: ChatMessage;
  vote: Vote | undefined;
  isLoading: boolean;
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
  isReadonly: boolean;
  requiresScrollPadding: boolean;
  branchState?: MessageBranchState;
  onEdit?: (message: ChatMessage) => void;
}) => {
  const attachmentsFromMessage = message.parts.filter(
    (part) => part.type === "file"
  );

  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";

  const hasAnyContent = message.parts?.some(
    (part) =>
      (part.type === "text" && part.text?.trim().length > 0) ||
      (part.type === "reasoning" &&
        "text" in part &&
        part.text?.trim().length > 0) ||
      isVisibleToolPart(part)
  );
  const isThinking = isAssistant && isLoading && !hasAnyContent;

  const attachments = attachmentsFromMessage.length > 0 && (
    <div
      className="flex flex-row justify-end gap-2"
      data-testid={"message-attachments"}
    >
      {attachmentsFromMessage.map((attachment) => (
        <PreviewAttachment
          attachment={{
            name: attachment.filename ?? "file",
            contentType: attachment.mediaType,
            url: attachment.url,
          }}
          key={attachment.url}
        />
      ))}
    </div>
  );

  const activityItems = useMemo(
    () => buildActivityTimelineItems(message.parts),
    [message.parts]
  );
  const isThinkingActive =
    isAssistant && isLoading && isLatestThinkingPhase(message.parts);
  const firstAgentTraceIndex = message.parts.findIndex(isAgentTracePart);
  const shouldShowContinuedThinking = (index: number) =>
    isAssistant &&
    isLoading &&
    isThinkingActive &&
    index === message.parts.length - 1;

  const parts = message.parts?.map((part, index) => {
    const { type } = part;
    const key = `message-${message.id}-part-${index}`;
    const trace =
      activityItems.length > 0 && index === firstAgentTraceIndex ? (
        <MessageReasoning
          activityId={message.id}
          activityItems={activityItems}
          isLoading={isAssistant && isLoading}
          isThinkingActive={isThinkingActive}
          key={`${key}-trace`}
        />
      ) : null;

    if (type === "reasoning") {
      return trace;
    }

    if (type === "text") {
      const text = sanitizeText(part.text);

      return (
        <MessageContent
          className={cn("text-[15px] leading-7", {
            "w-fit max-w-[min(80%,56ch)] overflow-hidden break-words rounded-2xl rounded-br-lg border border-border/30 bg-gradient-to-br from-secondary to-muted px-3.5 py-2 shadow-[var(--shadow-card)]":
              message.role === "user",
          })}
          data-testid="message-content"
          key={key}
        >
          <SmoothedMessageResponse
            isStreaming={isAssistant && isLoading}
            text={text}
          />
        </MessageContent>
      );
    }

    if (isTavilyToolPart(part)) {
      const toolPart = part as {
        errorText?: string;
        state?: string;
      };

      // Results and errors are only surfaced via the activity trace on the
      // right. Inline we just keep a fluid shimmer while the tool is running
      // so the assistant doesn't look frozen.
      if (
        toolPart.state === "output-available" ||
        toolPart.state === "output-error"
      ) {
        return (
          <Fragment key={key}>
            {trace}
            {shouldShowContinuedThinking(index) && <ContinuedThinkingMessage />}
          </Fragment>
        );
      }

      const label = getTavilyToolLabel(part);
      const query = getWebSearchQuery(part);

      return (
        <Fragment key={key}>
          {trace}
          <TavilyRunningMessage label={label} query={query} />
        </Fragment>
      );
    }

    if (isCanvasToolPart(part)) {
      if (part.state === "output-available") {
        const output = part.output as {
          action?: unknown;
          canvasId?: unknown;
          content?: unknown;
          kind?: unknown;
          language?: unknown;
          title?: unknown;
        };

        if (typeof output.content !== "string") {
          return null;
        }

        return (
          <Fragment key={key}>
            {trace}
            <CanvasFileEntry
              action={output.action}
              canvasId={
                typeof output.canvasId === "string"
                  ? output.canvasId
                  : part.toolCallId
              }
              content={output.content}
              createdAt={message.metadata?.createdAt}
              kind={output.kind}
              language={output.language}
              title={output.title}
            />
            {shouldShowContinuedThinking(index) && <ContinuedThinkingMessage />}
          </Fragment>
        );
      }

      if (part.state === "output-error") {
        return (
          <Fragment key={key}>
            {trace}
            <CanvasWorkingMessage
              errorText={
                part.errorText || `Canvas ${getCanvasToolAction(part)}失败`
              }
            />
            {shouldShowContinuedThinking(index) && <ContinuedThinkingMessage />}
          </Fragment>
        );
      }

      return (
        <Fragment key={key}>
          {trace}
          <CanvasWorkingMessage actionText={getCanvasToolAction(part)} />
        </Fragment>
      );
    }

    return null;
  });

  const actions = !isReadonly && (
    <MessageActions
      isLoading={isLoading}
      key={`action-${message.id}`}
      message={message}
      onEdit={onEdit ? () => onEdit(message) : undefined}
      onRetry={
        isAssistant
          ? () =>
              retryAssistantMessage({
                message,
                regenerate,
                setMessages,
              })
          : undefined
      }
    />
  );

  const branchSwitcher = branchState && (
    <MessageBranchSwitcher branchState={branchState} />
  );

  const content = isThinking ? (
    <div className="flex h-7 items-center text-[15px] leading-7">
      <Shimmer className="font-medium" duration={1}>
        正在思考
      </Shimmer>
    </div>
  ) : (
    <>
      {attachments}
      {parts}
      {branchSwitcher}
      {actions}
    </>
  );

  return (
    <div
      className={cn(
        "group/message w-full",
        !isAssistant && "animate-[fade-up_0.25s_cubic-bezier(0.22,1,0.36,1)]"
      )}
      data-role={message.role}
      data-testid={`message-${message.role}`}
    >
      <div
        className={cn(
          isUser ? "flex flex-col items-end gap-2" : "flex items-start gap-3"
        )}
      >
        {isAssistant && (
          <div className="flex h-7 shrink-0 items-center">
            <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
              <SparklesIcon size={13} />
            </div>
          </div>
        )}
        {isAssistant ? (
          <div className="flex min-w-0 flex-1 flex-col gap-2">{content}</div>
        ) : (
          content
        )}
      </div>
    </div>
  );
};

export const PreviewMessage = memo(
  PurePreviewMessage,
  (prevProps, nextProps) =>
    prevProps.chatId === nextProps.chatId &&
    prevProps.message === nextProps.message &&
    prevProps.vote === nextProps.vote &&
    prevProps.isLoading === nextProps.isLoading &&
    prevProps.isReadonly === nextProps.isReadonly &&
    prevProps.requiresScrollPadding === nextProps.requiresScrollPadding &&
    prevProps.branchState === nextProps.branchState
);

function MessageBranchSwitcher({
  branchState,
}: {
  branchState: MessageBranchState;
}) {
  if (branchState.total <= 1) {
    return null;
  }

  return (
    <div className="flex items-center justify-end gap-1 text-muted-foreground text-xs">
      <button
        aria-label="上一分支"
        className="inline-flex size-6 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground"
        onClick={branchState.onPrevious}
        type="button"
      >
        <ChevronLeftIcon className="size-4" />
      </button>
      <span className="min-w-8 text-center tabular-nums">
        {branchState.currentIndex + 1}/{branchState.total}
      </span>
      <button
        aria-label="下一分支"
        className="inline-flex size-6 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground"
        onClick={branchState.onNext}
        type="button"
      >
        <ChevronRightIcon className="size-4" />
      </button>
    </div>
  );
}

export const ThinkingMessage = () => {
  return (
    <div
      className="group/message w-full"
      data-role="assistant"
      data-testid="message-assistant-loading"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-7 shrink-0 items-center">
          <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground ring-1 ring-border/50">
            <SparklesIcon size={13} />
          </div>
        </div>

        <div className="flex h-7 items-center text-[15px] leading-7">
          <Shimmer className="font-medium" duration={1}>
            正在思考
          </Shimmer>
        </div>
      </div>
    </div>
  );
};

function CanvasWorkingMessage({
  errorText,
  actionText,
}: {
  errorText?: string;
  actionText?: string;
}) {
  if (errorText) {
    return (
      <div className="flex h-7 items-center text-[15px] leading-7 text-destructive">
        {errorText}
      </div>
    );
  }

  return (
    <div className="flex h-7 items-center text-[15px] leading-7">
      <Shimmer className="font-medium" duration={1}>
        {`正在${actionText || "更新"} Canvas`}
      </Shimmer>
    </div>
  );
}

function ContinuedThinkingMessage() {
  return (
    <div className="flex h-7 items-center text-[15px] leading-7">
      <Shimmer className="font-medium" duration={1}>
        正在思考
      </Shimmer>
    </div>
  );
}

function formatCanvasCreatedAt(createdAt?: string) {
  if (!createdAt) {
    return "";
  }

  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    day: "numeric",
    hour: "2-digit",
    hour12: false,
    minute: "2-digit",
    month: "numeric",
  }).format(date);
}

function CanvasFileEntry({
  action,
  canvasId,
  content,
  createdAt,
  kind,
  language,
  title,
}: {
  action?: unknown;
  canvasId?: string;
  content: string;
  createdAt?: string;
  kind?: unknown;
  language?: unknown;
  title: unknown;
}) {
  const canvas = useCanvas();
  const [fallbackCreatedAt, setFallbackCreatedAt] = useState("");
  const displayTitle = normalizeCanvasTitle(title);
  const displayKind = normalizeCanvasKind(kind);
  const displayLanguage = normalizeCanvasLanguage(language);
  const displayTime = formatCanvasCreatedAt(createdAt ?? fallbackCreatedAt);
  const metaItems = [
    displayKind === "code" ? (displayLanguage ?? "代码") : "",
    displayTime,
  ].filter(Boolean);

  useEffect(() => {
    if (!createdAt) {
      setFallbackCreatedAt(new Date().toISOString());
    }
  }, [createdAt]);

  return (
    <button
      aria-label={`打开 Canvas：${displayTitle}`}
      className={cn(
        "not-prose flex w-[min(100%,420px)] items-center gap-3 rounded-[18px] border border-border/60 bg-muted/55 p-4 text-left shadow-[var(--shadow-card)] transition-colors",
        "hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      )}
      onClick={() => {
        if (canvasId) {
          canvas.openCanvas(canvasId, {
            content,
            kind: displayKind,
            language: displayLanguage,
            title: displayTitle,
          });
        } else {
          canvas.applyCanvasVersion({
            action: action === "create" ? "create" : "update",
            content,
            kind: displayKind,
            language: displayLanguage,
            title: displayTitle,
          });
        }
        canvas.setSelectedText("");
        canvas.setCanvasVisible(true);
      }}
      type="button"
    >
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground">
        {displayKind === "code" ? (
          <Code2Icon className="size-5" />
        ) : (
          <FileTextIcon className="size-5" />
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate font-semibold text-[15px] text-foreground leading-6">
          {displayTitle}
        </div>
        {metaItems.length > 0 && (
          <div className="mt-0.5 text-muted-foreground text-sm leading-5">
            {metaItems.join(" · ")}
          </div>
        )}
      </div>
    </button>
  );
}

function TavilyRunningMessage({
  label,
  query,
}: {
  label: string;
  query?: string;
}) {
  return (
    <div className="flex h-7 items-center text-[15px] leading-7">
      <Shimmer className="font-medium" duration={1}>
        {query ? `正在${label}「${query}」` : `正在${label}`}
      </Shimmer>
    </div>
  );
}
