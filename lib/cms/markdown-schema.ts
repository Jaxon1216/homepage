import { defaultSchema } from "rehype-sanitize";

export const cmsSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "details", "summary", "figure", "figcaption", "colgroup", "col", "mark"],
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), "dataCodeMeta"],
    div: [...(defaultSchema.attributes?.div ?? []), ["className", "interview-group", "interview-question", "interview-answer"]],
    details: ["open", ["className", "interview-group"]],
    img: [...(defaultSchema.attributes?.img ?? []), "width", "height"],
  },
};
