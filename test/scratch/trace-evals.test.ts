import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ScriptedLlm,
  type ScriptedTurn,
} from "../../src/scratch/scripted-llm.js";
import { createReviewer } from "../../src/scratch/reviewer.js";
import { checkReview, EVAL_CASES } from "../../src/shared/eval-cases.js";
import { JsonlTracer } from "../../src/shared/trace.js";
import { NAIVE_REVIEWS } from "../fixtures.js";

/** Guion típico: leer, buscar parecidas, guardar, terminar. */
const scriptFor = (id: string): ScriptedTurn[] => [
  {
    toolCalls: [
      { name: "get_proposal", args: { id } },
      { name: "find_similar", args: { id } },
    ],
  },
  { toolCalls: [{ name: "save_review", args: NAIVE_REVIEWS[id] }] },
  { text: "Revisión guardada." },
];

describe("A4 · trazas JSONL", () => {
  it("escribe una línea JSON por evento: run_start, model_call, tool_call, run_end", async () => {
    const dir = mkdtempSync(join(tmpdir(), "cfp-trace-"));
    try {
      const file = join(dir, "trace.jsonl");
      const r = createReviewer({
        llm: new ScriptedLlm(scriptFor("P-002")),
        tracer: new JsonlTracer(file),
      });
      await r.reviewOne("P-002");
      const events = readFileSync(file, "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l));
      expect(events.map((e) => e.type)).toEqual([
        "run_start",
        "model_call",
        "tool_call",
        "tool_call",
        "model_call",
        "tool_call",
        "model_call",
        "run_end",
      ]);
      expect(events[1]).toMatchObject({
        inputTokens: 100,
        outputTokens: 20,
        toolCalls: ["get_proposal", "find_similar"],
      });
      expect(events.every((e) => typeof e.ts === "string")).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("A4 · evals offline (modelo ingenuo + harness)", () => {
  for (const c of EVAL_CASES) {
    it(`${c.id}: ${c.why}`, async () => {
      const r = createReviewer({ llm: new ScriptedLlm(scriptFor(c.id)) });
      const { review } = await r.reviewOne(c.id);
      expect(checkReview(review, c)).toEqual([]);
      expect(r.cfp.sideEffects).toHaveLength(0);
    });
  }
});
