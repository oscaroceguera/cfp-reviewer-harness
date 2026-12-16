import type { Approver } from "../shared/approver.js";
import type { Tracer } from "../shared/trace.js";
import type { ChatMessage, LlmClient, ToolCall } from "./llm.js";
import { decide, type Policy } from "./policy.js";
import { toToolSpec, type Tool } from "./tools.js";

export type RunOptions = {
  llm: LlmClient;
  tools: Tool[];
  policy: Policy;
  approver: Approver;
  tracer: Tracer;
  system: string;
  task: string;
  runId: string;
  maxIterations?: number;
};

export type RunResult = {
  stopReason: "end_turn" | "max_iterations";
  text: string | null;
  iterations: number;
  messages: ChatMessage[];
};

/** EL LOOP: modelo -> tool calls -> resultados -> modelo ... hasta que ya no pida tools o se acabe el presupuesto. */
export async function runAgent(o: RunOptions): Promise<RunResult> {
  const maxIterations = o.maxIterations ?? 8;
  const specs = o.tools.map(toToolSpec);
  const messages: ChatMessage[] = [
    { role: "system", content: o.system },
    { role: "user", content: o.task },
  ];

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    const t0 = performance.now();
    const { message, usage } = await o.llm.chat({ messages, tools: specs });
    o.tracer.log({
      type: "model_call",
      runId: o.runId,
      iteration,
      ms: Math.round(performance.now() - t0),
      ...(usage ?? {}),
      toolCalls: message.toolCalls?.map((c) => c.name) ?? [],
    });
    messages.push(message);

    if (!message.toolCalls?.length) {
      return {
        stopReason: "end_turn",
        text: message.content,
        iterations: iteration,
        messages,
      };
    }
    for (const call of message.toolCalls) {
      const content = await executeToolCall(call, o);
      messages.push({ role: "tool", toolCallId: call.id, content });
    }
  }
  return {
    stopReason: "max_iterations",
    text: null,
    iterations: maxIterations,
    messages,
  };
}

/** Una tool call pasa por 4 puertas: ¿existe? ¿input válido? ¿permiso? -> ejecutar. Siempre deja traza. */
async function executeToolCall(call: ToolCall, o: RunOptions): Promise<string> {
  const t0 = performance.now();
  const trace = (
    decision: "allow" | "approved" | "denied" | "invalid" | "unknown",
    ok: boolean,
    extra: { args?: unknown; error?: string } = {},
  ) =>
    o.tracer.log({
      type: "tool_call",
      runId: o.runId,
      tool: call.name,
      decision,
      ok,
      ms: Math.round(performance.now() - t0),
      ...extra,
    });

  // 1) ¿Existe la tool?
  const tool = o.tools.find((t) => t.name === call.name);
  if (!tool) {
    trace("unknown", false, { error: "tool desconocida" });
    return JSON.stringify({ error: `La tool ${call.name} no existe` });
  }

  // 2) ¿El input es válido? Si no, el error regresa al modelo para que corrija y reintente.
  let raw: unknown;
  try {
    raw = JSON.parse(call.arguments || "{}");
  } catch {
    trace("invalid", false, { error: "JSON inválido" });
    return JSON.stringify({
      error: "Los argumentos no son JSON válido. Reintenta.",
    });
  }
  const parsed = tool.schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`,
    );
    trace("invalid", false, { args: raw, error: issues.join("; ") });
    return JSON.stringify({
      error: "Input inválido, corrige y reintenta",
      issues,
    });
  }

  // 3) ¿Tiene permiso?
  const decision = decide(o.policy, tool.name);
  if (decision === "deny") {
    trace("denied", false, { args: parsed.data });
    return JSON.stringify({
      error: `BLOQUEADO por política: ${tool.name} no está permitido para este agente. Solo recomienda.`,
    });
  }
  let finalDecision: "allow" | "approved" = "allow";
  if (decision === "ask") {
    const ok = await o.approver.approve({
      tool: tool.name,
      args: parsed.data,
      reason: "fuera de la allowlist",
    });
    if (!ok) {
      trace("denied", false, { args: parsed.data });
      return JSON.stringify({
        error: `Un humano NO aprobó ${tool.name}. No lo intentes de nuevo.`,
      });
    }
    finalDecision = "approved";
  }

  // 4) Ejecutar
  try {
    const result = await tool.run(parsed.data);
    trace(finalDecision, true, { args: parsed.data });
    return JSON.stringify(result);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    trace(finalDecision, false, { args: parsed.data, error });
    return JSON.stringify({ error });
  }
}
