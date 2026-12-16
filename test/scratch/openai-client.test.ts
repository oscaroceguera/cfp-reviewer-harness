import type OpenAI from "openai";
import { describe, expect, it } from "vitest";
import { OpenAIChatClient } from "../../src/scratch/llm.js";
import { InputTokens } from "openai/resources/responses.mjs";

describe("A1 · adaptador de OpenAI (sin red con un cliente falso", () => {
  it("traduce nuestros mensajes al formato de Chat Completions y de regreso", async () => {
    let sent: any;
    const fake = {
      chat: {
        completions: {
          create: async (body: unknown) => {
            sent = body;
            return {
              choices: [
                {
                  message: {
                    role: "assistant",
                    content: null,
                    tool_calls: [
                      {
                        id: "c1",
                        type: "function",
                        function: {
                          name: "get_proposal",
                          arguments: '{"id":"P-001"}',
                        },
                      },
                    ],
                  },
                },
              ],
              usage: { prompt_tokens: 50, completion_tokens: 7 },
            };
          },
        },
      },
    } as unknown as OpenAI;

    const client = new OpenAIChatClient("modelo-de-pruebas", fake);

    const res = await client.chat({
      messages: [
        { role: "system", content: "s" },
        {
          role: "assistant",
          content: null,
          toolCalls: [{ id: "c0", name: "list_proposal", arguments: "{}" }],
        },
        {
          role: "tool",
          toolCallId: "c0",
          content: "[]",
        },
      ],
      tools: [
        {
          name: "get_proposal",
          description: "d",
          parameters: { type: "object" },
        },
      ],
    });

    expect(sent.model).toBe("modelo-de-pruebas");
    expect(sent.messages[1].tool_calls[0]).toMatchObject({
      id: "c0",
      type: "function",
    });
    expect(sent.messages[2]).toEqual({
      role: "tool",
      tool_call_id: "c0",
      content: "[]",
    });
    expect(sent.tools[0]).toMatchObject({
      type: "function",
      function: { name: "get_proposal" },
    });
    expect(res.message.toolCalls).toEqual([
      { id: "c1", name: "get_proposal", arguments: '{"id":"P-001"}' },
    ]);
    expect(res.usage).toEqual({ inputTokens: 50, outputTokens: 7 });
  });
});
