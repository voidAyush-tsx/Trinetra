import "server-only";
import { z } from "zod";
import type OpenAI from "openai";
import { registry, type Role } from "./registry";

type Request = { role: Role; input: object; schema: z.ZodType; simulation: unknown; usage?:(input:number,output:number)=>void };
export interface ModelPort {
  mode: "simulation" | "openai";
  disabled?:boolean;
  respond(request: Request): Promise<unknown>;
}
export const simulation: ModelPort = {
  mode: "simulation",
  async respond({ simulation }) { return simulation; },
};

export function responses(client: OpenAI, model: string): ModelPort {
  return {
    mode: "openai",
    async respond({ role, input, schema, usage }) {
      const { zodTextFormat } = await import("openai/helpers/zod");
      const result = await client.responses.parse({
        model, instructions: registry[role].instructions, input: JSON.stringify(input),
        text: { format: zodTextFormat(schema, role) }, store: false, max_output_tokens: 1000,
      }, { timeout: 20_000, maxRetries: 0 });
      if(result.usage) usage?.(result.usage.input_tokens,result.usage.output_tokens);
      if (result.status !== "completed" || result.output_parsed == null) throw Error("No structured output");
      return result.output_parsed;
    },
  };
}

export async function openAI(key: string, model: string) {
  const { default: OpenAI } = await import("openai");
  return responses(new OpenAI({ apiKey: key, baseURL:"https://api.openai.com/v1",
    fetchOptions:{redirect:"error"},logLevel:"off",timeout: 20_000, maxRetries: 0 }), model);
}

type Audit = {
  prompt: string; phase: "INTAKE" | "PLAN" | "ASSESS"; durationMs: number;
  mode: "simulation" | "openai" | "fallback_simulation"; attempts: number;
  inputTokens?:number; outputTokens?:number;
  issue?: "OUTSIDE_PILOT" | "UNAUTHORIZED" | "RATE_LIMIT" | "BUDGET" | "UNAVAILABLE" | "INVALID_SCHEMA" | "MISMATCH";
};

// Only validated, corroborated answers leave this boundary. Rejected model
// text and SDK diagnostics are never copied into the event stream.
export class AgentRun {
  readonly audit: Audit[] = [];
  get review() { return this.audit.some(a => a.issue !== undefined); }

  constructor(private port: ModelPort, private reserve: () => Promise<boolean> = async () => false) {}

  async ask<T>(role: Role, phase: Audit["phase"], input: object, schema: z.ZodType<T>,
    expected: T, supports: (answer: T) => boolean): Promise<T> {
    const start = performance.now();
    const record: Audit = { prompt: registry[role].version, phase, durationMs: 0, mode: this.port.mode, attempts: 0 };
    const request:Request = { role, schema, input, simulation: schema.parse(expected),
      usage:(input,output)=>{
        if(Number.isSafeInteger(input) && input>=0 && Number.isSafeInteger(output) && output>=0) {
          record.inputTokens=(record.inputTokens??0)+input;
          record.outputTokens=(record.outputTokens??0)+output;
        }
      } };
    try {
      // Stop spending the case budget after the first degradation in a run.
      if (this.review) {
        record.mode = "fallback_simulation";
        return schema.parse(await simulation.respond(request));
      }
      for (let i = 0; i < 2; i++) {
        if (this.port.mode === "openai" && !await this.reserve()) {
          record.issue = this.port.disabled ? "OUTSIDE_PILOT" : "BUDGET";
          break;
        }
        record.attempts++;
        try {
          const raw = await this.port.respond(request);
          const answer = schema.parse(typeof raw === "string" ? JSON.parse(raw) : raw);
          if (supports(answer)) return answer;
          record.issue = "MISMATCH";
          break;
        } catch (error) {
          if (error instanceof SyntaxError || error instanceof z.ZodError) {
            if (i === 0) continue;
            record.issue = "INVALID_SCHEMA";
          } else {
            const status=error instanceof Error && "status" in error?error.status:null;
            record.issue=status===429?"RATE_LIMIT":status===401?"UNAUTHORIZED":"UNAVAILABLE";
          }
          break;
        }
      }
      record.mode = "fallback_simulation";
      return schema.parse(await simulation.respond(request));
    } finally {
      record.durationMs = Math.round(performance.now() - start);
      this.audit.push(record);
    }
  }
}
