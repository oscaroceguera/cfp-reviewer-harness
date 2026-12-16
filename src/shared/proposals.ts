import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

/** Una propuesta del CFP (datos de ejemplo, ficticios). */
export const ProposalSchema = z.object({
  id: z.string(),
  title: z.string(),
  speaker: z.string(),
  level: z.enum(["principiante", "intermedio", "avanzado"]),
  format: z.enum(["lightning-10", "charla-30", "taller-90"]),
  abstract: z.string(),
  bio: z.string(),
});

export type Proposal = z.infer<typeof ProposalSchema>;

const FileSchema = z.object({ proposals: z.array(ProposalSchema) });

export const DEFAULT_PROPOSALS_PATH = fileURLToPath(
  new URL("../../data/proposals.json", import.meta.url),
);

/** Lee y VALIDA el JSON: si alguien rompe el archivo, truena aquí y no a media revisión. */
export function loadProposals(path = DEFAULT_PROPOSALS_PATH): Proposal[] {
  return FileSchema.parse(JSON.parse(readFileSync(path, "utf8"))).proposals;
}

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
}

/** Similitud de Jaccard entre dos propuestas (0 = nada en común, 1 = idénticas). Sin modelo: código normal. */
export function similarity(a: Proposal, b: Proposal): number {
  const wa = words(a.title + " " + a.abstract);
  const wb = words(b.title + " " + b.abstract);
  const inter = [...wa].filter((w) => wb.has(w)).length;
  const union = new Set([...wa, ...wb]).size;
  return union === 0 ? 0 : inter / union;
}
