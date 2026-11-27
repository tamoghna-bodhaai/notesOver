import { hasKey, MODELS } from "@/lib/server/openrouter";

export function GET() {
  return Response.json({ openrouter: hasKey(), models: MODELS });
}
