"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { usePathname } from "next/navigation";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import useSWR, { useSWRConfig } from "swr";
import { unstable_serialize } from "swr/infinite";
import { getChatHistoryPaginationKey } from "@/components/chat/sidebar-history";
import { toast } from "@/components/chat/toast";
import type { VisibilityType } from "@/components/chat/visibility-selector";
import { useAutoResume } from "@/hooks/use-auto-resume";
import { useCanvas } from "@/hooks/use-canvas";
import {
  normalizeCanvasKind,
  normalizeCanvasLanguage,
  normalizeCanvasTitle,
} from "@/lib/canvas";
import type { Vote } from "@/lib/db/schema";
import { ChatbotError } from "@/lib/errors";
import type { ChatMessage } from "@/lib/types";
import { fetcher, fetchWithErrorHandlers, generateUUID } from "@/lib/utils";

type ActiveChatContextValue = {
  chatId: string;
  messages: ChatMessage[];
  setMessages: UseChatHelpers<ChatMessage>["setMessages"];
  sendMessage: UseChatHelpers<ChatMessage>["sendMessage"];
  status: UseChatHelpers<ChatMessage>["status"];
  stop: UseChatHelpers<ChatMessage>["stop"];
  regenerate: UseChatHelpers<ChatMessage>["regenerate"];
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
  visibilityType: VisibilityType;
  isReadonly: boolean;
  isLoading: boolean;
  votes: Vote[] | undefined;
  currentModelId: string;
  setCurrentModelId: (id: string) => void;
  showCreditCardAlert: boolean;
  setShowCreditCardAlert: Dispatch<SetStateAction<boolean>>;
};

const ActiveChatContext = createContext<ActiveChatContextValue | null>(null);

function extractChatId(pathname: string): string | null {
  const match = pathname.match(/\/chat\/([^/]+)/);
  return match ? match[1] : null;
}

function getLatestCanvasToolOutput(messages: ChatMessage[]) {
  for (const message of messages.slice().reverse()) {
    if (message.role !== "assistant") {
      continue;
    }

    for (const part of message.parts.slice().reverse()) {
      if (
        !(part.type === "tool-createCanvas" || part.type === "tool-editCanvas")
      ) {
        continue;
      }

      if (part.state !== "output-available") {
        continue;
      }

      const output = part.output as {
        action?: unknown;
        canvasId?: unknown;
        title?: unknown;
        content?: unknown;
        kind?: unknown;
        language?: unknown;
      };

      if (typeof output.content !== "string") {
        continue;
      }

      return {
        action: (part.type === "tool-createCanvas" ? "create" : "update") as
          | "create"
          | "update",
        canvasId:
          typeof output.canvasId === "string" ? output.canvasId : undefined,
        content: output.content,
        kind: normalizeCanvasKind(output.kind),
        language: normalizeCanvasLanguage(output.language),
        title: normalizeCanvasTitle(output.title),
        toolCallId: part.toolCallId,
      };
    }
  }

  return null;
}

