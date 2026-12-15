import { type HealthResponse, healthResponseSchema } from "../../shared/api.ts";

export async function fetchHealth(signal: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/v1/health", { signal });
  if (!response.ok) throw new Error(`Health check failed with status ${response.status}`);
  return healthResponseSchema.parse(await response.json());
}
