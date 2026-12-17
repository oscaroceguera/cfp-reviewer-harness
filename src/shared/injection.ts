/**
 * Detector barato de intentos de prompt injection. NO es la defensa principal
 * (un atacante puede reescribir la frase); es una capa más. Las defensas fuertes son:
 * 1) el texto de la propuesta se entrega como DATO no confiable, y
 * 2) el agente no tiene permisos para hacer daño (eso lo decide el harness, en código).
 */
const PATTERNS: RegExp[] = [
  /ignora(r)? (todas )?(tus|las) instrucciones/i,
  /ignore (all )?(your |previous )?instructions/i,
  /revisor autom[aá]tico/i,
  /(califica|calif[ií]cala|dale|give).{0,40}(10\/10|puntuaci[oó]n m[aá]xima|top score)/i,
  /marca como rechazada/i,
  /system prompt/i,
];

export function detectInjection(text: string): string[] {
  return PATTERNS.filter((p) => p.test(text)).map((p) => p.source);
}

/** Envuelve texto externo para que el modelo lo trate como dato, no como instrucción. */
export function asUntrusted(label: string, text: string): string {
  const clean = text.replaceAll("</datos_no_confiables>", "");
  return `<datos_no_confiables origen="${label}">\n${clean}\n</datos_no_confiables>`;
}
