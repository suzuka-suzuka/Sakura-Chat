"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  type CanvasKind,
  DEFAULT_CANVAS_KIND,
  DEFAULT_CANVAS_TITLE,
  normalizeCanvasKind,
  normalizeCanvasLanguage,
} from "@/lib/canvas";

export type CanvasVersion = {
  content: string;
  createdAt: string;
  id: string;
  kind: CanvasKind;
  language?: string;
  title: string;
};

export type CanvasDocument = {
  activeVersionIndex: number;
  content: string;
  createdAt: string;
  id: string;
  isDirty: boolean;
  kind: CanvasKind;
  language?: string;
  title: string;
  updatedAt: string;
  versions: CanvasVersion[];
};

type CanvasStateSnapshot = {
  activeCanvasId?: string | null;
  activeVersionIndex?: number;
  canvases?: CanvasDocument[];
  content?: string;
  isCanvasDirty?: boolean;
  kind?: CanvasKind;
  language?: string;
  title?: string;
  versions?: CanvasVersion[];
};

export type ActivityTimelineItem = {
  body?: string;
  id: string;
  result?: string;
  status?: "pending" | "done" | "error";
  title: string;
  tool?: "canvas" | "web-search";
  type: "thinking" | "tool" | "completion";
};

type ActivityPanelState = {
  activityDuration?: number;
  id: string;
  isLoading: boolean;
  items: ActivityTimelineItem[];
  thinkingDuration?: number;
};

type ActivePanel = "activity" | "canvas" | "none";

type CanvasContextValue = {
  activeActivity: ActivityPanelState | null;
  activeCanvasId: string | null;
  activePanel: ActivePanel;
  activeVersionIndex: number;
  applyCanvasVersion: (version: {
    action?: "create" | "update";
    canvasId?: string;
    content: string;
    kind?: CanvasKind;
    language?: string;
    title: string;
  }) => string;
  canGoToNextVersion: boolean;
  canGoToPreviousVersion: boolean;
  canvases: CanvasDocument[];
  canvasToolEnabled: boolean;
  closeActivity: () => void;
  clearSelectedText: () => void;
  content: string;
  goToNextVersion: () => void;
  goToPreviousVersion: () => void;
  isCanvasDirty: boolean;
  isActivityVisible: boolean;
  isCanvasVisible: boolean;
  kind: CanvasKind;
  language?: string;
  openActivity: (activity: ActivityPanelState) => void;
  openCanvas: (
    canvasId: string,
    fallback?: {
      content: string;
      kind?: CanvasKind;
      language?: string;
      title: string;
    }
  ) => void;
  pendingCanvasWrite: boolean;
  resetCanvas: () => void;
  restoreCanvasState: (snapshot: CanvasStateSnapshot) => void;
  saveCanvasVersion: () => void;
  selectedText: string;
  setActivity: (activity: ActivityPanelState) => void;
  setCanvasToolEnabled: (enabled: boolean) => void;
  setCanvasVisible: (visible: boolean) => void;
  setContent: (content: string) => void;
  setPendingCanvasWrite: (pending: boolean) => void;
  setSelectedText: (text: string) => void;
  setTitle: (title: string) => void;
  title: string;
  versions: CanvasVersion[];
  webSearchToolEnabled: boolean;
  setWebSearchToolEnabled: (enabled: boolean) => void;
};

const CanvasContext = createContext<CanvasContextValue | null>(null);

function createCanvasId() {
  return crypto.randomUUID();
}

function createCanvasVersion({
  content,
  kind,
  language,
  title,
}: {
  content: string;
  kind?: CanvasKind;
  language?: string;
  title: string;
}): CanvasVersion {
  const normalizedKind = normalizeCanvasKind(kind);
  const normalizedLanguage =
    normalizedKind === "code" ? normalizeCanvasLanguage(language) : undefined;

  return {
    content,
    createdAt: new Date().toISOString(),
    id: createCanvasId(),
    kind: normalizedKind,
    language: normalizedLanguage,
    title,
  };
}

function createCanvasDocument({
  canvasId = createCanvasId(),
  content,
  kind,
  language,
  title,
}: {
  canvasId?: string;
  content: string;
  kind?: CanvasKind;
  language?: string;
  title: string;
}): CanvasDocument {
  const now = new Date().toISOString();
  const normalizedTitle = title.trim() || DEFAULT_CANVAS_TITLE;
  const normalizedKind = normalizeCanvasKind(kind);
  const normalizedLanguage =
    normalizedKind === "code" ? normalizeCanvasLanguage(language) : undefined;
  const version = createCanvasVersion({
    content,
    kind: normalizedKind,
    language: normalizedLanguage,
    title: normalizedTitle,
  });

  return {
    activeVersionIndex: 0,
    content,
    createdAt: now,
    id: canvasId,
    isDirty: false,
    kind: normalizedKind,
    language: normalizedLanguage,
    title: normalizedTitle,
    updatedAt: now,
    versions: [version],
  };
}

