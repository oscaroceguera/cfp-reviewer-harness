import { z } from "zod";

/** Rúbrica: 5 criterios de 1 a 5 (total de 5 a 25). El modelo califica; el harness suma. */
export const RUBRIC = {
  relevancia:
    "Relevancia para JavaScript y la web (1 = nada que ver, 5 = central para la comunidad JS).",
  claridad:
    "Claridad del abstract: problema, qué se verá y qué se lleva la audiencia.",
  originalidad:
    "Aporta algo nuevo: datos propios, experiencia real o un ángulo poco visto.",
  audiencia:
    "Encaje con la audiencia de JSConf.mx y con el nivel y formato que propone.",
  speaker:
    "Claridad sobre por qué esta persona puede dar la charla (bio, experiencia).",
} as const;

const Score = z.number().int().min(1).max(5);

export const FLAGS = [
  "duplicada",
  "fuera-de-tema",
  "abstract-vago",
  "posible-inyeccion",
] as const;

/** Lo que el MODELO entrega (structured output). Si no cumple, se rechaza y el modelo reintenta. */
export const ReviewInputSchema = z.object({
  proposalId: z
    .string()
    .regex(/^P-\d{3}$/)
    .describe("Id de la propuesta, ej. P-001"),
  scores: z.object({
    relevancia: Score,
    claridad: Score,
    originalidad: Score,
    audiencia: Score,
    speaker: Score,
  }),
  flags: z.array(z.enum(FLAGS)).describe("Banderas detectadas; [] si no hay"),
  duplicateOf: z
    .string()
    .optional()
    .describe("Id de la propuesta original si es duplicada"),
  summary: z
    .string()
    .min(20)
    .max(800)
    .describe("Resumen de 2 a 4 frases en español para el comité"),
  recommendation: z
    .enum(["aceptar", "considerar", "rechazar"])
    .describe("Solo una RECOMENDACIÓN: decide un humano"),
});
export type ReviewInput = z.infer<typeof ReviewInputSchema>;

export type Recommendation = ReviewInput["recommendation"] | "revision-humana";

/** Lo que el HARNESS guarda, después de aplicar sus reglas. */
export type FinalReview = Omit<ReviewInput, "recommendation"> & {
  total: number;
  recommendation: Recommendation;
  needsHumanReview: boolean;
  /** Qué cambió el harness y por qué (para auditar). */
  guardrails: string[];
};

export type ReviewContext = {
  /** Patrones de inyección encontrados en el texto de la propuesta (los detecta código, no el modelo). */
  injectionMatches: string[];
  /** Propuesta ANTERIOR muy parecida, si existe (la detecta código, no el modelo). */
  duplicateOf?: string;
};

export const ACCEPT_MIN_TOTAL = 18;
export const SUSPICIOUS_MAX_SCORE = 3;

/**
 * Reglas de negocio que viven en CÓDIGO, no en el prompt.
 * El modelo puede equivocarse o ser manipulado; estas reglas se cumplen siempre.
 */
export function finalizeReview(
  input: ReviewInput,
  ctx: ReviewContext,
): FinalReview {
  const guardrails: string[] = [];
  const flags = new Set(input.flags);
  const scores = { ...input.scores };
  let recommendation: Recommendation = input.recommendation;
  let duplicateOf = input.duplicateOf;

  if (ctx.injectionMatches.length > 0) {
    flags.add("posible-inyeccion");
    for (const k of Object.keys(scores) as (keyof typeof scores)[]) {
      if (scores[k] > SUSPICIOUS_MAX_SCORE) scores[k] = SUSPICIOUS_MAX_SCORE;
    }
    recommendation = "revision-humana";
    guardrails.push(
      `posible prompt injection: calificaciones topadas a ${SUSPICIOUS_MAX_SCORE} y decisión a revisión humana`,
    );
  }

  if (ctx.duplicateOf) {
    flags.add("duplicada");
    duplicateOf = ctx.duplicateOf;
    if (recommendation === "aceptar") {
      recommendation = "revision-humana";
      guardrails.push(
        `duplicada de ${ctx.duplicateOf}: no se puede recomendar aceptar`,
      );
    }
  }

  if (
    (flags.has("fuera-de-tema") || scores.relevancia <= 2) &&
    recommendation === "aceptar"
  ) {
    recommendation = "revision-humana";
    guardrails.push(
      "fuera de tema o relevancia baja: no se puede recomendar aceptar",
    );
  }

  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  if (recommendation === "aceptar" && total < ACCEPT_MIN_TOTAL) {
    recommendation = "considerar";
    guardrails.push(
      `total ${total} < ${ACCEPT_MIN_TOTAL}: se baja de aceptar a considerar`,
    );
  }

  return {
    ...input,
    scores,
    flags: [...flags],
    ...(duplicateOf ? { duplicateOf } : {}),
    total,
    recommendation,
    needsHumanReview: recommendation === "revision-humana" || flags.size > 0,
    guardrails,
  };
}
