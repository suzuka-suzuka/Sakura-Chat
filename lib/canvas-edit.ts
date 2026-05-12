export type CanvasEditOperation =
  | {
      replacement: string;
      replaceAll?: boolean;
      target: string;
      type: "replace_text";
    }
  | {
      target: string;
      text: string;
      type: "insert_after";
    }
  | {
      target: string;
      text: string;
      type: "insert_before";
    }
  | {
      replacement: string;
      selection: string;
      type: "rewrite_selection";
    }
  | {
      text: string;
      type: "append";
    }
  | {
      columnIndex?: number;
      columnName?: string;
      rowIndex?: number;
      rowLabel?: string;
      type: "update_table_cell";
      value: string;
    };

export type CanvasEditResult = {
  appliedCount: number;
  content: string;
  failedOperations: string[];
};

function replaceText({
  content,
  replacement,
  replaceAll,
  target,
}: {
  content: string;
  replacement: string;
  replaceAll?: boolean;
  target: string;
}) {
  if (!target || !content.includes(target)) {
    return null;
  }

  return replaceAll
    ? content.split(target).join(replacement)
    : content.replace(target, replacement);
}

function insertAroundTarget({
  content,
  insertAfter,
  target,
  text,
}: {
  content: string;
  insertAfter: boolean;
  target: string;
  text: string;
}) {
  const targetIndex = content.indexOf(target);

  if (targetIndex === -1) {
    return null;
  }

  const insertIndex = insertAfter ? targetIndex + target.length : targetIndex;
  return `${content.slice(0, insertIndex)}${text}${content.slice(insertIndex)}`;
}

function splitTableRow(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function formatTableRow(cells: string[]) {
  return `| ${cells.join(" | ")} |`;
}

function isSeparatorRow(line: string) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function updateTableCell(
  content: string,
  operation: Extract<CanvasEditOperation, { type: "update_table_cell" }>
) {
  const lines = content.split("\n");

  for (let index = 0; index < lines.length - 1; index++) {
    if (!(lines[index].includes("|") && isSeparatorRow(lines[index + 1]))) {
      continue;
    }

    const headerCells = splitTableRow(lines[index]);
    const tableStart = index;
    let tableEnd = index + 2;

    while (tableEnd < lines.length && lines[tableEnd].includes("|")) {
      tableEnd++;
    }

    const columnIndex =
      typeof operation.columnIndex === "number"
        ? operation.columnIndex
        : headerCells.findIndex(
            (cell) =>
              cell === operation.columnName ||
              Boolean(
                operation.columnName && cell.includes(operation.columnName)
              )
          );
    const dataRows = lines.slice(tableStart + 2, tableEnd);
    const rowIndex =
      typeof operation.rowIndex === "number"
        ? operation.rowIndex
        : dataRows.findIndex((row) => {
            const firstCell = splitTableRow(row)[0] ?? "";
            return (
              firstCell === operation.rowLabel ||
              Boolean(
                operation.rowLabel && firstCell.includes(operation.rowLabel)
              )
            );
          });

    if (
      columnIndex < 0 ||
      rowIndex < 0 ||
      rowIndex >= dataRows.length ||
      columnIndex >= headerCells.length
    ) {
      continue;
    }

    const absoluteRowIndex = tableStart + 2 + rowIndex;
    const rowCells = splitTableRow(lines[absoluteRowIndex]);
    while (rowCells.length < headerCells.length) {
      rowCells.push("");
    }
    rowCells[columnIndex] = operation.value;
    lines[absoluteRowIndex] = formatTableRow(rowCells);
    return lines.join("\n");
  }

  return null;
}

export function applyCanvasEditOperations(
  content: string,
  operations: CanvasEditOperation[]
): CanvasEditResult {
  let nextContent = content;
  const failedOperations: string[] = [];
  let appliedCount = 0;

  for (const [index, operation] of operations.entries()) {
    let updatedContent: string | null = null;

    if (operation.type === "replace_text") {
      updatedContent = replaceText({
        content: nextContent,
        replacement: operation.replacement,
        replaceAll: operation.replaceAll,
        target: operation.target,
      });
    } else if (operation.type === "insert_after") {
      updatedContent = insertAroundTarget({
        content: nextContent,
        insertAfter: true,
        target: operation.target,
        text: operation.text,
      });
    } else if (operation.type === "insert_before") {
      updatedContent = insertAroundTarget({
        content: nextContent,
        insertAfter: false,
        target: operation.target,
        text: operation.text,
      });
    } else if (operation.type === "rewrite_selection") {
      updatedContent = replaceText({
        content: nextContent,
        replacement: operation.replacement,
        target: operation.selection,
      });
    } else if (operation.type === "append") {
      const separator = nextContent.trim() ? "\n\n" : "";
      updatedContent = `${nextContent}${separator}${operation.text}`;
    } else {
      updatedContent = updateTableCell(nextContent, operation);
    }

    if (updatedContent === null) {
      failedOperations.push(`${index + 1}:${operation.type}`);
      continue;
    }

    nextContent = updatedContent;
    appliedCount++;
  }

  return {
    appliedCount,
    content: nextContent,
    failedOperations,
  };
}
