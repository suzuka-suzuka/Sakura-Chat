"use server";

import { generateText, type UIMessage } from "ai";
import { cookies } from "next/headers";
import { auth } from "@/app/(auth)/auth";
import type { VisibilityType } from "@/components/chat/visibility-selector";
import { titlePrompt } from "@/lib/ai/prompts";
import { getTitleModel } from "@/lib/ai/providers";
import {
  deleteMessagesByChatIdAfterTimestamp,
  getChatById,
  getMessageById,
  saveMessages,
  updateChatVisibilityById,
} from "@/lib/db/queries";
import type { ChatMessage } from "@/lib/types";
import { getTextFromMessage } from "@/lib/utils";

export async function saveChatModelAsCookie(model: string) {
  const cookieStore = await cookies();
  cookieStore.set("chat-model", model);
}

export async function generateTitleFromUserMessage({
  message,
}: {
  message: UIMessage;
}) {
  const { text } = await generateText({
    model: getTitleModel(),
    system: titlePrompt,
    prompt: getTextFromMessage(message),
  });
  return text
    .replace(/^[#*"\s]+/, "")
    .replace(/["]+$/, "")
    .trim();
}

export async function deleteTrailingMessages({ id }: { id: string }) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("未登录");
  }

  const [message] = await getMessageById({ id });
  if (!message) {
    throw new Error("消息不存在");
  }

  const chat = await getChatById({ id: message.chatId });
  if (!chat || chat.userId !== session.user.id) {
    throw new Error("无权访问");
  }

  await deleteMessagesByChatIdAfterTimestamp({
    chatId: message.chatId,
    timestamp: message.createdAt,
  });
}

export async function replaceChatMessages({
  chatId,
  messages,
}: {
  chatId: string;
  messages: ChatMessage[];
}) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("未登录");
  }

  const chat = await getChatById({ id: chatId });
  if (!chat || chat.userId !== session.user.id) {
    throw new Error("无权访问");
  }

  await deleteMessagesByChatIdAfterTimestamp({
    chatId,
    timestamp: new Date(0),
  });

  if (messages.length === 0) {
    return;
  }

  await saveMessages({
    messages: messages.map((message) => ({
      attachments: [],
      chatId,
      createdAt: message.metadata?.createdAt
        ? new Date(message.metadata.createdAt)
        : new Date(),
      id: message.id,
      parts: message.parts,
      role: message.role,
    })),
  });
}

export async function updateChatVisibility({
  chatId,
  visibility,
}: {
  chatId: string;
  visibility: VisibilityType;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("未登录");
  }

  const chat = await getChatById({ id: chatId });
  if (!chat || chat.userId !== session.user.id) {
    throw new Error("无权访问");
  }

  await updateChatVisibilityById({ chatId, visibility });
}