export function ActiveChatProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { mutate } = useSWRConfig();
  const canvas = useCanvas();
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;

  const chatIdFromUrl = extractChatId(pathname);
  const isNewChat = !chatIdFromUrl;
  const newChatIdRef = useRef(generateUUID());
  const prevPathnameRef = useRef(pathname);

  if (isNewChat && prevPathnameRef.current !== pathname) {
    newChatIdRef.current = generateUUID();
  }
  prevPathnameRef.current = pathname;

  const chatId = chatIdFromUrl ?? newChatIdRef.current;

  const [currentModelId, setCurrentModelId] = useState("");
  const currentModelIdRef = useRef(currentModelId);
  useEffect(() => {
    currentModelIdRef.current = currentModelId;
  }, [currentModelId]);

  const [input, setInput] = useState("");
  const [showCreditCardAlert, setShowCreditCardAlert] = useState(false);

  const { data: chatData, isLoading } = useSWR(
    isNewChat
      ? null
      : `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/messages?chatId=${chatId}`,
    fetcher,
    { revalidateOnFocus: false }
  );

  const initialMessages: ChatMessage[] = isNewChat
    ? []
    : (chatData?.messages ?? []);
  const visibility: VisibilityType = isNewChat
    ? "private"
    : (chatData?.visibility ?? "private");
  const appliedCanvasToolCallIdRef = useRef<string | null>(null);

  const {
    messages,
    setMessages,
    sendMessage,
    status,
    stop,
    regenerate,
    resumeStream,
  } = useChat<ChatMessage>({
    id: chatId,
    messages: initialMessages,
    experimental_throttle: 32,
    generateId: generateUUID,
    transport: new DefaultChatTransport({
      api: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/chat`,
      fetch: fetchWithErrorHandlers,
      prepareSendMessagesRequest(request) {
        const lastMessage = request.messages.at(-1);
        const currentCanvas = canvasRef.current;
        const selectedText = currentCanvas.selectedText.trim();
        const content = currentCanvas.content.trim();
        const canvases = currentCanvas.canvases
          .filter((canvas) => canvas.content.trim())
          .slice(0, 12)
          .map((canvas) => ({
            content: canvas.content.slice(0, 10_000),
            id: canvas.id,
            isActive: canvas.id === currentCanvas.activeCanvasId,
            kind: canvas.kind,
            language: canvas.language,
            title: normalizeCanvasTitle(canvas.title),
          }));
        const canvasPayload =
          currentCanvas.canvasToolEnabled || selectedText
            ? {
                activeCanvasId: currentCanvas.activeCanvasId ?? undefined,
                canvases,
                enabled: currentCanvas.canvasToolEnabled,
                kind: currentCanvas.kind,
                language: currentCanvas.language,
                title: currentCanvas.title,
                ...(currentCanvas.canvasToolEnabled &&
                  content && { content: content.slice(0, 20_000) }),
                ...(selectedText && {
                  selectedText: selectedText.slice(0, 5000),
                }),
              }
            : undefined;

        if (currentCanvas.canvasToolEnabled) {
          appliedCanvasToolCallIdRef.current =
            getLatestCanvasToolOutput(request.messages as ChatMessage[])
              ?.toolCallId ?? null;
        }

        const webSearchPayload = currentCanvas.webSearchToolEnabled
          ? { enabled: true }
          : undefined;

        return {
          body: {
            id: request.id,
            message: lastMessage,
            selectedChatModel: currentModelIdRef.current,
            selectedVisibilityType: visibility,
            ...(canvasPayload && { canvas: canvasPayload }),
            ...(webSearchPayload && { webSearch: webSearchPayload }),
            ...request.body,
          },
        };
      },
    }),
    onFinish: () => {
      mutate(unstable_serialize(getChatHistoryPaginationKey));
    },
    onError: (error) => {
      canvasRef.current.setPendingCanvasWrite(false);

      if (error.message?.includes("AI Gateway requires a valid credit card")) {
        setShowCreditCardAlert(true);
      } else if (error instanceof ChatbotError) {
        toast({ type: "error", description: error.message });
      } else {
        toast({
          type: "error",
          description: error.message || "抱歉，发生了一点问题。",
        });
      }
    },
  });

  useEffect(() => {
    if (canvas.pendingCanvasWrite) {
      return;
    }

    if (!(status === "ready" || status === "error")) {
      return;
    }

    appliedCanvasToolCallIdRef.current =
      getLatestCanvasToolOutput(messages)?.toolCallId ?? null;
  }, [canvas.pendingCanvasWrite, messages, status]);

  useEffect(() => {
    const isLiveCanvasWrite =
      canvas.pendingCanvasWrite ||
      status === "submitted" ||
      status === "streaming";

    if (!isLiveCanvasWrite) {
      return;
    }

    const canvasResult = getLatestCanvasToolOutput(messages);

    if (!canvasResult) {
      return;
    }

    if (appliedCanvasToolCallIdRef.current === canvasResult.toolCallId) {
      return;
    }

    appliedCanvasToolCallIdRef.current = canvasResult.toolCallId;
    canvas.applyCanvasVersion({
      action: canvasResult.action,
      canvasId: canvasResult.canvasId,
      content: canvasResult.content,
      kind: canvasResult.kind,
      language: canvasResult.language,
      title: normalizeCanvasTitle(canvasResult.title),
    });
    canvas.setCanvasVisible(true);
    canvas.setPendingCanvasWrite(false);
  }, [canvas, messages, status]);

  useEffect(() => {
    if (!canvas.pendingCanvasWrite) {
      return;
    }

    if (status === "submitted" || status === "streaming") {
      return;
    }

    canvas.setPendingCanvasWrite(false);
  }, [canvas, status]);

  const loadedChatIds = useRef(new Set<string>());

  if (isNewChat && !loadedChatIds.current.has(newChatIdRef.current)) {
    loadedChatIds.current.add(newChatIdRef.current);
  }

  useEffect(() => {
    if (loadedChatIds.current.has(chatId)) {
      return;
    }
    if (chatData?.messages) {
      loadedChatIds.current.add(chatId);
      setMessages(chatData.messages);
    }
  }, [chatId, chatData?.messages, setMessages]);

  const prevChatIdRef = useRef(chatId);
  useEffect(() => {
    if (prevChatIdRef.current !== chatId) {
      prevChatIdRef.current = chatId;
      if (isNewChat) {
        setMessages([]);
      }
    }
  }, [chatId, isNewChat, setMessages]);

  useEffect(() => {
    if (chatData && !isNewChat) {
      const cookieModel = document.cookie
        .split("; ")
        .find((row) => row.startsWith("chat-model="))
        ?.split("=")[1];
      if (cookieModel) {
        setCurrentModelId(decodeURIComponent(cookieModel));
      }
    }
  }, [chatData, isNewChat]);

  const hasAppendedQueryRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get("query");
    if (query && !hasAppendedQueryRef.current) {
      hasAppendedQueryRef.current = true;
      window.history.replaceState(
        {},
        "",
        `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/chat/${chatId}`
      );
      sendMessage({
        role: "user" as const,
        parts: [{ type: "text", text: query }],
      });
    }
  }, [sendMessage, chatId]);

  useAutoResume({
    autoResume: !isNewChat && !!chatData,
    initialMessages,
    resumeStream,
    setMessages,
  });

  const isReadonly = isNewChat ? false : (chatData?.isReadonly ?? false);

  const { data: votes } = useSWR<Vote[]>(
    !isReadonly && messages.length >= 2
      ? `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/vote?chatId=${chatId}`
      : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  const value = useMemo<ActiveChatContextValue>(
    () => ({
      chatId,
      messages,
      setMessages,
      sendMessage,
      status,
      stop,
      regenerate,
      input,
      setInput,
      visibilityType: visibility,
      isReadonly,
      isLoading: !isNewChat && isLoading,
      votes,
      currentModelId,
      setCurrentModelId,
      showCreditCardAlert,
      setShowCreditCardAlert,
    }),
    [
      chatId,
      messages,
      setMessages,
      sendMessage,
      status,
      stop,
      regenerate,
      input,
      visibility,
      isReadonly,
      isNewChat,
      isLoading,
      votes,
      currentModelId,
      showCreditCardAlert,
    ]
  );

  return (
    <ActiveChatContext.Provider value={value}>
      {children}
    </ActiveChatContext.Provider>
  );
}

export function useActiveChat() {
  const context = useContext(ActiveChatContext);
  if (!context) {
    throw new Error("useActiveChat must be used within ActiveChatProvider");
  }
  return context;
}
