"use client";

import {
  CheckCircle2Icon,
  CircleIcon,
  FileTextIcon,
  GlobeIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { MessageResponse } from "@/components/ai-elements/message";
import { type ActivityTimelineItem, useCanvas } from "@/hooks/use-canvas";
import { cn } from "@/lib/utils";

function formatDuration(duration?: number) {
  if (duration == null) {
    return "";
  }

  return `${duration}s`;
}

export function ActivityWorkspace() {
  const { activeActivity, closeActivity } = useCanvas();
  const scrollRef = useRef<HTMLDivElement>(null);
  const activityItems = activeActivity?.items;
  const activityIsLoading = activeActivity?.isLoading;

  useEffect(() => {
    if (activityItems?.length && activityIsLoading && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activityItems, activityIsLoading]);

  return (
    <aside className="hidden h-dvh w-[360px] shrink-0 border-border/70 border-l bg-background lg:flex xl:w-[420px] 2xl:w-[460px]">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[62px] shrink-0 items-center justify-between border-b border-border/70 px-5">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="font-semibold text-[20px] text-foreground leading-7">
              活动
            </h2>
            {activeActivity?.activityDuration != null && (
              <span className="text-muted-foreground text-[18px]">
                · {formatDuration(activeActivity.activityDuration)}
              </span>
            )}
          </div>

          <button
            aria-label="关闭活动"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={closeActivity}
            type="button"
          >
            <XIcon className="size-5" />
          </button>
        </header>

        <div
          className="min-h-0 flex-1 overflow-y-auto px-6 py-6"
          ref={scrollRef}
        >
          {activityItems?.length ? (
            <div>
              <div className="mb-4 text-muted-foreground text-[15px] leading-6">
                思考
              </div>
              <div>
                {activityItems.map((item, index) => (
                  <TimelineItem
                    isLast={index === activityItems.length - 1}
                    item={item}
                    key={item.id}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="text-muted-foreground text-[15px]">暂无活动</div>
          )}
        </div>
      </div>
    </aside>
  );
}

function TimelineItem({
  isLast,
  item,
}: {
  isLast: boolean;
  item: ActivityTimelineItem;
}) {
  return (
    <div className="relative grid grid-cols-[22px_1fr] gap-2 pb-5 last:pb-0">
      {!isLast && (
        <div className="absolute top-6 bottom-0 left-[10px] w-px bg-border" />
      )}

      <div className="relative z-10 flex size-[22px] items-center justify-center bg-background pt-0.5">
        <TimelineIcon item={item} />
      </div>

      <div className="min-w-0 pb-0.5">
        <div className="text-[15px] text-foreground leading-6">
          {item.title}
        </div>

        {item.body && (
          <MessageResponse
            className={cn(
              "mt-1 max-w-none text-[15px] text-muted-foreground leading-6",
              "[&_p]:my-1.5 [&_p]:leading-6",
              "[&_pre]:my-2 [&_pre]:max-h-[220px] [&_pre]:overflow-auto",
              "[&_code]:text-[13px]",
              "[&_strong]:font-medium"
            )}
          >
            {item.body}
          </MessageResponse>
        )}

        {item.result && (
          <div
            className={cn(
              "mt-1 text-[15px] leading-6",
              item.status === "error"
                ? "text-destructive"
                : "text-muted-foreground"
            )}
          >
            {item.result}
          </div>
        )}
      </div>
    </div>
  );
}

function TimelineIcon({ item }: { item: ActivityTimelineItem }) {
  if (item.status === "error") {
    return <XCircleIcon className="size-4 text-destructive" />;
  }

  if (item.type === "completion") {
    return <CheckCircle2Icon className="size-4 text-muted-foreground" />;
  }

  if (item.type === "tool") {
    if (item.tool === "web-search") {
      return <GlobeIcon className="size-4 text-emerald-500" />;
    }
    return <FileTextIcon className="size-4 text-muted-foreground" />;
  }

  return (
    <CircleIcon className="size-2 fill-muted-foreground text-muted-foreground" />
  );
}
