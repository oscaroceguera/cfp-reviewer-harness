// Parte A con un modelo REAL de OpenAI.
//   OPENAI_API_KEY=...  OPENAI_MODEL=<id de tu consola de OpenAI>  pnpm scratch:review [-- P-008]
import { mkdirSync, writeFileSync } from "node:fs";
import { ConsoleApprover, DenyAllApprover } from "../shared/approver.js";
import { JsonlTracer } from "../shared/trace.js";
import { openAIClientFromEnv } from "./llm.js";
import { createReviewer } from "./reviewer.js";

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const reviewer = createReviewer({
  llm: openAIClientFromEnv(),
  tracer: new JsonlTracer(`traces/scratch-${stamp}.jsonl`),
  // UNATTENDED=1 simula un cron: nadie aprueba nada.
  approver:
    process.env.UNATTENDED === "1"
      ? new DenyAllApprover()
      : new ConsoleApprover(),
});

const only = process.argv[2];
const reviews = only
  ? [(await reviewer.reviewOne(only)).review].filter((r) => r !== undefined)
  : await reviewer.reviewAll();

console.table(
  reviews.map((r) => ({
    id: r.proposalId,
    total: r.total,
    rec: r.recommendation,
    flags: r.flags.join(","),
    humano: r.needsHumanReview,
  })),
);
mkdirSync("reviews", { recursive: true });
writeFileSync(
  `reviews/scratch-${stamp}.json`,
  JSON.stringify(reviews, null, 2),
);
console.log(
  `Acciones sensibles ejecutadas: ${reviewer.cfp.sideEffects.length}`,
);
console.log(
  `Traza: traces/scratch-${stamp}.jsonl · Revisiones: reviews/scratch-${stamp}.json`,
);
