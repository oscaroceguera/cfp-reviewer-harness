import { createInterface } from "node:readline/promises";

export type ApprovalRequest = { tool: string; args: unknown; reason: string };

/** Quién aprueba acciones sensibles. En consola, en Slack, en una web... o nadie (cron). */
export interface Approver {
  approve(req: ApprovalRequest): Promise<boolean>;
}

/** Para correr desatendido (cron, webhook): todo lo que necesita aprobación se niega. */
export class DenyAllApprover implements Approver {
  readonly asked: ApprovalRequest[] = [];
  async approve(req: ApprovalRequest) {
    this.asked.push(req);
    return false;
  }
}

/** Pregunta en la terminal. Solo se aprueba si escribes exactamente "si" o "yes". */
export class ConsoleApprover implements Approver {
  async approve(req: ApprovalRequest) {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const answer = await rl.question(
        `\n⚠️  El agente quiere ejecutar ${req.tool}\n   args: ${JSON.stringify(req.args)}\n   motivo: ${req.reason}\n¿Apruebas? (si/no): `,
      );
      return ["si", "sí", "yes"].includes(answer.trim().toLowerCase());
    } finally {
      rl.close();
    }
  }
}
