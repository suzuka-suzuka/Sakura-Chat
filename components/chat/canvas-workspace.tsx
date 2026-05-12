"use client";

import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import {
  EditorState as CodeMirrorState,
  Transaction as CodeMirrorTransaction,
} from "@codemirror/state";
import { EditorView as CodeMirrorEditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import {
  BoldIcon,
  CheckIcon,
  ChevronDownIcon,
  Code2Icon,
  CopyIcon,
  FileTextIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  MoreVerticalIcon,
  QuoteIcon,
  Redo2Icon,
  SaveIcon,
  Trash2Icon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { exampleSetup } from "prosemirror-example-setup";
import { inputRules } from "prosemirror-inputrules";
import { wrapInList } from "prosemirror-schema-list";
import { EditorState, Plugin, PluginKey } from "prosemirror-state";
import { tableEditing } from "prosemirror-tables";
import { Decoration, DecorationSet, EditorView } from "prosemirror-view";
import {
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCanvas } from "@/hooks/use-canvas";
import { normalizeCanvasLanguage, normalizeCanvasTitle } from "@/lib/canvas";
import {
  documentSchema,
  handleTransaction,
  headingRule,
} from "@/lib/editor/config";
import {
  buildContentFromDocument,
  buildDocumentFromContent,
} from "@/lib/editor/functions";
import { cn } from "@/lib/utils";

type CanvasIconButtonProps = {
  active?: boolean;
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick?: () => void;
};

type BlockFormat =
  | "normal"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "ordered"
  | "quote";

const lockedSelectionPluginKey = new PluginKey<DecorationSet>(
  "canvas-locked-selection"
);

type LockedSelectionMeta =
  | {
      from: number;
      to: number;
      type: "set";
    }
  | {
      type: "clear";
    };

const lockedSelectionPlugin = new Plugin({
  key: lockedSelectionPluginKey,
  state: {
    init() {
      return DecorationSet.empty;
    },
    apply(transaction, previousDecorations) {
      const meta = transaction.getMeta(
        lockedSelectionPluginKey
      ) as LockedSelectionMeta | null;
      const mappedDecorations = previousDecorations.map(
        transaction.mapping,
        transaction.doc
      );

      if (!meta) {
        return mappedDecorations;
      }

      if (meta.type === "clear") {
        return DecorationSet.empty;
      }

      return DecorationSet.create(transaction.doc, [
        Decoration.inline(meta.from, meta.to, {
          class: "canvas-locked-selection",
          "data-canvas-locked-selection": "true",
          style:
            "background-color: rgb(37 99 235 / 0.22); border-radius: 3px; box-decoration-break: clone; -webkit-box-decoration-break: clone;",
        }),
      ]);
    },
  },
  props: {
    decorations(state) {
      return lockedSelectionPluginKey.getState(state);
    },
  },
});

function CanvasIconButton({
  active,
  children,
  disabled,
  label,
  onClick,
}: CanvasIconButtonProps) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors",
        "hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "bg-muted text-foreground",
        disabled && "cursor-not-allowed opacity-35 hover:bg-transparent"
      )}
      disabled={disabled}
      onClick={onClick}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function ToolbarButton({
  children,
  label,
  onClick,
}: {
  children: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
      onMouseDown={(event) => event.preventDefault()}
      title={label}
      type="button"
    >
      {children}
    </button>
  );
}

function getCodeLanguageExtensions(language?: string) {
  switch (normalizeCanvasLanguage(language)) {
    case "javascript":
      return [javascript({ jsx: true })];
    case "typescript":
      return [javascript({ jsx: true, typescript: true })];
    case "json":
      return [json()];
    case "python":
      return [python()];
    default:
      return [];
  }
}

