"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { replaceChatMessages } from "@/app/(chat)/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useActiveChat } from "@/hooks/use-active-chat";
import { useCanvas } from "@/hooks/use-canvas";
import type { Attachment, ChatMessage } from "@/lib/types";
import { cn, generateUUID } from "@/lib/utils";
import { ActivityWorkspace } from "./activity-workspace";
import { CanvasWorkspace } from "./canvas-workspace";
import { ChatHeader } from "./chat-header";
import { submitEditedMessage } from "./message-editor";
import { Messages } from "./messages";
import { MultimodalInput } from "./multimodal-input";

const CANVAS_STATE_STORAGE_PREFIX = "sakura-canvas-state:";
const CHAT_BRANCH_STORAGE_PREFIX = "sakura-chat-branches:";

type ChatBranch = {
  createdAt: string;
  id: string;
  messages: ChatMessage[];
};

type ChatBranchGroup = {
  activeBranchId: string;
  branches: ChatBranch[];
  messageId: string;
};

function createBranchId() {
  return generateUUID();
}

function cloneChatMessages(messages: ChatMessage[]) {
  return JSON.parse(JSON.stringify(messages)) as ChatMessage[];
}

function areMessagesEqual(left: ChatMessage[], right: ChatMessage[]) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function createEditedMessage(message: ChatMessage, text: string): ChatMessage {
  const fileParts = message.parts.filter((part) => part.type === "file");

  return {
    ...message,
    parts: [...fileParts, { type: "text" as const, text }],
  };
}

function getBranchIndex(group: ChatBranchGroup) {
  return Math.max(
    0,
    group.branches.findIndex((branch) => branch.id === group.activeBranchId)
  );
}

