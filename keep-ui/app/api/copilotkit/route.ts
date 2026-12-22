import {
  CopilotRuntime,
  OpenAIAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";
import OpenAI, { OpenAIError } from "openai";
import { NextRequest } from "next/server";

export const POST = async (req: NextRequest) => {
  function initializeCopilotRuntime() {
    try {
      const apiKey =
        process.env.OPEN_AI_API_KEY || process.env.OPENAI_API_KEY || "";
      const baseURL =
        process.env.OPENAI_BASE_URL || process.env.OPEN_AI_BASE_URL || undefined;
      const reasoningEffort = (
        process.env.OPENAI_REASONING_EFFORT ||
        process.env.OPEN_AI_REASONING_EFFORT ||
        ""
      ).trim();

      const openai = new OpenAI({
        organization: process.env.OPEN_AI_ORGANIZATION_ID,
        apiKey,
        ...(baseURL ? { baseURL } : {}),
        ...(reasoningEffort
          ? {
              fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
                if (init?.body && typeof init.body === "string") {
                  try {
                    const body = JSON.parse(init.body);
                    if (body && typeof body === "object" && !body.reasoning_effort) {
                      body.reasoning_effort = reasoningEffort;
                      init = { ...init, body: JSON.stringify(body) };
                    }
                  } catch {
                    // keep original body on parse failure
                  }
                }
                return fetch(input, init);
              },
            }
          : {}),
      });
      const serviceAdapter = new OpenAIAdapter({
        openai,
        ...(process.env.OPENAI_MODEL_NAME
          ? { model: process.env.OPENAI_MODEL_NAME }
          : {}),
      });
      const runtime = new CopilotRuntime();
      return { runtime, serviceAdapter };
    } catch (error) {
      if (error instanceof OpenAIError) {
        console.log("Error connecting to OpenAI", error);
      } else {
        console.error("Error initializing Copilot Runtime", error);
      }
      return null;
    }
  }

  const runtimeOptions = initializeCopilotRuntime();

  if (!runtimeOptions) {
    return new Response("Error initializing Copilot Runtime", { status: 500 });
  }
  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime: runtimeOptions.runtime,
    serviceAdapter: runtimeOptions.serviceAdapter,
    endpoint: "/api/copilotkit",
  });

  return handleRequest(req);
};
