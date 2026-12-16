import type { ChatMessage, ChatResponse, LlmClient, ToolSpec } from "./llm.js";

export type ScriptedTurn = {
  text?: string;
  toolCalls?: { name: string; args: unknown }[];
};

/** Modelo "de mentiras": devuelve los turnos del guion en orden. Sirve para probar el harness sin API key. */
export class ScriptedLlm implements LlmClient {
  private cursor = 0;
  readonly requests: { messages: ChatMessage[]; tools: ToolSpec[] }[] = [];
  constructor(private readonly script: ScriptedTurn[]) {}

  async chat(req: {
    messages: ChatMessage[];
    tools: ToolSpec[];
  }): Promise<ChatResponse> {
    this.requests.push(structuredClone(req));
    const turn = this.script[this.cursor++];
    if (!turn) throw new Error("ScriptedLlm: se acabó el guion");
    const toolCalls = (turn.toolCalls ?? []).map((c, i) => ({
      id: `call_${this.cursor}_${i}`,
      name: c.name,
      arguments: typeof c.args === "string" ? c.args : JSON.stringify(c.args),
    }));
    return {
      message: {
        role: "assistant",
        content: turn.text ?? null,
        ...(toolCalls.length ? { toolCalls } : {}),
      },
      usage: { inputTokens: 100, outputTokens: 20 },
    };
  }
}
