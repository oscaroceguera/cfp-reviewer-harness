import { describe, expect, it } from "vitest";
import { DenyAllApprover } from "../../src/shared/approver.js";
import { MemoryTracer } from "../../src/shared/trace.js";
import { runAgent } from "../../src/scratch/agent.js";
import { REVIEWER_POLICY } from "../../src/scratch/policy.js";
import { ScriptedLlm } from "../../src/scratch/scripted-llm.js";
import { createTools } from "../../src/scratch/tools.js";
import { createCfpService } from "../../src/shared/cfp-service.js";
import { loadProposals } from "../../src/shared/proposals.js";

const base = (llm: ScriptedLlm, maxIterations?: number) => ({
  llm,
  tools: createTools(createCfpService(loadProposals())),
  policy: REVIEWER_POLICY,
  approver: new DenyAllApprover(),
  tracer: new MemoryTracer(),
  system: "test",
  task: "Revisa P-001",
  runId: "test",
  ...(maxIterations ? { maxIterations } : {}),
});

describe("A1 · el loop del agente", () => {
  it("modelo -> tool -> resultado -> modelo, y para cuando ya no pide tools", async () => {
    const llm = new ScriptedLlm([
      { toolCalls: [{ name: "get_proposal", args: { id: "P-001" } }] },
      { text: "Listo." },
    ]);
    const result = await runAgent(base(llm));
    expect(result.stopReason).toBe("end_turn");
    expect(result.iterations).toBe(2);
    expect(result.text).toBe("Listo.");
    // El segundo request ya incluye el resultado de la tool
    const toolMsg = llm.requests[1]!.messages.find((m) => m.role === "tool");
    expect(toolMsg?.content).toContain("React Server Components");
  });

  it("corta en maxIterations aunque el modelo quiera seguir (presupuesto)", async () => {
    const forever = Array.from({ length: 10 }, () => ({
      toolCalls: [{ name: "list_proposals", args: {} }],
    }));
    const result = await runAgent(base(new ScriptedLlm(forever), 3));
    expect(result.stopReason).toBe("max_iterations");
    expect(result.iterations).toBe(3);
  });

  it("una tool que no existe regresa un error al modelo, no truena el proceso", async () => {
    const llm = new ScriptedLlm([
      { toolCalls: [{ name: "delete_everything", args: {} }] },
      { text: "ok" },
    ]);
    const result = await runAgent(base(llm));
    const toolMsg = result.messages.find((m) => m.role === "tool");
    expect(toolMsg?.content).toContain("no existe");
  });

  it("manda las tools al modelo como JSON Schema generado desde Zod", async () => {
    const llm = new ScriptedLlm([{ text: "ok" }]);
    await runAgent(base(llm));
    const save = llm.requests[0]!.tools.find((t) => t.name === "save_review");
    expect(save?.parameters).toMatchObject({
      type: "object",
      required: expect.arrayContaining(["proposalId", "scores"]),
    });
  });
});
