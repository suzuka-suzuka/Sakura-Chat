type ReasoningTransformState = {
  reasoningOpen: boolean;
};

const OPEN_REASONING_TAG = "<think>";
const CLOSE_REASONING_TAG = "</think>";

function hasReasoningContent(value: unknown): value is {
  reasoning_content?: unknown;
  content?: unknown;
  tool_calls?: unknown;
} {
  return Boolean(value && typeof value === "object");
}

function closeReasoningIfNeeded(
  target: { content?: unknown },
  state: ReasoningTransformState
) {
  if (!state.reasoningOpen) {
    return false;
  }

  target.content =
    typeof target.content === "string"
      ? `${CLOSE_REASONING_TAG}${target.content}`
      : CLOSE_REASONING_TAG;
  state.reasoningOpen = false;
  return true;
}

function transformDeltaLikeObject(
  target: unknown,
  state: ReasoningTransformState,
  shouldClose: boolean
) {
  if (!hasReasoningContent(target)) {
    return false;
  }

  const reasoningContent = target.reasoning_content;
  const normalContent = target.content;
  let changed = false;

  if (typeof reasoningContent === "string" && reasoningContent.length > 0) {
    let content = state.reasoningOpen ? "" : OPEN_REASONING_TAG;
    state.reasoningOpen = true;
    content += reasoningContent;

    if (typeof normalContent === "string" && normalContent.length > 0) {
      content += `${CLOSE_REASONING_TAG}${normalContent}`;
      state.reasoningOpen = false;
    }

    target.content = content;
    changed = true;
  } else if (
    state.reasoningOpen &&
    ((typeof normalContent === "string" && normalContent.length > 0) ||
      target.tool_calls != null ||
      shouldClose ||
      target.reasoning_content === "")
  ) {
    changed = closeReasoningIfNeeded(target, state);
  }

  if ("reasoning_content" in target) {
    target.reasoning_content = undefined;
    changed = true;
  }

  return changed;
}

function transformOpenAICompatiblePayload(
  payload: string,
  state: ReasoningTransformState
) {
  if (payload.trim() === "[DONE]") {
    return payload;
  }

  try {
    const json = JSON.parse(payload) as {
      choices?: Array<{
        delta?: unknown;
        finish_reason?: unknown;
        message?: unknown;
      }>;
    };
    let changed = false;

    for (const choice of json.choices ?? []) {
      if (choice.delta == null && state.reasoningOpen && choice.finish_reason) {
        choice.delta = {};
      }

      changed =
        transformDeltaLikeObject(
          choice.delta,
          state,
          Boolean(choice.finish_reason)
        ) || changed;

      changed =
        transformDeltaLikeObject(
          choice.message,
          state,
          Boolean(choice.message)
        ) || changed;
    }

    return changed ? JSON.stringify(json) : payload;
  } catch {
    return payload;
  }
}

function transformSseFrame(frame: string, state: ReasoningTransformState) {
  return frame
    .split(/\r?\n/)
    .map((line) => {
      if (!line.startsWith("data:")) {
        return line;
      }

      const prefix = line.startsWith("data: ") ? "data: " : "data:";
      const payload = line.slice(prefix.length);

      return `${prefix}${transformOpenAICompatiblePayload(payload, state)}`;
    })
    .join("\n");
}

function transformEventStream(
  body: ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  const state: ReasoningTransformState = { reasoningOpen: false };
  let buffer = "";

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const reader = body.getReader();

      async function pump(): Promise<void> {
        const { done, value } = await reader.read();

        if (done) {
          buffer += decoder.decode();
          if (buffer) {
            controller.enqueue(
              encoder.encode(transformSseFrame(buffer, state))
            );
          }
          controller.close();
          return;
        }

        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          controller.enqueue(
            encoder.encode(`${transformSseFrame(frame, state)}\n\n`)
          );
        }

        await pump();
      }

      pump().catch((error) => controller.error(error));
    },
  });
}

async function transformJsonResponse(response: Response) {
  const state: ReasoningTransformState = { reasoningOpen: false };
  const raw = await response.text();
  const transformed = transformOpenAICompatiblePayload(raw, state);

  return new Response(transformed, {
    headers: cloneHeadersWithoutLength(response.headers),
    status: response.status,
    statusText: response.statusText,
  });
}

function cloneHeadersWithoutLength(headers: Headers) {
  const nextHeaders = new Headers(headers);
  nextHeaders.delete("content-length");
  return nextHeaders;
}

export function isReasoningContentCompatibleProvider(baseUrl: string) {
  const lowerBaseUrl = baseUrl.toLowerCase();

  return (
    lowerBaseUrl.includes("dashscope.aliyuncs.com") ||
    lowerBaseUrl.includes("compatible-mode")
  );
}

export function createReasoningContentFetch(
  baseFetch: typeof fetch = globalThis.fetch
): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init);
    const contentType = response.headers.get("content-type") ?? "";

    if (!response.ok || !response.body) {
      return response;
    }

    if (contentType.includes("text/event-stream")) {
      return new Response(transformEventStream(response.body), {
        headers: cloneHeadersWithoutLength(response.headers),
        status: response.status,
        statusText: response.statusText,
      });
    }

    if (contentType.includes("application/json")) {
      return transformJsonResponse(response);
    }

    return response;
  };
}
