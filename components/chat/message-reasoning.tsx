"use client";

import { ChevronDownIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { type ActivityTimelineItem, useCanvas } from "@/hooks/use-canvas";
import { cn } from "@/lib/utils";

type MessageReasoningProps = {
  activityId: string;
  activityItems: ActivityTimelineItem[];
  isLoading: boolean;
  isThinkingActive: boolean;
};

const MS_IN_S = 1000;

function getElapsedSeconds(startedAt: number) {
  return Math.max(1, Math.ceil((Date.now() - startedAt) / MS_IN_S));
}

export function MessageReasoning({
  activityId,
  activityItems,
  isLoading,
  isThinkingActive,
}: MessageReasoningProps) {
  const {
    activeActivity,
    closeActivity,
    isActivityVisible,
    openActivity,
    setActivity,
  } = useCanvas();
  const isCurrentActivityOpen =
    isActivityVisible && activeActivity?.id === activityId;
  const isThinkingTiming = isLoading && isThinkingActive;
  const activityStartedAtRef = useRef<number | null>(
    isLoading ? Date.now() : null
  );
  const thinkingStartedAtRef = useRef<number | null>(
    isThinkingTiming ? Date.now() : null
  );
  const thinkingElapsedMsRef = useRef(0);
  const [activityDuration, setActivityDuration] = useState<number | undefined>(
    isLoading && activityStartedAtRef.current ? 1 : undefined
  );
  const [thinkingDuration, setThinkingDuration] = useState<number | undefined>(
    isThinkingTiming && thinkingStartedAtRef.current ? 1 : undefined
  );

  const getCurrentThinkingMs = useCallback((now = Date.now()) => {
    return (
      thinkingElapsedMsRef.current +
      (thinkingStartedAtRef.current === null
        ? 0
        : now - thinkingStartedAtRef.current)
    );
  }, []);

  useEffect(() => {
    if (!isLoading) {
      return;
    }

    if (activityStartedAtRef.current === null) {
      activityStartedAtRef.current = Date.now();
      setActivityDuration(1);
    }
  }, [isLoading]);

  useEffect(() => {
    if (!isLoading) {
      if (activityStartedAtRef.current !== null) {
        setActivityDuration(getElapsedSeconds(activityStartedAtRef.current));
        activityStartedAtRef.current = null;
      }
      return;
    }

    const timer = window.setInterval(() => {
      if (activityStartedAtRef.current !== null) {
        setActivityDuration(getElapsedSeconds(activityStartedAtRef.current));
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [isLoading]);

  useEffect(() => {
    if (isThinkingTiming) {
      if (thinkingStartedAtRef.current === null) {
        thinkingStartedAtRef.current = Date.now();
      }
      return;
    }

    if (thinkingStartedAtRef.current !== null) {
      thinkingElapsedMsRef.current = getCurrentThinkingMs();
      thinkingStartedAtRef.current = null;
      setThinkingDuration(
        Math.max(1, Math.ceil(thinkingElapsedMsRef.current / MS_IN_S))
      );
    }
  }, [getCurrentThinkingMs, isThinkingTiming]);

  useEffect(() => {
    if (!isLoading) {
      if (thinkingStartedAtRef.current !== null) {
        thinkingElapsedMsRef.current = getCurrentThinkingMs();
        thinkingStartedAtRef.current = null;
      }

      if (thinkingElapsedMsRef.current > 0) {
        setThinkingDuration(
          Math.max(1, Math.ceil(thinkingElapsedMsRef.current / MS_IN_S))
        );
      }
      return;
    }

    const timer = window.setInterval(() => {
      if (isThinkingTiming) {
        setThinkingDuration(
          Math.max(1, Math.ceil(getCurrentThinkingMs() / MS_IN_S))
        );
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [getCurrentThinkingMs, isLoading, isThinkingTiming]);

  const activity = useMemo(() => {
    const completionItem: ActivityTimelineItem = {
      id: `${activityId}-completion`,
      result: "完成",
      status: "done",
      title: thinkingDuration ? `已思考 ${thinkingDuration} 秒` : "已思考数秒",
      type: "completion",
    };

    return {
      activityDuration,
      id: activityId,
      isLoading,
      items: isLoading ? activityItems : [...activityItems, completionItem],
      thinkingDuration,
    };
  }, [
    activityDuration,
    activityId,
    activityItems,
    isLoading,
    thinkingDuration,
  ]);

  useEffect(() => {
    if (activeActivity?.id === activityId) {
      setActivity(activity);
    }
  }, [activeActivity?.id, activity, activityId, setActivity]);

  // Auto-switch: if the activity panel is already open (showing a previous
  // message's activity) and this is the new streaming message, switch to it.
  useEffect(() => {
    if (isLoading && isActivityVisible && activeActivity?.id !== activityId) {
      openActivity(activity);
    }
  }, [
    isLoading,
    isActivityVisible,
    activeActivity?.id,
    activityId,
    activity,
    openActivity,
  ]);

  const label = isThinkingTiming
    ? "正在思考"
    : thinkingDuration
      ? `已思考 ${thinkingDuration} 秒`
      : "已思考数秒";

  return (
    <button
      className={cn(
        "flex w-fit items-center gap-2 text-muted-foreground text-[15px] leading-7 transition-colors hover:text-foreground",
        isCurrentActivityOpen && "text-foreground"
      )}
      data-testid="message-reasoning"
      onClick={() => {
        if (isCurrentActivityOpen) {
          closeActivity();
          return;
        }

        openActivity(activity);
      }}
      type="button"
    >
      {isThinkingTiming ? (
        <Shimmer className="font-medium" duration={1}>
          {label}
        </Shimmer>
      ) : (
        <span>{label}</span>
      )}
      <ChevronDownIcon className="-rotate-90 size-4" />
    </button>
  );
}