function sanitizeCanvasDocument(
  document: CanvasDocument
): CanvasDocument | null {
  if (!(document && typeof document.id === "string" && document.id.trim())) {
    return null;
  }

  const rawVersions = Array.isArray(document.versions) ? document.versions : [];
  const activeVersionIndex =
    document.activeVersionIndex >= 0 &&
    document.activeVersionIndex < rawVersions.length
      ? document.activeVersionIndex
      : rawVersions.length - 1;

  const activeVersion = rawVersions[activeVersionIndex];
  const kind = normalizeCanvasKind(document.kind ?? activeVersion?.kind);
  const language =
    kind === "code"
      ? normalizeCanvasLanguage(document.language ?? activeVersion?.language)
      : undefined;
  const title =
    document.title?.trim() ||
    activeVersion?.title?.trim() ||
    DEFAULT_CANVAS_TITLE;
  const content =
    typeof document.content === "string"
      ? document.content
      : (activeVersion?.content ?? "");
  const now = new Date().toISOString();
  const versions = rawVersions.map((version) => {
    const versionKind = normalizeCanvasKind(version.kind ?? kind);
    const versionLanguage =
      versionKind === "code"
        ? normalizeCanvasLanguage(version.language ?? language)
        : undefined;

    return {
      ...version,
      kind: versionKind,
      language: versionLanguage,
    };
  });

  return {
    activeVersionIndex,
    content,
    createdAt: document.createdAt || now,
    id: document.id,
    isDirty: Boolean(document.isDirty),
    kind,
    language,
    title,
    updatedAt: document.updatedAt || document.createdAt || now,
    versions,
  };
}

