import { DenyAllApprover, type Approver } from "../shared/approver.js";
import { createCfpService } from "../shared/cfp-service.js";
import { REVIEWER_SYSTEM_PROMPT, reviewTask } from "../shared/prompt.js";
import { loadProposals, type Proposal } from "../shared/proposals.js";
import { MemoryTracer, type Tracer } from "../shared/trace.js";
import { runAgent } from "./agent.js";
import type { LlmClient } from "./llm.js";
import { REVIEWER_POLICY, type Policy } from "./policy.js";
import { createTools } from "./tools.js";

export type ReviewerOptions = {
  llm: LlmClient;
  proposals?: Proposal[];
  approver?: Approver;
  tracer?: Tracer;
  policy?: Policy;
  maxIterations?: number;
};

/**
 * El harness completo. Decide la unidad de trabajo (UNA propuesta por corrida, contexto limpio),
 * qué tools hay, quién aprueba, qué se registra y cuándo parar.
 */
export function createReviewer(options: ReviewerOptions) {
  const proposals = options.proposals ?? loadProposals();
  const cfp = createCfpService(proposals);
  const tools = createTools(cfp);
  const tracer = options.tracer ?? new MemoryTracer();
  const approver = options.approver ?? new DenyAllApprover(); // por defecto: desatendido y seguro

  async function reviewOne(proposalId: string) {
    const runId = `${proposalId}-${Date.now()}`;
    const t0 = performance.now();
    tracer.log({ type: "run_start", runId, proposalId, engine: "scratch" });
    const result = await runAgent({
      llm: options.llm,
      tools,
      policy: options.policy ?? REVIEWER_POLICY,
      approver,
      tracer,
      system: REVIEWER_SYSTEM_PROMPT,
      task: reviewTask(proposalId),
      runId,
      ...(options.maxIterations
        ? { maxIterations: options.maxIterations }
        : {}),
    });
    tracer.log({
      type: "run_end",
      runId,
      stopReason: result.stopReason,
      iterations: result.iterations,
      ms: Math.round(performance.now() - t0),
    });
    return { ...result, review: cfp.reviews.get(proposalId) };
  }

  async function reviewAll() {
    for (const p of proposals) await reviewOne(p.id);
    return [...cfp.reviews.values()];
  }

  return { cfp, tools, tracer, reviewOne, reviewAll };
}
