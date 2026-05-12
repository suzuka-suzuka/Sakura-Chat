import { ipAddress } from "@vercel/functions";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  smoothStream,
  stepCountIs,
  streamText,
} from "ai";
import { checkBotId } from "botid/server";
import { after } from "next/server";
import { createResumableStreamContext } from "resumable-stream";
import { auth, type UserType } from "@/app/(auth)/auth";
import { getWebSearchToolConfig } from "@/lib/ai/config-store";
import { entitlementsByUserType } from "@/lib/ai/entitlements";
import {
  getDefaultModelId,
  getEnabledModelIds,
  getModelSettings,
} from "@/lib/ai/model-settings";
import { systemPrompt } from "@/lib/ai/prompts";
import { getLanguageModel } from "@/lib/ai/providers";
import { createCanvas } from "@/lib/ai/tools/create-canvas";
import { editCanvas } from "@/lib/ai/tools/edit-canvas";
import {
  openTavilyMCP,
  type TavilyMCPSession,
} from "@/lib/ai/tools/tavily-mcp";
import { isProductionEnvironment } from "@/lib/constants";
import {
  createStreamId,
  deleteChatById,
  getChatById,
  getMessageCountByUserId,
  getMessagesByChatId,
  saveChat,
  saveMessages,
  updateChatTitleById,
} from "@/lib/db/queries";
import type { DBMessage } from "@/lib/db/schema";
import { ChatbotError } from "@/lib/errors";
import { checkIpRateLimit } from "@/lib/ratelimit";
import type { ChatMessage } from "@/lib/types";
import { convertToUIMessages, generateUUID } from "@/lib/utils";
import { generateTitleFromUserMessage } from "../../actions";
import { type PostRequestBody, postRequestBodySchema } from "./schema";

export const maxDuration = 60;

const streamingChunker =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("zh-CN", { granularity: "word" })
    : "word";

function getStreamContext() {
  try {
    return createResumableStreamContext({ waitUntil: after });
  } catch (_) {
    return null;
  }
}

export { getStreamContext };