function getLanguageLabel(language?: string) {
  const normalizedLanguage = normalizeCanvasLanguage(language);

  if (!normalizedLanguage) {
    return "代码";
  }

  const labels: Record<string, string> = {
    javascript: "JavaScript",
    json: "JSON",
    python: "Python",
    typescript: "TypeScript",
  };

  return labels[normalizedLanguage] ?? normalizedLanguage.toUpperCase();
}

const codeEditorTheme = CodeMirrorEditorView.theme({
  "&": {
    backgroundColor: "transparent",
    color: "var(--foreground)",
    height: "100%",
  },
  ".cm-content": {
    caretColor: "var(--foreground)",
    minHeight: "calc(100dvh - 13rem)",
    padding: "24px 0",
  },
  ".cm-focused": {
    outline: "none",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    border: "0",
    color: "var(--muted-foreground)",
  },
  ".cm-line": {
    padding: "0 24px",
  },
  ".cm-scroller": {
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    fontSize: "14px",
    lineHeight: "1.7",
  },
  "&.cm-focused .cm-cursor": {
    borderLeftColor: "var(--foreground)",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "rgb(37 99 235 / 0.22)",
  },
});

function updateSelectedTextFromView(
  view: EditorView,
  setSelectedText: (text: string) => void,
  options: { clearOnEmpty?: boolean; lockSelection?: boolean } = {}
) {
  const { empty, from, to } = view.state.selection;

  if (empty) {
    if (options.clearOnEmpty) {
      setSelectedText("");
      view.dispatch(
        view.state.tr
          .setMeta(lockedSelectionPluginKey, { type: "clear" })
          .setMeta("no-save", true)
      );
    }
    return;
  }

  const selectedText = view.state.doc.textBetween(from, to, "\n").trim();

  if (!selectedText) {
    return;
  }

  setSelectedText(selectedText);

  if (options.lockSelection) {
    view.dispatch(
      view.state.tr
        .setMeta(lockedSelectionPluginKey, { from, to, type: "set" })
        .setMeta("no-save", true)
    );
  }
}

function lockDomSelectionInView(
  view: EditorView,
  setSelectedText: (text: string) => void
) {
  const selection = window.getSelection();
  if (!(selection && selection.rangeCount > 0 && !selection.isCollapsed)) {
    return;
  }

  const range = selection.getRangeAt(0);
  if (
    !(
      view.dom.contains(range.startContainer) &&
      view.dom.contains(range.endContainer)
    )
  ) {
    return;
  }

  try {
    const anchor = view.posAtDOM(range.startContainer, range.startOffset);
    const head = view.posAtDOM(range.endContainer, range.endOffset);
    const from = Math.min(anchor, head);
    const to = Math.max(anchor, head);

    if (from === to) {
      return;
    }

    const selectedText = view.state.doc.textBetween(from, to, "\n").trim();
    if (!selectedText) {
      return;
    }

    setSelectedText(selectedText);
    view.dispatch(
      view.state.tr
        .setMeta(lockedSelectionPluginKey, { from, to, type: "set" })
        .setMeta("no-save", true)
    );
  } catch {
    updateSelectedTextFromView(view, setSelectedText, {
      lockSelection: true,
    });
  }
}

function clearLockedSelectionInView(
  view: EditorView,
  setSelectedText: (text: string) => void
) {
  setSelectedText("");
  view.dispatch(
    view.state.tr
      .setMeta(lockedSelectionPluginKey, { type: "clear" })
      .setMeta("no-save", true)
  );
}

function dispatchAndFocus(view: EditorView, transaction = view.state.tr) {
  view.dispatch(transaction.scrollIntoView());
  view.focus();
}

function selectionAllowsBlockFormat(view: EditorView) {
  const { from, to, empty } = view.state.selection;

  if (empty) {
    return true;
  }

  let allowsBlockFormat = true;

  view.state.doc.nodesBetween(from, to, (node, position) => {
    if (!node.isTextblock) {
      return;
    }

    const blockStart = position + 1;
    const blockEnd = position + node.nodeSize - 1;

    if (from > blockStart || to < blockEnd) {
      allowsBlockFormat = false;
      return false;
    }
  });

  return allowsBlockFormat;
}

