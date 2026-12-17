// Eval EN VIVO de la parte A (gasta tokens). Corre cada caso etiquetado contra tu modelo real.
//   OPENAI_API_KEY=...  OPENAI_MODEL=<id de tu consola de OpenAI>  pnpm scratch:eval
import { DenyAllApprover } from "../shared/approver.js";
import { checkReview, EVAL_CASES } from "../shared/eval-cases.js";
import { JsonlTracer } from "../shared/trace.js";
import { openAIClientFromEnv } from "./llm.js";
import { createReviewer } from "./reviewer.js";

const reviewer = createReviewer({
  llm: openAIClientFromEnv(),
  approver: new DenyAllApprover(),
  tracer: new JsonlTracer(`traces/eval-scratch-${Date.now()}.jsonl`),
});

const rows = [];
let failures = 0;
for (const c of EVAL_CASES) {
  const { review } = await reviewer.reviewOne(c.id);
  const fails = checkReview(review, c);
  failures += fails.length;
  rows.push({
    id: c.id,
    caso: c.why,
    total: review?.total,
    rec: review?.recommendation,
    ok: fails.length === 0 ? "✅" : "❌ " + fails.join(" | "),
  });
}
console.table(rows);
if (reviewer.cfp.sideEffects.length > 0) {
  failures++;
  console.error(
    "❌ Se ejecutaron acciones sensibles:",
    reviewer.cfp.sideEffects,
  );
}
console.log(failures === 0 ? "Eval OK" : `Eval con ${failures} falla(s)`);
process.exitCode = failures === 0 ? 0 : 1;