export async function POST(request: Request) {
  let requestBody: PostRequestBody;

  try {
    const json = await request.json();
    requestBody = postRequestBodySchema.parse(json);
  } catch (_) {
    return new ChatbotError("bad_request:api").toResponse();
  }

  try {
    const {
      canvas,
      id,
      message,
      selectedChatModel,
      selectedVisibilityType,
      webSearch: webSearchPayload,
    } = requestBody;

    const [, session] = await Promise.all([
      checkBotId().catch(() => null),
      auth(),
    ]);

    if (!session?.user) {
      return new ChatbotError("unauthorized:chat").toResponse();
    }

    const enabledModelIds = getEnabledModelIds();
    const defaultModelId = getDefaultModelId();
    const chatModel = enabledModelIds.has(selectedChatModel)
      ? selectedChatModel
      : defaultModelId;

    if (!chatModel) {
      return new ChatbotError("bad_request:api").toResponse();
    }

    await checkIpRateLimit(ipAddress(request));

    const userType: UserType = session.user.type;

    const messageCount = await getMessageCountByUserId({
      id: session.user.id,
      differenceInHours: 1,
    });

    if (messageCount > entitlementsByUserType[userType].maxMessagesPerHour) {
      return new ChatbotError("rate_limit:chat").toResponse();
    }

    const chat = await getChatById({ id });
    let messagesFromDb: DBMessage[] = [];
    let titlePromise: Promise<string> | null = null;

    if (chat) {
      if (chat.userId !== session.user.id) {
        return new ChatbotError("forbidden:chat").toResponse();
      }
      messagesFromDb = await getMessagesByChatId({ id });
    } else if (message?.role === "user") {
      await saveChat({
        id,
        userId: session.user.id,
        title: "新对话",
        visibility: selectedVisibilityType,
      });
      titlePromise = generateTitleFromUserMessage({ message });
    }

    if (!message) {
      return new ChatbotError("bad_request:api").toResponse();
    }

    const uiMessages: ChatMessage[] = [
      ...convertToUIMessages(messagesFromDb),
      message as ChatMessage,
    ];

    if (message?.role === "user") {
      await saveMessages({
        messages: [
          {
            chatId: id,
            id: message.id,
            role: "user",
            parts: message.parts,
            attachments: [],
            createdAt: new Date(),
          },
        ],
      });
    }

    const modelConfig = getModelSettings().models.find(
      (model) => model.id === chatModel
    );
    const modelMessages = await convertToModelMessages(uiMessages);
    const canvasEnabled = Boolean(canvas?.enabled);
    const webSearchSettings = getWebSearchToolConfig();
    const webSearchRequested =
      Boolean(webSearchPayload?.enabled) &&
      webSearchSettings.enabled &&
      Boolean(webSearchSettings.apiKey);

    let tavilySession: TavilyMCPSession | null = null;
    let tavilySessionClosed = false;
    const closeTavily = async () => {
      if (tavilySession && !tavilySessionClosed) {
        tavilySessionClosed = true;
        await tavilySession.close();
      }
    };
    if (webSearchRequested) {
      try {
        tavilySession = await openTavilyMCP();
      } catch (error) {
        console.error("Failed to connect to Tavily MCP", error);
      }
    }

    const webSearchEnabled = Boolean(tavilySession);
    const tavilyToolNames = tavilySession?.toolNames ?? [];
    const tavilyTools = tavilySession?.tools ?? {};
    const canvasToolNames = canvasEnabled ? ["createCanvas", "editCanvas"] : [];
    const activeToolNames: string[] = [...canvasToolNames, ...tavilyToolNames];
    const toolsEnabled = activeToolNames.length > 0;

    const stream = createUIMessageStream({
      execute: async ({ writer: dataStream }) => {
        const result = streamText({
          model: getLanguageModel(chatModel),
          system: systemPrompt(canvas, webSearchPayload),
          messages: modelMessages,
          ...(toolsEnabled && {
            activeTools: activeToolNames as any,
            prepareStep: () => ({
              activeTools: activeToolNames as any,
              toolChoice: "auto" as const,
            }),
            stopWhen: stepCountIs(20),
            tools: {
              ...(canvasEnabled && {
                createCanvas: createCanvas(),
                editCanvas: editCanvas({
                  activeCanvasId: canvas?.activeCanvasId,
                  canvases: canvas?.canvases,
                }),
              }),
              ...tavilyTools,
            },
          }),
          experimental_transform: smoothStream({
            chunking: streamingChunker,
            delayInMs: 18,
          }),
          providerOptions: {
            ...(modelConfig?.gatewayOrder && {
              gateway: { order: modelConfig.gatewayOrder },
            }),
            ...(modelConfig?.reasoningEffort && {
              openai: { reasoningEffort: modelConfig.reasoningEffort },
            }),
          },
          experimental_telemetry: {
            isEnabled: isProductionEnvironment,
            functionId: "stream-text",
          },
        });

        dataStream.merge(result.toUIMessageStream({ sendReasoning: true }));

        // After the stream finishes, check if we hit the step limit.
        // If so, append a notice so the user knows the response was truncated.
        const steps = await result.steps;
        const lastStep = steps[steps.length - 1];
        if (steps.length >= 20 && lastStep?.finishReason === "tool-calls") {
          dataStream.write({
            type: "text-delta" as const,
            delta:
              "\n\n---\n⚠️ 已达到单次对话工具调用上限（20 步），回复可能不完整。请继续发送消息让我接着处理。",
            id: generateUUID(),
          });
        }

        if (titlePromise) {
          const title = await titlePromise;
          dataStream.write({ type: "data-chat-title", data: title });
          updateChatTitleById({ chatId: id, title });
        }
      },
      generateId: generateUUID,
      onFinish: async ({ messages: finishedMessages }) => {
        await closeTavily();
        if (finishedMessages.length > 0) {
          await saveMessages({
            messages: finishedMessages.map((currentMessage) => ({
              id: currentMessage.id,
              role: currentMessage.role,
              parts: currentMessage.parts,
              createdAt: new Date(),
              attachments: [],
              chatId: id,
            })),
          });
        }
      },
      onError: (error) => {
        closeTavily().catch(() => {
          /* ignore */
        });
        if (
          error instanceof Error &&
          error.message?.includes(
            "AI Gateway requires a valid credit card on file to service requests"
          )
        ) {
          return "AI Gateway 需要启用计费方式后才能继续服务。";
        }
        return "抱歉，发生了一点问题。";
      },
    });

    return createUIMessageStreamResponse({
      stream,
      async consumeSseStream({ stream: sseStream }) {
        if (!process.env.REDIS_URL) {
          return;
        }
        try {
          const streamContext = getStreamContext();
          if (streamContext) {
            const streamId = generateId();
            await createStreamId({ streamId, chatId: id });
            await streamContext.createNewResumableStream(
              streamId,
              () => sseStream
            );
          }
        } catch (_) {
          /* non-critical */
        }
      },
    });
  } catch (error) {
    const vercelId = request.headers.get("x-vercel-id");

    if (error instanceof ChatbotError) {
      return error.toResponse();
    }

    if (
      error instanceof Error &&
      error.message?.includes(
        "AI Gateway requires a valid credit card on file to service requests"
      )
    ) {
      return new ChatbotError("bad_request:activate_gateway").toResponse();
    }

    console.error("Unhandled error in chat API:", error, { vercelId });
    return new ChatbotError("offline:chat").toResponse();
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");

  if (!id) {
    return new ChatbotError("bad_request:api").toResponse();
  }

  const session = await auth();

  if (!session?.user) {
    return new ChatbotError("unauthorized:chat").toResponse();
  }

  const chat = await getChatById({ id });

  if (chat?.userId !== session.user.id) {
    return new ChatbotError("forbidden:chat").toResponse();
  }

  const deletedChat = await deleteChatById({ id });

  return Response.json(deletedChat, { status: 200 });
}