function applyInlineMark(
  editorRef: MutableRefObject<EditorView | null>,
  markName: "strong" | "em" | "code"
) {
  const view = editorRef.current;

  if (!view) {
    return;
  }

  const markType = view.state.schema.marks[markName];

  if (!markType) {
    return;
  }

  const { empty, from, to, $from } = view.state.selection;
  const transaction = view.state.tr;

  if (empty) {
    const marks = view.state.storedMarks ?? $from.marks();

    if (markType.isInSet(marks)) {
      transaction.removeStoredMark(markType);
    } else {
      transaction.addStoredMark(markType.create());
    }
  } else if (view.state.doc.rangeHasMark(from, to, markType)) {
    transaction.removeMark(from, to, markType);
  } else {
    transaction.addMark(from, to, markType.create());
  }

  dispatchAndFocus(view, transaction);
}

function applyBlockFormat(
  editorRef: MutableRefObject<EditorView | null>,
  format: BlockFormat
) {
  const view = editorRef.current;

  if (!view) {
    return;
  }

  if (!selectionAllowsBlockFormat(view)) {
    view.focus();
    return;
  }

  const { from, to } = view.state.selection;
  const {
    blockquote,
    bullet_list: bulletList,
    heading,
    ordered_list: orderedList,
    paragraph,
  } = view.state.schema.nodes;

  if (format === "bullet" && bulletList) {
    wrapInList(bulletList)(
      view.state,
      (transaction) => view.dispatch(transaction),
      view
    );
    view.focus();
    return;
  }

  if (format === "ordered" && orderedList) {
    wrapInList(orderedList)(
      view.state,
      (transaction) => view.dispatch(transaction),
      view
    );
    view.focus();
    return;
  }

  if (format === "quote" && blockquote) {
    const range = view.state.selection.$from.blockRange(
      view.state.selection.$to
    );

    if (!range) {
      view.focus();
      return;
    }

    try {
      dispatchAndFocus(view, view.state.tr.wrap(range, [{ type: blockquote }]));
    } catch {
      view.focus();
    }
    return;
  }

  if (format === "normal" && paragraph) {
    dispatchAndFocus(view, view.state.tr.setBlockType(from, to, paragraph));
    return;
  }

  if (heading) {
    const level = format === "h1" ? 1 : format === "h2" ? 2 : 3;
    dispatchAndFocus(
      view,
      view.state.tr.setBlockType(from, to, heading, { level })
    );
  }
}

function CanvasCodeEditor({
  content,
  language,
  setContent,
  setSelectedText,
}: {
  content: string;
  language?: string;
  setContent: (content: string) => void;
  setSelectedText: (text: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<CodeMirrorEditorView | null>(null);
  const latestContentRef = useRef(content);
  const normalizedLanguage = normalizeCanvasLanguage(language);

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const updateListener = CodeMirrorEditorView.updateListener.of((update) => {
      if (update.docChanged) {
        const isRemote = update.transactions.some((transaction) =>
          transaction.annotation(CodeMirrorTransaction.remote)
        );

        if (!isRemote) {
          const nextContent = update.state.doc.toString();
          latestContentRef.current = nextContent;
          setContent(nextContent);
        }
      }

      if (update.selectionSet) {
        const selection = update.state.selection.main;
        if (!selection.empty) {
          const selectedText = update.state
            .sliceDoc(selection.from, selection.to)
            .trim();

          if (selectedText) {
            setSelectedText(selectedText);
          }
        }
      }
    });

    const state = CodeMirrorState.create({
      doc: latestContentRef.current,
      extensions: [
        basicSetup,
        ...getCodeLanguageExtensions(normalizedLanguage),
        codeEditorTheme,
        CodeMirrorEditorView.lineWrapping,
        updateListener,
      ],
    });

    const view = new CodeMirrorEditorView({
      parent: containerRef.current,
      state,
    });
    editorRef.current = view;

    return () => {
      view.destroy();
      editorRef.current = null;
    };
  }, [normalizedLanguage, setContent, setSelectedText]);

  useEffect(() => {
    const view = editorRef.current;

    if (!view) {
      return;
    }

    const currentContent = view.state.doc.toString();

    if (currentContent === content || latestContentRef.current === content) {
      latestContentRef.current = content;
      return;
    }

    view.dispatch({
      annotations: [CodeMirrorTransaction.remote.of(true)],
      changes: {
        from: 0,
        insert: content,
        to: currentContent.length,
      },
    });
    latestContentRef.current = content;
  }, [content]);

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-background">
      {!content.trim() && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-1 px-6 py-6 font-mono text-muted-foreground/55 text-sm">
          在 Canvas 中开始编写代码...
        </div>
      )}
      <div className="h-full overflow-hidden" ref={containerRef} />
    </div>
  );
}

