import { z } from "zod";
export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^HU-DENT-\d{4}-[0-9A-HJKMNP-TV-Z]{16}$/);
export const field = z.string().trim().min(1).max(200);
const optional = field.optional(),
  year = z
    .string()
    .regex(/^(19|20)\d\d$/)
    .optional(),
  amount = z
    .string()
    .regex(/^\d{1,5}(\.\d{1,2})?$/)
    .optional();
export const fields = {
  name: field,
  arabic: optional,
  title: field,
  type: field,
  qualification: optional,
  program: optional,
  graduation: year,
  completion: year,
  issued: z.string().date(),
  expires: z.string().date().optional(),
  hours: amount,
  credits: amount,
  institution: field.default("The Hashemite University"),
  faculty: field.default("Faculty of Dentistry"),
  student: optional,
  reference: optional,
  notes: z.string().max(2000).optional(),
};
export const metadata = z
  .object(fields)
  .strict()
  .superRefine((m, c) => {
    const required = (k: keyof typeof fields) => {
      if (!m[k])
        c.addIssue({
          code: "custom",
          path: [k],
          message: "Required for this type",
        });
    };
    if (m.type === "Graduation") required("graduation");
    if (["Graduation", "Academic Qualification"].includes(m.type))
      required("qualification");
    if (
      ["Training", "Attendance", "Course Completion", "Workshop"].includes(
        m.type,
      )
    )
      required("program");
    if (m.type === "Training") required("hours");
    if (m.expires && m.expires < m.issued)
      c.addIssue({
        code: "custom",
        path: ["expires"],
        message: "Before issue date",
      });
  });
export type Meta = z.infer<typeof metadata>;
const unit = z.number().min(0).max(1);
export const dimensions = z.object({
  w: z.number().positive(),
  h: z.number().positive(),
  rotation: z.number(),
  format: z.enum(["pdf", "jpeg", "png"]),
  pages: z.literal(1),
  page: z.literal(0),
});
export type Dimensions = z.infer<typeof dimensions>;
export const layout = z
  .object({
    qx: unit,
    qy: unit,
    size: z.number().min(0.04).max(0.6),
    x: unit,
    y: unit,
    font: z.number().min(0.004).max(0.03),
    family: z.enum(["Sans", "Bold"]),
    color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
    align: z.enum(["left", "center", "right"]),
    white: z.boolean(),
  })
  .strict();
export type Layout = z.infer<typeof layout>;
export const initial: Layout = {
  qx: 0.07,
  qy: 0.7,
  size: 0.12,
  x: 0.24,
  y: 0.78,
  font: 0.014,
  family: "Sans",
  color: "#241732",
  align: "left",
  white: false,
};
export function compatible(a: Dimensions, b: Dimensions) {
  return (
    Math.abs(a.w / a.h / (b.w / b.h) - 1) < 0.002 &&
    a.pages === b.pages &&
    a.w > a.h === b.w > b.h
  );
}
export function boxes(p: Layout, d: Dimensions) {
  const r = d.w / d.h;
  return {
    qr: { x: p.qx, y: p.qy, w: p.size, h: p.size * r },
    id: { x: p.x, y: p.y, w: p.font * 22, h: p.font * 1.5 * r },
  };
}
export function warning(p: Layout, d: Dimensions) {
  if (!layout.safeParse(p).success) return "Invalid placement";
  const { qr: a, id: b } = boxes(p, d);
  if ([a, b].some((v) => v.x + v.w > 1 || v.y + v.h > 1))
    return "Outside document";
  if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
    return "Overlapping stamps";
  if (a.w * d.w < (d.format === "pdf" ? 60 : 180)) return "QR too small";
  return "";
}
