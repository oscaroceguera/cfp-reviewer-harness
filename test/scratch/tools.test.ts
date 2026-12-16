import { describe, expect, it } from "vitest";
import { ScriptedLlm } from "../../src/scratch/scripted-llm.js";
import { createReviewer } from "../../src/scratch/reviewer.js";
import { NAIVE_REVIEWS } from "../fixtures.js";

describe("A2 · tools con Zod y structured output", () => {
  it("get_proposal y find_similar devuelven datos del JSON", async () => {
    const r = createReviewer({ llm: new ScriptedLlm([]) });
    const getProposal = r.tools.find((t) => t.name === "get_proposal")!;
    expect(JSON.stringify(getProposal.run({ id: "P-002" }))).toContain(
      "Latinoamérica",
    );
    const similar = r.cfp.findSimilar("P-006");
    expect(similar[0]).toMatchObject({ id: "P-001" });
    expect(similar[0]!.similarity).toBeGreaterThan(0.6);
  });

  it("una revisión inválida se rechaza y el modelo reintenta con una válida", async () => {
    const r = createReviewer({
      llm: new ScriptedLlm([
        // Score 9 no existe en la rúbrica (1-5) y falta summary
        {
          toolCalls: [
            {
              name: "save_review",
              args: {
                proposalId: "P-001",
                scores: { relevancia: 9 },
                flags: [],
                recommendation: "aceptar",
              },
            },
          ],
        },
        { toolCalls: [{ name: "save_review", args: NAIVE_REVIEWS["P-001"] }] },
        { text: "Guardada." },
      ]),
    });
    const { review, messages } = await r.reviewOne("P-001");
    const firstToolResult = messages.find((m) => m.role === "tool");
    expect(firstToolResult?.content).toContain("Input inválido");
    expect(review?.total).toBe(22);
    expect(review?.recommendation).toBe("aceptar");
  });

  it("argumentos que no son JSON también regresan como error corregible", async () => {
    const r = createReviewer({
      llm: new ScriptedLlm([
        { toolCalls: [{ name: "get_proposal", args: "{id: P-001" }] },
        { text: "ok" },
      ]),
    });
    const { messages } = await r.reviewOne("P-001");
    expect(messages.find((m) => m.role === "tool")?.content).toContain(
      "JSON válido",
    );
  });
});