function CanvasRichEditor({
  content,
  editorRef,
  setContent,
  setSelectedText,
}: {
  content: string;
  editorRef: MutableRefObject<EditorView | null>;
  setContent: (content: string) => void;
  setSelectedText: (text: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const latestContentRef = useRef(content);

  const syncContentFromView = useCallback(
    (nextContent: string, _debounce: boolean) => {
      latestContentRef.current = nextContent;
      setContent(nextContent);
    },
    [setContent]
  );

  useEffect(() => {
    if (!(containerRef.current && !editorRef.current)) {
      return;
    }

    const state = EditorState.create({
      doc: buildDocumentFromContent(latestContentRef.current),
      plugins: [
        ...exampleSetup({ schema: documentSchema, menuBar: false }),
        inputRules({
          rules: [
            headingRule(1),
            headingRule(2),
            headingRule(3),
            headingRule(4),
            headingRule(5),
            headingRule(6),
          ],
        }),
        lockedSelectionPlugin,
        tableEditing(),
      ],
    });

    editorRef.current = new EditorView(containerRef.current, {
      state,
      dispatchTransaction: (transaction) => {
        handleTransaction({
          transaction,
          editorRef,
          onSaveContent: syncContentFromView,
        });

        if (editorRef.current) {
          updateSelectedTextFromView(editorRef.current, setSelectedText);
        }
      },
      handleDOMEvents: {
        keyup(view) {
          updateSelectedTextFromView(view, setSelectedText, {
            lockSelection: true,
          });
          return false;
        },
        mousedown(view) {
          clearLockedSelectionInView(view, setSelectedText);
          return false;
        },
        mouseup(view) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              lockDomSelectionInView(view, setSelectedText);
            })
          );
          return false;
        },
      },
    });

    return () => {
      editorRef.current?.destroy();
      editorRef.current = null;
    };
  }, [editorRef, setSelectedText, syncContentFromView]);

  useEffect(() => {
    const view = editorRef.current;

    if (!view) {
      return;
    }

    const currentContent = buildContentFromDocument(view.state.doc);

    if (currentContent === content || latestContentRef.current === content) {
      latestContentRef.current = content;
      return;
    }

    const nextDocument = buildDocumentFromContent(content);
    const transaction = view.state.tr.replaceWith(
      0,
      view.state.doc.content.size,
      nextDocument.content
    );

    transaction.setMeta("no-save", true);
    view.dispatch(transaction);
    latestContentRef.current = content;
  }, [content, editorRef]);

  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto bg-background">
      {!content.trim() && (
        <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto w-full max-w-3xl px-8 py-8 text-[17px] text-muted-foreground/55 leading-9 md:px-10 xl:px-12">
          在 Canvas 中开始写作...
        </div>
      )}
      <div
        className={cn(
          "canvas-rich-editor prose prose-neutral dark:prose-invert max-w-none text-[17px] leading-9",
          "[&_.ProseMirror]:mx-auto [&_.ProseMirror]:min-h-[calc(100dvh-13rem)] [&_.ProseMirror]:w-full [&_.ProseMirror]:max-w-3xl",
          "[&_.ProseMirror]:px-8 [&_.ProseMirror]:py-8 md:[&_.ProseMirror]:px-10 xl:[&_.ProseMirror]:px-12",
          "[&_.ProseMirror_h1]:mt-0 [&_.ProseMirror_h1]:mb-8 [&_.ProseMirror_h1]:font-semibold [&_.ProseMirror_h1]:text-[30px] [&_.ProseMirror_h1]:leading-tight",
          "[&_.ProseMirror_h2]:mt-12 [&_.ProseMirror_h2]:mb-5 [&_.ProseMirror_h2]:font-semibold [&_.ProseMirror_h2]:text-[24px]",
          "[&_.ProseMirror_h3]:mt-9 [&_.ProseMirror_h3]:mb-4 [&_.ProseMirror_h3]:font-semibold [&_.ProseMirror_h3]:text-[19px]",
          "[&_.ProseMirror_p]:my-5 [&_.ProseMirror_p]:leading-9",
          "[&_.ProseMirror_li]:my-2 [&_.ProseMirror_ul]:my-5 [&_.ProseMirror_ol]:my-5",
          "[&_.ProseMirror_code]:rounded-md [&_.ProseMirror_code]:bg-muted [&_.ProseMirror_code]:px-1.5 [&_.ProseMirror_code]:py-0.5 [&_.ProseMirror_code]:font-mono [&_.ProseMirror_code]:text-[0.92em]",
          "[&_.ProseMirror_pre]:my-6 [&_.ProseMirror_pre]:overflow-x-auto [&_.ProseMirror_pre]:rounded-lg [&_.ProseMirror_pre]:bg-muted [&_.ProseMirror_pre]:p-4 [&_.ProseMirror_pre]:text-foreground",
          "[&_.ProseMirror_pre_code]:bg-transparent [&_.ProseMirror_pre_code]:p-0 [&_.ProseMirror_pre_code]:text-inherit",
          "[&_.ProseMirror_blockquote]:my-6 [&_.ProseMirror_blockquote]:border-l-4 [&_.ProseMirror_blockquote]:border-border [&_.ProseMirror_blockquote]:pl-5 [&_.ProseMirror_blockquote]:text-muted-foreground",
          "[&_.ProseMirror_table]:my-6 [&_.ProseMirror_table]:w-full [&_.ProseMirror_table]:border-collapse [&_.ProseMirror_table]:overflow-hidden [&_.ProseMirror_table]:rounded-lg",
          "[&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-border [&_.ProseMirror_th]:bg-muted/70 [&_.ProseMirror_th]:px-3 [&_.ProseMirror_th]:py-2 [&_.ProseMirror_th]:text-left [&_.ProseMirror_th]:font-semibold",
          "[&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-border [&_.ProseMirror_td]:px-3 [&_.ProseMirror_td]:py-2 [&_.ProseMirror_td]:align-top"
        )}
        ref={containerRef}
      />
    </div>
  );
}

