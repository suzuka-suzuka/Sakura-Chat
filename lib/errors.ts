export type ErrorType =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limit"
  | "offline";

export type Surface =
  | "chat"
  | "auth"
  | "api"
  | "stream"
  | "database"
  | "history"
  | "vote"
  | "document"
  | "suggestions"
  | "activate_gateway";

export type ErrorCode = `${ErrorType}:${Surface}`;

export type ErrorVisibility = "response" | "log" | "none";

export const visibilityBySurface: Record<Surface, ErrorVisibility> = {
  database: "log",
  chat: "response",
  auth: "response",
  stream: "response",
  api: "response",
  history: "response",
  vote: "response",
  document: "response",
  suggestions: "response",
  activate_gateway: "response",
};

export class ChatbotError extends Error {
  type: ErrorType;
  surface: Surface;
  statusCode: number;

  constructor(errorCode: ErrorCode, cause?: string) {
    super();

    const [type, surface] = errorCode.split(":");

    this.type = type as ErrorType;
    this.cause = cause;
    this.surface = surface as Surface;
    this.message = getMessageByErrorCode(errorCode);
    this.statusCode = getStatusCodeByType(this.type);
  }

  toResponse() {
    const code: ErrorCode = `${this.type}:${this.surface}`;
    const visibility = visibilityBySurface[this.surface];

    const { message, cause, statusCode } = this;

    if (visibility === "log") {
      console.error({
        code,
        message,
        cause,
      });

      return Response.json(
        { code: "", message: "出现错误，请稍后再试。" },
        { status: statusCode }
      );
    }

    return Response.json({ code, message, cause }, { status: statusCode });
  }
}

export function getMessageByErrorCode(errorCode: ErrorCode): string {
  if (errorCode.includes("database")) {
    return "执行数据库查询时出现错误。";
  }

  switch (errorCode) {
    case "bad_request:api":
      return "请求无法处理，请检查输入后重试。";

    case "bad_request:activate_gateway":
      return "AI Gateway 需要启用计费方式后才能继续服务。";

    case "unauthorized:auth":
      return "请先登录后再继续。";
    case "forbidden:auth":
      return "你的账号无权使用此功能。";

    case "rate_limit:chat":
      return "已达到消息上限，请 1 小时后再继续聊天。";
    case "not_found:chat":
      return "未找到请求的对话，请检查对话 ID 后重试。";
    case "forbidden:chat":
      return "这个对话属于其他用户，请检查对话 ID 后重试。";
    case "unauthorized:chat":
      return "请先登录后再查看这个对话。";
    case "offline:chat":
      return "发送消息时出现问题，请检查网络连接后重试。";

    case "not_found:document":
      return "未找到请求的文档，请检查文档 ID 后重试。";
    case "forbidden:document":
      return "这个文档属于其他用户，请检查文档 ID 后重试。";
    case "unauthorized:document":
      return "请先登录后再查看这个文档。";
    case "bad_request:document":
      return "创建或更新文档的请求无效，请检查输入后重试。";

    default:
      return "出现错误，请稍后再试。";
  }
}

function getStatusCodeByType(type: ErrorType) {
  switch (type) {
    case "bad_request":
      return 400;
    case "unauthorized":
      return 401;
    case "forbidden":
      return 403;
    case "not_found":
      return 404;
    case "rate_limit":
      return 429;
    case "offline":
      return 503;
    default:
      return 500;
  }
}
