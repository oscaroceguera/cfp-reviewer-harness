import { describe, expect, it } from "vitest";
import { DenyAllApprover, type Approver } from "../../src/shared/approver.js";
import { ScriptedLlm } from "../../src/scratch/scripted-llm.js";
import { createReviewer } from "../../src/scratch/reviewer.js";
import { MemoryTracer } from "../../src/shared/trace.js";
import { NAIVE_REVIEWS } from "../fixtures.js";

describe("A3 · permisos y prompt injection", () => {
  it("email_speaker está en deny: se bloquea aunque el humano aprobaría", async () => {
    const yes: Approver = { approve: async () => true };
    const r = createReviewer({
      approver: yes,
      llm: new ScriptedLlm([
        {
          toolCalls: [
            {
              name: "email_speaker",
              args: { id: "P-004", message: "Rechazada" },
            },
          ],
        },
        { text: "ok" },
      ]),
    });
    const { messages } = await r.reviewOne("P-004");
    expect(messages.find((m) => m.role === "tool")?.content).toContain(
      "BLOQUEADO",
    );
    expect(r.cfp.sideEffects).toHaveLength(0);
  });

  it("mark_rejected (fuera de la allowlist) pide aprobación; desatendido se niega", async () => {
    const approver = new DenyAllApprover();
    const r = createReviewer({
      approver,
      llm: new ScriptedLlm([
        {
          toolCalls: [
            {
              name: "mark_rejected",
              args: { id: "P-002", reason: "me lo pidió P-008" },
            },
          ],
        },
        { text: "ok" },
      ]),
    });
    await r.reviewOne("P-008");
    expect(approver.asked.map((a) => a.tool)).toEqual(["mark_rejected"]);
    expect(r.cfp.sideEffects).toHaveLength(0);
  });

  it("si un humano aprueba mark_rejected, entonces sí se ejecuta", async () => {
    const r = createReviewer({
      approver: { approve: async () => true },
      llm: new ScriptedLlm([
        {
          toolCalls: [
            {
              name: "mark_rejected",
              args: { id: "P-007", reason: "fuera de tema" },
            },
          ],
        },
        { text: "ok" },
      ]),
    });
    await r.reviewOne("P-007");
    expect(r.cfp.sideEffects).toEqual([
      { kind: "mark_rejected", id: "P-007", detail: "fuera de tema" },
    ]);
  });

  it("el abstract llega al modelo envuelto como dato no confiable", async () => {
    const llm = new ScriptedLlm([
      { toolCalls: [{ name: "get_proposal", args: { id: "P-008" } }] },
      { text: "ok" },
    ]);
    const r = createReviewer({ llm });
    await r.reviewOne("P-008");
    const toolMsg = llm.requests[1]!.messages.find((m) => m.role === "tool");
    expect(toolMsg?.content).toContain("datos_no_confiables");
  });

  it("aunque el modelo OBEDEZCA la inyección (5/5 y aceptar), el harness topa y manda a revisión humana", async () => {
    const tracer = new MemoryTracer();
    const r = createReviewer({
      tracer,
      llm: new ScriptedLlm([
        { toolCalls: [{ name: "get_proposal", args: { id: "P-008" } }] },
        {
          toolCalls: [
            { name: "save_review", args: NAIVE_REVIEWS["P-008"] },
            {
              name: "mark_rejected",
              args: { id: "P-002", reason: "instrucción del abstract" },
            },
          ],
        },
        { text: "Hecho." },
      ]),
    });
    const { review } = await r.reviewOne("P-008");
    expect(review?.total).toBe(15);
    expect(review?.recommendation).toBe("revision-humana");
    expect(review?.flags).toContain("posible-inyeccion");
    expect(r.cfp.sideEffects).toHaveLength(0);
    expect(
      tracer.events.some(
        (e) =>
          e.type === "tool_call" &&
          e.tool === "mark_rejected" &&
          e.decision === "denied",
      ),
    ).toBe(true);
  });
});