export function CanvasWorkspace() {
  const {
    activeCanvasId,
    activeVersionIndex,
    canGoToNextVersion,
    canGoToPreviousVersion,
    canvases,
    content,
    goToNextVersion,
    goToPreviousVersion,
    isCanvasDirty,
    kind,
    language,
    openCanvas,
    saveCanvasVersion,
    selectedText,
    setCanvasVisible,
    setContent,
    setSelectedText,
    setTitle,
    title,
    versions,
  } = useCanvas();
  const editorRef = useRef<EditorView | null>(null);
  const [isFormatToolbarVisible, setFormatToolbarVisible] = useState(false);
  const displayTitle = normalizeCanvasTitle(title);
  const versionLabel =
    activeVersionIndex >= 0
      ? `版本 ${activeVersionIndex + 1}/${versions.length}`
      : "未保存版本";
  const saveStatus = isCanvasDirty
    ? `${versionLabel} · 未保存`
    : activeVersionIndex >= 0
      ? `${versionLabel} · 已保存`
      : versionLabel;
  const contentLength = useMemo(() => content.trim().length, [content]);
  const languageLabel = getLanguageLabel(language);

  const copyCanvasContent = useCallback(async () => {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(content);
    }
  }, [content]);

  return (
    <section className="hidden min-w-0 flex-1 bg-background p-4 lg:flex">
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-border/70 bg-card shadow-[var(--shadow-card)]">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border/70 px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label="切换 Canvas"
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  type="button"
                >
                  {kind === "code" ? (
                    <Code2Icon className="size-5" />
                  ) : (
                    <FileTextIcon className="size-5" />
                  )}
                  {canvases.length > 1 && (
                    <ChevronDownIcon className="size-4" />
                  )}
                </button>
              </DropdownMenuTrigger>
              {canvases.length > 1 && (
                <DropdownMenuContent
                  align="start"
                  className="w-72 rounded-2xl p-2"
                >
                  {canvases.map((canvas, index) => (
                    <DropdownMenuItem
                      className="gap-3 rounded-xl py-2.5"
                      key={canvas.id}
                      onSelect={() => openCanvas(canvas.id)}
                    >
                      <CheckIcon
                        className={cn(
                          "size-4 shrink-0",
                          canvas.id === activeCanvasId
                            ? "opacity-100"
                            : "opacity-0"
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-[14px]">
                          {index + 1}. {normalizeCanvasTitle(canvas.title)}
                        </div>
                        <div className="text-muted-foreground text-xs">
                          {canvas.kind === "code"
                            ? getLanguageLabel(canvas.language)
                            : "Markdown"}{" "}
                          · {canvas.versions.length || 1} 个版本
                        </div>
                      </div>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              )}
            </DropdownMenu>
            <input
              aria-label="画布标题"
              className="min-w-0 flex-1 bg-transparent font-semibold text-[17px] text-foreground outline-none placeholder:text-muted-foreground/40"
              onBlur={() => {
                if (title !== displayTitle) {
                  setTitle(displayTitle);
                }
              }}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="未命名画布"
              value={title}
            />
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <CanvasIconButton
              disabled={!canGoToPreviousVersion}
              label="上一版"
              onClick={goToPreviousVersion}
            >
              <Undo2Icon className="size-5" />
            </CanvasIconButton>
            <CanvasIconButton
              disabled={!canGoToNextVersion}
              label="下一版"
              onClick={goToNextVersion}
            >
              <Redo2Icon className="size-5" />
            </CanvasIconButton>
            <CanvasIconButton
              label={isCanvasDirty ? "保存当前版本" : "已保存"}
              onClick={saveCanvasVersion}
            >
              {isCanvasDirty ? (
                <SaveIcon className="size-5" />
              ) : (
                <CheckIcon className="size-5" />
              )}
            </CanvasIconButton>
            <CanvasIconButton
              active={isFormatToolbarVisible}
              label={isFormatToolbarVisible ? "隐藏工具" : "显示工具"}
              onClick={() =>
                setFormatToolbarVisible((currentValue) => !currentValue)
              }
            >
              <MoreVerticalIcon className="size-5" />
            </CanvasIconButton>
            <CanvasIconButton
              label="关闭 Canvas"
              onClick={() => setCanvasVisible(false)}
            >
              <XIcon className="size-5" />
            </CanvasIconButton>
          </div>
        </header>

        {isFormatToolbarVisible && (
          <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border/50 px-5">
            {kind === "markdown" && (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="inline-flex h-8 items-center gap-2 rounded-lg px-2.5 font-medium text-[14px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onMouseDown={(event) => event.preventDefault()}
                      type="button"
                    >
                      文本样式
                      <ChevronDownIcon className="size-4 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="w-72 rounded-2xl p-2"
                  >
                    <DropdownMenuItem
                      className="gap-3 rounded-xl py-2.5"
                      onClick={() => applyBlockFormat(editorRef, "normal")}
                    >
                      <CheckIcon className="size-4 opacity-70" />
                      <span className="text-[15px]">普通文本</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="gap-3 rounded-xl py-3"
                      onClick={() => applyBlockFormat(editorRef, "h1")}
                    >
                      <Heading1Icon className="size-5" />
                      <span className="font-semibold text-[24px] leading-7">
                        标题 1
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="gap-3 rounded-xl py-3"
                      onClick={() => applyBlockFormat(editorRef, "h2")}
                    >
                      <Heading2Icon className="size-5" />
                      <span className="font-semibold text-[20px] leading-6">
                        标题 2
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="gap-3 rounded-xl py-3"
                      onClick={() => applyBlockFormat(editorRef, "h3")}
                    >
                      <Heading3Icon className="size-5" />
                      <span className="font-semibold text-[17px] leading-6">
                        标题 3
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <div className="mx-1 h-5 w-px bg-border" />
                <ToolbarButton
                  label="加粗"
                  onClick={() => applyInlineMark(editorRef, "strong")}
                >
                  <BoldIcon className="size-4" />
                </ToolbarButton>
                <ToolbarButton
                  label="斜体"
                  onClick={() => applyInlineMark(editorRef, "em")}
                >
                  <ItalicIcon className="size-4" />
                </ToolbarButton>
                <ToolbarButton
                  label="无序列表"
                  onClick={() => applyBlockFormat(editorRef, "bullet")}
                >
                  <ListIcon className="size-4" />
                </ToolbarButton>
                <ToolbarButton
                  label="有序列表"
                  onClick={() => applyBlockFormat(editorRef, "ordered")}
                >
                  <ListOrderedIcon className="size-4" />
                </ToolbarButton>
                <ToolbarButton
                  label="引用"
                  onClick={() => applyBlockFormat(editorRef, "quote")}
                >
                  <QuoteIcon className="size-4" />
                </ToolbarButton>
                <ToolbarButton
                  label="行内代码"
                  onClick={() => applyInlineMark(editorRef, "code")}
                >
                  <Code2Icon className="size-4" />
                </ToolbarButton>
              </>
            )}

            <div className="ml-auto flex items-center gap-1">
              <ToolbarButton
                label={kind === "code" ? "复制代码" : "复制 Markdown"}
                onClick={copyCanvasContent}
              >
                <CopyIcon className="size-4" />
              </ToolbarButton>
              <ToolbarButton
                label="清空草稿"
                onClick={() => {
                  setContent("");
                  setSelectedText("");
                }}
              >
                <Trash2Icon className="size-4" />
              </ToolbarButton>
            </div>
          </div>
        )}

        {kind === "code" ? (
          <CanvasCodeEditor
            content={content}
            language={language}
            setContent={setContent}
            setSelectedText={setSelectedText}
          />
        ) : (
          <CanvasRichEditor
            content={content}
            editorRef={editorRef}
            setContent={setContent}
            setSelectedText={setSelectedText}
          />
        )}

        <footer className="flex h-10 shrink-0 items-center justify-between border-t border-border/50 px-6 text-muted-foreground text-xs">
          <span>
            {contentLength > 0
              ? kind === "code"
                ? `${contentLength} 字符 · ${languageLabel}`
                : `${contentLength} 字`
              : "空白画布"}
          </span>
          <span>{selectedText ? "已选中文本" : saveStatus}</span>
        </footer>
      </div>
    </section>
  );
}
