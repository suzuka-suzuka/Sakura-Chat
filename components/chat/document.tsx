import {
  Code2Icon,
  DownloadIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ImageIcon,
  Table2Icon,
} from "lucide-react";
import type { MouseEvent } from "react";
import { memo } from "react";
import { toast } from "sonner";
import { useArtifact } from "@/hooks/use-artifact";
import { fetcher } from "@/lib/utils";
import type { ArtifactKind } from "./artifact";
import { FileIcon, LoaderIcon, MessageIcon, PencilEditIcon } from "./icons";

const getActionText = (
  type: "create" | "update" | "request-suggestions",
  tense: "present" | "past"
) => {
  switch (type) {
    case "create":
      return tense === "present" ? "正在创建" : "已创建";
    case "update":
      return tense === "present" ? "正在更新" : "已更新";
    case "request-suggestions":
      return tense === "present" ? "正在添加建议" : "已为文档添加建议";
    default:
      return null;
  }
};

type DocumentToolResultProps = {
  type: "create" | "update" | "request-suggestions";
  result: { id: string; title: string; kind: ArtifactKind };
  isReadonly: boolean;
};

function getArtifactMeta(kind: ArtifactKind) {
  switch (kind) {
    case "code":
      return {
        Icon: Code2Icon,
        extension: "txt",
        label: "代码",
        mime: "text/plain;charset=utf-8",
      };
    case "sheet":
      return {
        Icon: Table2Icon,
        extension: "csv",
        label: "表格",
        mime: "text/csv;charset=utf-8",
      };
    case "image":
      return {
        Icon: ImageIcon,
        extension: "png",
        label: "图片",
        mime: "image/png",
      };
    default:
      return {
        Icon: FileTextIcon,
        extension: "txt",
        label: "文档",
        mime: "text/plain;charset=utf-8",
      };
  }
}

function sanitizeFilename(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, "_").trim() || "document";
}

function PureDocumentToolResult({
  type,
  result,
  isReadonly,
}: DocumentToolResultProps) {
  const { setArtifact } = useArtifact();
  const { Icon, extension, label, mime } = getArtifactMeta(result.kind);

  const openArtifact = (event: MouseEvent<HTMLElement>) => {
    if (isReadonly) {
      toast.error("暂不支持在共享对话中查看文件。");
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();

    const boundingBox = {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    };

    setArtifact((currentArtifact) => ({
      documentId: result.id,
      kind: result.kind,
      content: currentArtifact.content,
      title: result.title,
      isVisible: true,
      status: "idle",
      boundingBox,
    }));
  };

  const downloadDocument = async () => {
    try {
      const documents = await fetcher(
        `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/document?id=${result.id}`
      );
      const document = Array.isArray(documents) ? documents[0] : null;
      const content = document?.content ?? "";

      if (!content) {
        toast.error("暂时没有可下载的内容。");
        return;
      }

      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = `${sanitizeFilename(result.title)}.${extension}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("下载失败，请稍后再试。");
    }
  };

  return (
    <div className="not-prose flex w-[min(100%,460px)] items-center gap-3 rounded-lg border border-border/70 bg-background p-2.5 shadow-sm">
      <button
        aria-label={`打开 ${result.title}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left transition-colors hover:bg-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={openArtifact}
        type="button"
      >
        <div className="relative flex h-[58px] w-[62px] shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/70 bg-gradient-to-br from-muted/70 to-background">
          <div className="absolute top-2 left-[22px] h-[42px] w-[31px] rotate-[-9deg] rounded-[4px] border border-border bg-background shadow-sm" />
          <div className="absolute top-3 left-[18px] h-[42px] w-[31px] rotate-[-3deg] rounded-[4px] border border-border bg-background shadow-sm" />
          <Icon className="relative size-5 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <div className="truncate font-medium text-[15px] text-foreground leading-6">
            {result.title}
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1 text-muted-foreground text-sm">
            <span>{label}</span>
            <span>·</span>
            <span>{extension.toUpperCase()}</span>
            <span className="text-muted-foreground/50">
              {getActionText(type, "past")}
            </span>
          </div>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-2">
        <button
          aria-label={`打开 ${result.title}`}
          className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={openArtifact}
          type="button"
        >
          <ExternalLinkIcon className="size-4" />
        </button>
        <button
          className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-background px-3 font-medium text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={downloadDocument}
          type="button"
        >
          <DownloadIcon className="mr-1.5 size-4" />
          下载
        </button>
      </div>
    </div>
  );
}

export const DocumentToolResult = memo(PureDocumentToolResult, () => true);

type DocumentToolCallProps = {
  type: "create" | "update" | "request-suggestions";
  args:
    | { title: string; kind: ArtifactKind }
    | { id: string; description: string }
    | { documentId: string };
  isReadonly: boolean;
};

function PureDocumentToolCall({
  type,
  args,
  isReadonly,
}: DocumentToolCallProps) {
  const { setArtifact } = useArtifact();

  return (
    <button
      className="cursor pointer flex w-fit flex-row items-start justify-between gap-3 rounded-xl border px-3 py-2"
      onClick={(event) => {
        if (isReadonly) {
          toast.error("暂不支持在共享对话中查看文件。");
          return;
        }

        const rect = event.currentTarget.getBoundingClientRect();

        const boundingBox = {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        };

        setArtifact((currentArtifact) => ({
          ...currentArtifact,
          isVisible: true,
          boundingBox,
        }));
      }}
      type="button"
    >
      <div className="flex flex-row items-start gap-3">
        <div className="mt-1 text-neutral-500">
          {type === "create" ? (
            <FileIcon />
          ) : type === "update" ? (
            <PencilEditIcon />
          ) : type === "request-suggestions" ? (
            <MessageIcon />
          ) : null}
        </div>

        <div className="text-left">
          {`${getActionText(type, "present")} ${
            type === "create" && "title" in args && args.title
              ? `"${args.title}"`
              : type === "update" && "description" in args
                ? `"${args.description}"`
                : type === "request-suggestions"
                  ? "到文档"
                  : ""
          }`}
        </div>
      </div>

      <div className="mt-1 animate-spin">{<LoaderIcon />}</div>
    </button>
  );
}

export const DocumentToolCall = memo(PureDocumentToolCall, () => true);
