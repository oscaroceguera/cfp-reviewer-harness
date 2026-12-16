import OpenAI from "openai";

/** Nuestros propios tipos de mensaje: el loop no depende del SDK de ningún proveedor. */
export type ToolCall = { id: string; name: string; arguments: string };
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export type ToolSpec = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type ChatResponse = {
  message: Extract<ChatMessage, { role: "assistant" }>;
  usage?: { inputTokens: number; outputTokens: number };
};

/** La "costura" que hace testeable al harness: en tests usamos un cliente falso. */
export interface LlmClient {
  chat(req: {
    messages: ChatMessage[];
    tools: ToolSpec[];
  }): Promise<ChatResponse>;
}

/** Cliente real con el SDK oficial de OpenAI (Chat Completions + tool calling). */
export class OpenAIChatClient implements LlmClient {
  private readonly client: OpenAI;
  constructor(
    private readonly model: string,
    client?: OpenAI,
  ) {
    this.client = client ?? new OpenAI(); // lee OPENAI_API_KEY del entorno
  }

  async chat({
    messages,
    tools,
  }: {
    messages: ChatMessage[];
    tools: ToolSpec[];
  }): Promise<ChatResponse> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      messages: messages.map(toOpenAI),
      tools: tools.map((t) => ({ type: "function" as const, function: t })),
    });
    const msg = res.choices[0]?.message;
    if (!msg) throw new Error("OpenAI no devolvió ningún mensaje");
    const toolCalls = (msg.tool_calls ?? []).flatMap((c) =>
      c.type === "function"
        ? [{ id: c.id, name: c.function.name, arguments: c.function.arguments }]
        : [],
    );
    return {
      message: {
        role: "assistant",
        content: msg.content,
        ...(toolCalls.length ? { toolCalls } : {}),
      },
      ...(res.usage
        ? {
            usage: {
              inputTokens: res.usage.prompt_tokens,
              outputTokens: res.usage.completion_tokens,
            },
          }
        : {}),
    };
  }
}

function toOpenAI(
  m: ChatMessage,
): OpenAI.Chat.Completions.ChatCompletionMessageParam {
  switch (m.role) {
    case "system":
    case "user":
      return { role: m.role, content: m.content };
    case "tool":
      return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
    case "assistant":
      return {
        role: "assistant",
        content: m.content,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: "function" as const,
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : {}),
      };
  }
}

/** Nunca escribas el id del modelo en el código: viene de OPENAI_MODEL. */
export function openAIClientFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): OpenAIChatClient {
  if (!env.OPENAI_API_KEY)
    throw new Error(
      "Falta OPENAI_API_KEY (expórtala en tu terminal, no la escribas en el código)",
    );
  if (!env.OPENAI_MODEL)
    throw new Error(
      "Falta OPENAI_MODEL: usa el id de modelo que ves en tu consola de OpenAI",
    );
  return new OpenAIChatClient(env.OPENAI_MODEL);
}