export function ChatShell() {
  const {
    chatId,
    messages,
    setMessages,
    sendMessage,
    status,
    stop,
    regenerate,
    input,
    setInput,
    visibilityType,
    isReadonly,
    isLoading,
    votes,
    currentModelId,
    setCurrentModelId,
    showCreditCardAlert,
    setShowCreditCardAlert,
  } = useActiveChat();

  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(
    null
  );
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [branchGroups, setBranchGroups] = useState<ChatBranchGroup[]>([]);
  const canvas = useCanvas();
  const {
    activeCanvasId,
    activePanel,
    canvases,
    isActivityVisible,
    isCanvasVisible,
    resetCanvas,
    restoreCanvasState,
  } = canvas;
  const isRightPanelVisible = isActivityVisible || isCanvasVisible;

  const stopRef = useRef(stop);
  stopRef.current = stop;

  const activeBranchRef = useRef<{
    branchId: string;
    messageId: string;
  } | null>(null);
  const restoredCanvasStateChatRef = useRef<string | null>(null);
  const restoredBranchStateChatRef = useRef<string | null>(null);
  useEffect(() => {
    restoredCanvasStateChatRef.current = null;
    restoredBranchStateChatRef.current = null;
    activeBranchRef.current = null;
    stopRef.current();
    setEditingMessage(null);
    setAttachments([]);
    resetCanvas();

    const storedCanvasState = localStorage.getItem(
      `${CANVAS_STATE_STORAGE_PREFIX}${chatId}`
    );
    if (storedCanvasState) {
      try {
        restoreCanvasState(JSON.parse(storedCanvasState));
      } catch {
        localStorage.removeItem(`${CANVAS_STATE_STORAGE_PREFIX}${chatId}`);
      }
    }

    const storedBranchState = localStorage.getItem(
      `${CHAT_BRANCH_STORAGE_PREFIX}${chatId}`
    );
    if (storedBranchState) {
      try {
        setBranchGroups(JSON.parse(storedBranchState));
      } catch {
        setBranchGroups([]);
        localStorage.removeItem(`${CHAT_BRANCH_STORAGE_PREFIX}${chatId}`);
      }
    } else {
      setBranchGroups([]);
    }

    queueMicrotask(() => {
      restoredCanvasStateChatRef.current = chatId;
      restoredBranchStateChatRef.current = chatId;
    });
  }, [chatId, resetCanvas, restoreCanvasState]);

  useEffect(() => {
    if (restoredCanvasStateChatRef.current !== chatId) {
      return;
    }

    const storageKey = `${CANVAS_STATE_STORAGE_PREFIX}${chatId}`;
    if (canvases.length === 0) {
      localStorage.removeItem(storageKey);
      return;
    }

    localStorage.setItem(
      storageKey,
      JSON.stringify({
        activeCanvasId,
        canvases,
      })
    );
  }, [activeCanvasId, canvases, chatId]);

  useEffect(() => {
    if (restoredBranchStateChatRef.current !== chatId) {
      return;
    }

    const storageKey = `${CHAT_BRANCH_STORAGE_PREFIX}${chatId}`;
    if (branchGroups.length === 0) {
      localStorage.removeItem(storageKey);
      return;
    }

    localStorage.setItem(storageKey, JSON.stringify(branchGroups));
  }, [branchGroups, chatId]);

  useEffect(() => {
    const activeBranch = activeBranchRef.current;

    if (!(activeBranch && (status === "ready" || status === "error"))) {
      return;
    }

    const snapshot = cloneChatMessages(messages);
    const activeGroup = branchGroups.find(
      (group) => group.messageId === activeBranch.messageId
    );
    const foregroundBranch =
      activeGroup?.activeBranchId === activeBranch.branchId
        ? null
        : activeGroup?.branches.find(
            (branch) => branch.id === activeGroup.activeBranchId
          );

    setBranchGroups((currentGroups) => {
      let didChange = false;
      const nextGroups = currentGroups.map((group) => {
        if (group.messageId !== activeBranch.messageId) {
          return group;
        }

        const nextBranches = group.branches.map((branch) => {
          if (branch.id !== activeBranch.branchId) {
            return branch;
          }

          if (areMessagesEqual(branch.messages, snapshot)) {
            return branch;
          }

          didChange = true;
          return { ...branch, messages: snapshot };
        });

        return {
          ...group,
          branches: nextBranches,
        };
      });

      return didChange ? nextGroups : currentGroups;
    });

    if (foregroundBranch) {
      const foregroundMessages = cloneChatMessages(foregroundBranch.messages);
      activeBranchRef.current = {
        branchId: foregroundBranch.id,
        messageId: activeBranch.messageId,
      };
      setMessages(foregroundMessages);
      replaceChatMessages({ chatId, messages: foregroundMessages }).catch(
        () => {
          toast.error("分支已在本地切换，但同步到数据库失败。");
        }
      );
    }
  }, [branchGroups, chatId, messages, setMessages, status]);

  const createEditBranch = useCallback(
    (message: ChatMessage, text: string) => {
      const messageIndex = messages.findIndex((item) => item.id === message.id);
      if (messageIndex === -1) {
        return;
      }

      const now = new Date().toISOString();
      const originalSnapshot = cloneChatMessages(messages);
      const editedSnapshot = [
        ...cloneChatMessages(messages.slice(0, messageIndex)),
        createEditedMessage(message, text),
      ];
      const editedBranchId = createBranchId();

      activeBranchRef.current = {
        branchId: editedBranchId,
        messageId: message.id,
      };

      setBranchGroups((currentGroups) => {
        const existingGroup = currentGroups.find(
          (group) => group.messageId === message.id
        );

        if (!existingGroup) {
          return [
            ...currentGroups,
            {
              activeBranchId: editedBranchId,
              branches: [
                {
                  createdAt: now,
                  id: createBranchId(),
                  messages: originalSnapshot,
                },
                {
                  createdAt: now,
                  id: editedBranchId,
                  messages: editedSnapshot,
                },
              ],
              messageId: message.id,
            },
          ];
        }

        const currentBranchIndex = getBranchIndex(existingGroup);
        const currentBranchId =
          existingGroup.branches[currentBranchIndex]?.id ??
          existingGroup.activeBranchId;

        return currentGroups.map((group) => {
          if (group.messageId !== message.id) {
            return group;
          }

          return {
            ...group,
            activeBranchId: editedBranchId,
            branches: [
              ...group.branches.map((branch) =>
                branch.id === currentBranchId
                  ? { ...branch, messages: originalSnapshot }
                  : branch
              ),
              {
                createdAt: now,
                id: editedBranchId,
                messages: editedSnapshot,
              },
            ],
          };
        });
      });
    },
    [messages]
  );

  const switchBranch = useCallback(
    (messageId: string, direction: "next" | "previous") => {
      const group = branchGroups.find((item) => item.messageId === messageId);
      if (!(group && group.branches.length > 1)) {
        return;
      }

      const currentIndex = getBranchIndex(group);
      const nextIndex =
        direction === "next"
          ? (currentIndex + 1) % group.branches.length
          : (currentIndex - 1 + group.branches.length) % group.branches.length;
      const nextBranch = group.branches[nextIndex];

      if (!nextBranch) {
        return;
      }

      const nextMessages = cloneChatMessages(nextBranch.messages);
      const isGenerating = status === "submitted" || status === "streaming";
      canvas.closeActivity();
      canvas.setCanvasVisible(false);

      if (isGenerating) {
        setBranchGroups((currentGroups) =>
          currentGroups.map((currentGroup) =>
            currentGroup.messageId === messageId
              ? { ...currentGroup, activeBranchId: nextBranch.id }
              : currentGroup
          )
        );
        return;
      }

      activeBranchRef.current = {
        branchId: nextBranch.id,
        messageId,
      };
      setMessages(nextMessages);
      setBranchGroups((currentGroups) =>
        currentGroups.map((currentGroup) =>
          currentGroup.messageId === messageId
            ? { ...currentGroup, activeBranchId: nextBranch.id }
            : currentGroup
        )
      );
      replaceChatMessages({ chatId, messages: nextMessages }).catch(() => {
        toast.error("分支已在本地切换，但同步到数据库失败。");
      });
    },
    [branchGroups, canvas, chatId, setMessages, status]
  );

  const getMessageBranchState = useCallback(
    (message: ChatMessage) => {
      if (message.role !== "user") {
        return;
      }

      const group = branchGroups.find((item) => item.messageId === message.id);
      if (!(group && group.branches.length > 1)) {
        return;
      }

      return {
        currentIndex: getBranchIndex(group),
        onNext: () => switchBranch(message.id, "next"),
        onPrevious: () => switchBranch(message.id, "previous"),
        total: group.branches.length,
      };
    },
    [branchGroups, switchBranch]
  );

  const displayMessages = useMemo(() => {
    const activeBranch = activeBranchRef.current;
    if (!activeBranch) {
      return messages;
    }

    const group = branchGroups.find(
      (item) => item.messageId === activeBranch.messageId
    );
    if (!(group && group.activeBranchId !== activeBranch.branchId)) {
      return messages;
    }

    return (
      group.branches.find((branch) => branch.id === group.activeBranchId)
        ?.messages ?? messages
    );
  }, [branchGroups, messages]);

  return (
    <>
      <div className="flex h-dvh w-full flex-row overflow-hidden">
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col bg-sidebar",
            activePanel === "canvas" && "lg:w-[42%] lg:flex-none xl:w-[40%]"
          )}
        >
          <ChatHeader
            chatId={chatId}
            isReadonly={isReadonly}
            selectedVisibilityType={visibilityType}
          />

          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background md:rounded-tl-[12px] md:border-t md:border-l md:border-border/40">
            <Messages
              chatId={chatId}
              getMessageBranchState={getMessageBranchState}
              isCanvasVisible={isRightPanelVisible}
              isLoading={isLoading}
              isReadonly={isReadonly}
              messages={displayMessages}
              onEditMessage={(msg) => {
                const text = msg.parts
                  ?.filter((p) => p.type === "text")
                  .map((p) => p.text)
                  .join("");
                setInput(text ?? "");
                setEditingMessage(msg);
              }}
              regenerate={regenerate}
              selectedModelId={currentModelId}
              setMessages={setMessages}
              status={status}
              votes={votes}
            />

            <div className="sticky bottom-0 z-1 mx-auto flex w-full max-w-4xl gap-2 border-t-0 bg-background px-2 pb-3 md:px-4 md:pb-4">
              {!isReadonly && (
                <MultimodalInput
                  attachments={attachments}
                  chatId={chatId}
                  editingMessage={editingMessage}
                  input={input}
                  isLoading={isLoading}
                  messages={displayMessages}
                  onCancelEdit={() => {
                    setEditingMessage(null);
                    setInput("");
                  }}
                  onModelChange={setCurrentModelId}
                  selectedModelId={currentModelId}
                  selectedVisibilityType={visibilityType}
                  sendMessage={
                    editingMessage
                      ? async () => {
                          const msg = editingMessage;
                          const text = input;
                          setEditingMessage(null);
                          createEditBranch(msg, text);
                          await submitEditedMessage({
                            message: msg,
                            text,
                            setMessages,
                            regenerate,
                          });
                          setInput("");
                        }
                      : sendMessage
                  }
                  setAttachments={setAttachments}
                  setInput={setInput}
                  setMessages={setMessages}
                  status={status}
                  stop={stop}
                />
              )}
            </div>
          </div>
        </div>

        {isActivityVisible && <ActivityWorkspace />}
        {isCanvasVisible && <CanvasWorkspace />}
      </div>

      <AlertDialog
        onOpenChange={setShowCreditCardAlert}
        open={showCreditCardAlert}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>需要启用 AI Gateway</AlertDialogTitle>
            <AlertDialogDescription>
              当前配置需要启用 Vercel AI Gateway 后才能继续调用模型。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                window.open(
                  "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai%3Fmodal%3Dadd-credit-card",
                  "_blank"
                );
                window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`;
              }}
            >
              去启用
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
