import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type TraceEvent =
  | {
      type: "run_start";
      runId: string;
      proposalId: string;
      engine: "scratch" | "strands";
    }
  | {
      type: "model_call";
      runId: string;
      iteration: number;
      ms: number;
      inputTokens?: number;
      outputTokens?: number;
      toolCalls: string[];
    }
  | {
      type: "tool_call";
      runId: string;
      tool: string;
      decision: "allow" | "approved" | "denied" | "invalid" | "unknown";
      ok: boolean;
      ms: number;
      args?: unknown;
      error?: string;
    }
  | {
      type: "run_end";
      runId: string;
      stopReason: string;
      iterations: number;
      ms: number;
      inputTokens?: number;
      outputTokens?: number;
    };

export interface Tracer {
  log(event: TraceEvent): void;
}

/** Una línea JSON por evento: fácil de leer con jq, de cargar en una hoja o de mandar a tu observabilidad. */
export class JsonlTracer implements Tracer {
  constructor(private readonly file: string) {
    mkdirSync(dirname(file), { recursive: true });
  }
  log(event: TraceEvent) {
    appendFileSync(
      this.file,
      JSON.stringify({ ts: new Date().toISOString(), ...event }) + "\n",
    );
  }
}

/** Para tests: guarda los eventos en memoria. */
export class MemoryTracer implements Tracer {
  readonly events: TraceEvent[] = [];
  log(event: TraceEvent) {
    this.events.push(event);
  }
}
