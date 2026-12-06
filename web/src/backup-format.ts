import { z } from "zod";
import { colors, habitIcons, kinds, levels, type Workspace } from "./model";

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().min(1).max(max);
const date = z.iso.date();
const rows = <T extends z.ZodType<{ id: string }>>(schema: T, limit: number) =>
  z
    .array(schema)
    .max(limit)
    .refine(
      (items) => new Set(items.map((item) => item.id)).size === items.length,
    );

const savedWorkspace = z.object({
  name: text(60),
  courseList: rows(
    z.object({ id, name: text(80), code: text(20), color: z.enum(colors) }),
    150,
  ),
  tasks: rows(
    z.object({
      id,
      title: text(180),
      course: z.string().max(64),
      kind: z.enum(kinds),
      priority: z.enum(levels),
      due: date,
      done: z.boolean(),
    }),
    5000,
  ),
  habits: rows(
    z.object({
      id,
      title: text(100),
      icon: z.enum(habitIcons),
      days: z.array(date).max(3660),
    }),
    150,
  ),
  sessions: rows(
    z.object({
      id,
      date,
      minutes: z.number().positive().max(1440),
      task: z.string().max(180),
    }),
    10000,
  ),
  memories: z.array(z.string().max(300)).max(30),
  checkIns: z
    .array(
      z.object({
        date,
        energy: z.enum(["Low", "Steady", "High"]),
        note: z.string().max(800),
      }),
    )
    .max(3660)
    .optional(),
  memoryOn: z.boolean(),
  focusMinutes: z.number().int().min(1).max(180),
  reducedMotion: z.boolean(),
});
export function validateWorkspace(data: unknown): Workspace {
  const result = savedWorkspace.safeParse(data);
  if (!result.success)
    throw new Error("This file does not contain a valid AURA workspace.");
  return result.data;
}
export async function loadBackup(file: File): Promise<Workspace> {
  if (file.size > 16 * 1024 * 1024)
    throw new Error("Choose a backup smaller than 16 MB.");
  let contents;
  try {
    contents = JSON.parse(await file.text());
  } catch {
    throw new Error("Choose a JSON backup exported from AURA.");
  }
  if (contents?.format !== "aura-workspace" || contents.version !== 1)
    throw new Error("Choose an AURA workspace backup in a supported format.");
  return validateWorkspace(contents.workspace);
}
