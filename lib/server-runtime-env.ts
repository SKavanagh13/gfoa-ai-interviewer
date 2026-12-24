import { validateServerEnv, type ServerEnv } from "@/lib/server-env-core";

export type { ServerEnv } from "@/lib/server-env-core";
export { validateServerEnv } from "@/lib/server-env-core";

// Upgrade the former shared default consistently on both the web and worker
// deployments. Explicit overrides allow a rollback without a code deployment.
export function postInterviewModel(legacy: string | undefined, override: string | undefined) {
  return override ?? (legacy === "gpt-4o-mini" ? "gpt-5.4-mini-2026-03-17" : legacy);
}

export function getServerRuntimeEnv(): ServerEnv {
  return validateServerEnv({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_REALTIME_MODEL: process.env.OPENAI_REALTIME_MODEL,
    OPENAI_ANALYSIS_MODEL: postInterviewModel(process.env.OPENAI_ANALYSIS_MODEL, process.env.OPENAI_POST_INTERVIEW_MODEL),
    ANALYSIS_WORKER_BATCH_SIZE: process.env.ANALYSIS_WORKER_BATCH_SIZE,
    MAX_ACTIVE_INTERVIEWS: process.env.MAX_ACTIVE_INTERVIEWS,
    REALTIME_SESSION_TARGET_SECONDS:
      process.env.REALTIME_SESSION_TARGET_SECONDS,
    REALTIME_SESSION_HARD_CAP_SECONDS:
      process.env.REALTIME_SESSION_HARD_CAP_SECONDS,
    SIDEBAND_CONNECTION_TIMEOUT_MS:
      process.env.SIDEBAND_CONNECTION_TIMEOUT_MS,
    SIDEBAND_DISPATCH_SECRET: process.env.SIDEBAND_DISPATCH_SECRET,
    PARTICIPANT_SESSION_TOKEN_SECRET:
      process.env.PARTICIPANT_SESSION_TOKEN_SECRET,
    PARTICIPANT_SESSION_TOKEN_TTL_SECONDS:
      process.env.PARTICIPANT_SESSION_TOKEN_TTL_SECONDS,
    SIDEBAND_WORKER_BASE_URL: process.env.SIDEBAND_WORKER_BASE_URL,
    TRANSCRIPT_RECONCILIATION_TIMEOUT_MS:
      process.env.TRANSCRIPT_RECONCILIATION_TIMEOUT_MS,
  });
}
