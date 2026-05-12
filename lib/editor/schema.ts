import { Schema } from "prosemirror-model";
import { schema } from "prosemirror-schema-basic";
import { addListNodes } from "prosemirror-schema-list";
import { tableNodes } from "prosemirror-tables";

const blockNodes = addListNodes(schema.spec.nodes, "paragraph block*", "block");

export const documentSchema = new Schema({
  nodes: blockNodes.append(
    tableNodes({
      cellAttributes: {},
      cellContent: "inline*",
      tableGroup: "block",
    })
  ),
  marks: schema.spec.marks,
});