export function CanvasProvider({ children }: { children: ReactNode }) {
  const [activeActivity, setActivity] = useState<ActivityPanelState | null>(
    null
  );
  const [activeCanvasId, setActiveCanvasId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<ActivePanel>("none");
  const [canvasToolEnabled, setCanvasToolEnabled] = useState(false);
  const [canvases, setCanvases] = useState<CanvasDocument[]>([]);
  const [pendingCanvasWrite, setPendingCanvasWrite] = useState(false);
  const [selectedText, setSelectedText] = useState("");
  const [webSearchToolEnabled, setWebSearchToolEnabled] = useState(true);

  const activeCanvas =
    canvases.find((canvas) => canvas.id === activeCanvasId) ?? null;
  const activeVersionIndex = activeCanvas?.activeVersionIndex ?? -1;
  const content = activeCanvas?.content ?? "";
  const isCanvasDirty = Boolean(activeCanvas?.isDirty);
  const isActivityVisible = activePanel === "activity";
  const isCanvasVisible = activePanel === "canvas";
  const kind = activeCanvas?.kind ?? DEFAULT_CANVAS_KIND;
  const language = activeCanvas?.language;
  const title = activeCanvas?.title ?? DEFAULT_CANVAS_TITLE;
  const versions = activeCanvas?.versions ?? [];
  const canGoToPreviousVersion = activeVersionIndex > 0;
  const canGoToNextVersion =
    activeVersionIndex >= 0 && activeVersionIndex < versions.length - 1;

  const applyCanvasVersion = useCallback(
    ({
      content: nextContent,
      title: nextTitle,
      action,
      canvasId,
      kind: requestedKind,
      language: requestedLanguage,
    }: {
      action?: "create" | "update";
      canvasId?: string;
      content: string;
      kind?: CanvasKind;
      language?: string;
      title: string;
    }) => {
      const normalizedTitle = nextTitle.trim() || DEFAULT_CANVAS_TITLE;
      const nextCanvasId =
        canvasId?.trim() ||
        (action === "create" ? createCanvasId() : activeCanvasId) ||
        createCanvasId();

      setCanvases((currentCanvases) => {
        const targetIndex = currentCanvases.findIndex(
          (canvas) => canvas.id === nextCanvasId
        );
        const existingCanvas =
          targetIndex >= 0 ? currentCanvases[targetIndex] : undefined;
        const nextKind = normalizeCanvasKind(
          requestedKind ?? existingCanvas?.kind
        );
        const nextLanguage =
          nextKind === "code"
            ? normalizeCanvasLanguage(
                requestedLanguage ?? existingCanvas?.language
              )
            : undefined;
        const version = createCanvasVersion({
          content: nextContent,
          kind: nextKind,
          language: nextLanguage,
          title: normalizedTitle,
        });

        if (targetIndex === -1) {
          return [
            ...currentCanvases,
            createCanvasDocument({
              canvasId: nextCanvasId,
              content: nextContent,
              kind: nextKind,
              language: nextLanguage,
              title: normalizedTitle,
            }),
          ];
        }

        const targetCanvas = currentCanvases[targetIndex];
        const currentVersion =
          targetCanvas.versions[targetCanvas.activeVersionIndex];

        if (
          currentVersion?.content === version.content &&
          currentVersion?.kind === version.kind &&
          currentVersion?.language === version.language &&
          currentVersion?.title === version.title &&
          targetCanvas.content === nextContent &&
          targetCanvas.kind === nextKind &&
          targetCanvas.language === nextLanguage &&
          targetCanvas.title === normalizedTitle
        ) {
          return currentCanvases;
        }

        const baseVersions =
          targetCanvas.activeVersionIndex >= 0
            ? targetCanvas.versions.slice(
                0,
                targetCanvas.activeVersionIndex + 1
              )
            : targetCanvas.versions;
        const nextVersions = [...baseVersions, version];
        const nextCanvas: CanvasDocument = {
          ...targetCanvas,
          activeVersionIndex: nextVersions.length - 1,
          content: nextContent,
          isDirty: false,
          kind: nextKind,
          language: nextLanguage,
          title: normalizedTitle,
          updatedAt: version.createdAt,
          versions: nextVersions,
        };

        return currentCanvases.map((canvas, index) =>
          index === targetIndex ? nextCanvas : canvas
        );
      });

      setActiveCanvasId(nextCanvasId);
      return nextCanvasId;
    },
    [activeCanvasId]
  );

  const closeActivity = useCallback(() => {
    setActivePanel((currentPanel) =>
      currentPanel === "activity" ? "none" : currentPanel
    );
  }, []);

  const clearSelectedText = useCallback(() => setSelectedText(""), []);

  const openActivity = useCallback((activity: ActivityPanelState) => {
    setActivity(activity);
    setActivePanel("activity");
  }, []);

  const resetCanvas = useCallback(() => {
    setActivePanel("none");
    setActivity(null);
    setActiveCanvasId(null);
    setCanvasToolEnabled(false);
    setCanvases([]);
    setPendingCanvasWrite(false);
    setSelectedText("");
    setWebSearchToolEnabled(true);
  }, []);

  const restoreCanvasState = useCallback((snapshot: CanvasStateSnapshot) => {
    if (Array.isArray(snapshot.canvases)) {
      const restoredCanvases = snapshot.canvases
        .map(sanitizeCanvasDocument)
        .filter((canvas): canvas is CanvasDocument => Boolean(canvas));
      const restoredActiveCanvas =
        restoredCanvases.find(
          (canvas) => canvas.id === snapshot.activeCanvasId
        ) ?? restoredCanvases.at(-1);

      setActiveCanvasId(restoredActiveCanvas?.id ?? null);
      setCanvases(restoredCanvases);
      setSelectedText("");
      return;
    }

    const legacyVersions = Array.isArray(snapshot.versions)
      ? snapshot.versions
      : [];
    if (!(snapshot.content?.trim() || legacyVersions.length > 0)) {
      setActiveCanvasId(null);
      setCanvases([]);
      setSelectedText("");
      return;
    }

    const activeVersionIndex =
      typeof snapshot.activeVersionIndex === "number" &&
      snapshot.activeVersionIndex >= 0 &&
      snapshot.activeVersionIndex < legacyVersions.length
        ? snapshot.activeVersionIndex
        : legacyVersions.length - 1;
    const activeVersion = legacyVersions[activeVersionIndex];
    const legacyTitle =
      snapshot.title?.trim() ||
      activeVersion?.title?.trim() ||
      DEFAULT_CANVAS_TITLE;
    const legacyKind = normalizeCanvasKind(
      snapshot.kind ?? activeVersion?.kind
    );
    const legacyLanguage =
      legacyKind === "code"
        ? normalizeCanvasLanguage(snapshot.language ?? activeVersion?.language)
        : undefined;
    const legacyContent =
      typeof snapshot.content === "string"
        ? snapshot.content
        : (activeVersion?.content ?? "");
    const legacyCanvasId = createCanvasId();
    const now = new Date().toISOString();
    const normalizedLegacyVersions = legacyVersions.map((version) => {
      const versionKind = normalizeCanvasKind(version.kind ?? legacyKind);
      const versionLanguage =
        versionKind === "code"
          ? normalizeCanvasLanguage(version.language ?? legacyLanguage)
          : undefined;

      return {
        ...version,
        kind: versionKind,
        language: versionLanguage,
      };
    });

    setActiveCanvasId(legacyCanvasId);
    setCanvases([
      {
        activeVersionIndex,
        content: legacyContent,
        createdAt: activeVersion?.createdAt ?? now,
        id: legacyCanvasId,
        isDirty: Boolean(snapshot.isCanvasDirty),
        kind: legacyKind,
        language: legacyLanguage,
        title: legacyTitle,
        updatedAt: now,
        versions: normalizedLegacyVersions,
      },
    ]);
    setSelectedText("");
  }, []);

  const saveCanvasVersion = useCallback(() => {
    applyCanvasVersion({
      action: "update",
      canvasId: activeCanvasId ?? undefined,
      content,
      kind,
      language,
      title,
    });
  }, [activeCanvasId, applyCanvasVersion, content, kind, language, title]);

  const setDraftContent = useCallback(
    (nextContent: string) => {
      const targetCanvasId = activeCanvasId ?? createCanvasId();

      setCanvases((currentCanvases) => {
        const targetIndex = currentCanvases.findIndex(
          (canvas) => canvas.id === targetCanvasId
        );

        if (targetIndex === -1) {
          return [
            ...currentCanvases,
            {
              activeVersionIndex: -1,
              content: nextContent,
              createdAt: new Date().toISOString(),
              id: targetCanvasId,
              isDirty: true,
              kind: DEFAULT_CANVAS_KIND,
              title: DEFAULT_CANVAS_TITLE,
              updatedAt: new Date().toISOString(),
              versions: [],
            },
          ];
        }

        return currentCanvases.map((canvas, index) =>
          index === targetIndex
            ? {
                ...canvas,
                content: nextContent,
                isDirty: true,
                updatedAt: new Date().toISOString(),
              }
            : canvas
        );
      });
      setActiveCanvasId(targetCanvasId);
    },
    [activeCanvasId]
  );

  const setDraftTitle = useCallback(
    (nextTitle: string) => {
      const targetCanvasId = activeCanvasId ?? createCanvasId();

      setCanvases((currentCanvases) => {
        const targetIndex = currentCanvases.findIndex(
          (canvas) => canvas.id === targetCanvasId
        );

        if (targetIndex === -1) {
          return [
            ...currentCanvases,
            {
              activeVersionIndex: -1,
              content: "",
              createdAt: new Date().toISOString(),
              id: targetCanvasId,
              isDirty: true,
              kind: DEFAULT_CANVAS_KIND,
              title: nextTitle,
              updatedAt: new Date().toISOString(),
              versions: [],
            },
          ];
        }

        return currentCanvases.map((canvas, index) =>
          index === targetIndex
            ? {
                ...canvas,
                isDirty: canvas.title === nextTitle ? canvas.isDirty : true,
                title: nextTitle,
                updatedAt: new Date().toISOString(),
              }
            : canvas
        );
      });
      setActiveCanvasId(targetCanvasId);
    },
    [activeCanvasId]
  );

  const setCanvasVisible = useCallback((visible: boolean) => {
    setActivePanel((currentPanel) => {
      if (visible) {
        return "canvas";
      }

      return currentPanel === "canvas" ? "none" : currentPanel;
    });
  }, []);

  const goToPreviousVersion = useCallback(() => {
    if (!activeCanvasId) {
      return;
    }

    setCanvases((currentCanvases) => {
      return currentCanvases.map((canvas) => {
        if (canvas.id !== activeCanvasId) {
          return canvas;
        }

        const previousIndex = canvas.activeVersionIndex - 1;
        const version = canvas.versions[previousIndex];
        if (!version) {
          return canvas;
        }

        return {
          ...canvas,
          activeVersionIndex: previousIndex,
          content: version.content,
          isDirty: false,
          kind: version.kind,
          language: version.language,
          title: version.title,
          updatedAt: version.createdAt,
        };
      });
    });
    setSelectedText("");
  }, [activeCanvasId]);

  const goToNextVersion = useCallback(() => {
    if (!activeCanvasId) {
      return;
    }

    setCanvases((currentCanvases) => {
      return currentCanvases.map((canvas) => {
        if (canvas.id !== activeCanvasId) {
          return canvas;
        }

        const nextIndex = canvas.activeVersionIndex + 1;
        const version = canvas.versions[nextIndex];
        if (!version) {
          return canvas;
        }

        return {
          ...canvas,
          activeVersionIndex: nextIndex,
          content: version.content,
          isDirty: false,
          kind: version.kind,
          language: version.language,
          title: version.title,
          updatedAt: version.createdAt,
        };
      });
    });
    setSelectedText("");
  }, [activeCanvasId]);

  const openCanvas = useCallback(
    (
      canvasId: string,
      fallback?: {
        content: string;
        kind?: CanvasKind;
        language?: string;
        title: string;
      }
    ) => {
      if (!canvasId.trim()) {
        return;
      }

      let didFindCanvas = false;
      setCanvases((currentCanvases) => {
        didFindCanvas = currentCanvases.some(
          (canvas) => canvas.id === canvasId
        );

        if (didFindCanvas || !fallback) {
          if (!fallback) {
            return currentCanvases;
          }

          const normalizedTitle = fallback.title.trim() || DEFAULT_CANVAS_TITLE;

          return currentCanvases.map((canvas) => {
            if (canvas.id !== canvasId) {
              return canvas;
            }

            const nextKind = normalizeCanvasKind(fallback.kind ?? canvas.kind);
            const nextLanguage =
              nextKind === "code"
                ? normalizeCanvasLanguage(fallback.language ?? canvas.language)
                : undefined;
            const existingVersionIndex = canvas.versions.findIndex(
              (version) =>
                version.content === fallback.content &&
                version.kind === nextKind &&
                version.language === nextLanguage &&
                version.title === normalizedTitle
            );

            if (existingVersionIndex >= 0) {
              const existingVersion = canvas.versions[existingVersionIndex];
              return {
                ...canvas,
                activeVersionIndex: existingVersionIndex,
                content: existingVersion.content,
                isDirty: false,
                kind: existingVersion.kind,
                language: existingVersion.language,
                title: existingVersion.title,
              };
            }

            const version = createCanvasVersion({
              content: fallback.content,
              kind: nextKind,
              language: nextLanguage,
              title: normalizedTitle,
            });
            const nextVersions = [...canvas.versions, version];

            return {
              ...canvas,
              activeVersionIndex: nextVersions.length - 1,
              content: fallback.content,
              isDirty: false,
              kind: nextKind,
              language: nextLanguage,
              title: normalizedTitle,
              updatedAt: version.createdAt,
              versions: nextVersions,
            };
          });
        }

        return [
          ...currentCanvases,
          createCanvasDocument({
            canvasId,
            content: fallback.content,
            kind: fallback.kind,
            language: fallback.language,
            title: fallback.title,
          }),
        ];
      });
      setActiveCanvasId(canvasId);
      setSelectedText("");
      setActivePanel("canvas");
    },
    []
  );

  const value = useMemo<CanvasContextValue>(
    () => ({
      activeActivity,
      activeCanvasId,
      activePanel,
      activeVersionIndex,
      applyCanvasVersion,
      canGoToNextVersion,
      canGoToPreviousVersion,
      canvases,
      canvasToolEnabled,
      closeActivity,
      clearSelectedText,
      content,
      goToNextVersion,
      goToPreviousVersion,
      isCanvasDirty,
      isActivityVisible,
      isCanvasVisible,
      kind,
      language,
      openActivity,
      openCanvas,
      pendingCanvasWrite,
      resetCanvas,
      restoreCanvasState,
      saveCanvasVersion,
      selectedText,
      setActivity,
      setCanvasToolEnabled,
      setCanvasVisible,
      setContent: setDraftContent,
      setPendingCanvasWrite,
      setSelectedText,
      setTitle: setDraftTitle,
      title,
      versions,
      webSearchToolEnabled,
      setWebSearchToolEnabled,
    }),
    [
      activeActivity,
      activeCanvasId,
      activePanel,
      activeVersionIndex,
      applyCanvasVersion,
      canGoToNextVersion,
      canGoToPreviousVersion,
      canvases,
      canvasToolEnabled,
      closeActivity,
      clearSelectedText,
      content,
      goToNextVersion,
      goToPreviousVersion,
      isCanvasDirty,
      isActivityVisible,
      isCanvasVisible,
      kind,
      language,
      openActivity,
      openCanvas,
      pendingCanvasWrite,
      resetCanvas,
      restoreCanvasState,
      saveCanvasVersion,
      selectedText,
      setCanvasVisible,
      setDraftContent,
      setDraftTitle,
      title,
      versions,
      webSearchToolEnabled,
    ]
  );

  return (
    <CanvasContext.Provider value={value}>{children}</CanvasContext.Provider>
  );
}

export function useCanvas() {
  const context = useContext(CanvasContext);

  if (!context) {
    throw new Error("useCanvas must be used within CanvasProvider");
  }

  return context;
}
