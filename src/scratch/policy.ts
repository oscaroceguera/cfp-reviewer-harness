/**
 * Permisos EN CÓDIGO. El prompt puede pedir "no rechaces propuestas", pero
 * aquí es donde de verdad se impide.
 */
export type Decision = "allow" | "ask" | "deny";

export type Policy = {
  /** Se ejecutan sin preguntar. */
  allow: string[];
  /** Nunca se ejecutan, aunque un humano diga que sí. */
  deny: string[];
  // Todo lo demás (registrado pero fuera de la allowlist) pide aprobación humana.
};

export const REVIEWER_POLICY: Policy = {
  allow: ["list_proposals", "get_proposal", "find_similar", "save_review"],
  deny: ["email_speaker"], // un correo a un speaker siempre lo escribe una persona
};

export function decide(policy: Policy, toolName: string): Decision {
  if (policy.deny.includes(toolName)) return "deny";
  if (policy.allow.includes(toolName)) return "allow";
  return "ask";
}
