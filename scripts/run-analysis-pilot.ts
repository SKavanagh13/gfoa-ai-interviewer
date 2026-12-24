import { mkdtemp, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { AnalysisRepository } from "@/lib/analysis/repository";
import { requestEligibilityClassification, requestPostInterviewAnalysis } from "@/lib/openai/analysis";
import { createServiceRoleSupabaseRuntimeClient } from "@/lib/supabase/service-role";
import { compareInterview } from "./analysis-pilot";

async function run() {
  const ids = process.argv.slice(2);
  if (ids.length !== 4 || new Set(ids.map(id => id.toLowerCase())).size !== 4 ||
      ids.some(id => !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))) {
    throw new Error("Provide four distinct pilot interview UUIDs.");
  }
  const reader = new AnalysisRepository(createServiceRoleSupabaseRuntimeClient());
  const folder = await mkdtemp(join(homedir(), "listening-post-pilot-"));
  console.log("Private review folder", folder);
  for (const [index, id] of ids.entries()) {
    // Only this standalone process changes its own environment. Requests run serially.
    const comparison = await compareInterview(id, reader, model => {
      process.env.OPENAI_ANALYSIS_MODEL = model;
      return { requestEligibilityClassification, requestPostInterviewAnalysis };
    });
    await writeFile(join(folder, `case-${index + 1}.json`), JSON.stringify(comparison, null, 2),
      { flag: "wx", mode: 0o600 });
    console.log("Case", index + 1, comparison.runs.map(run => [run.model, run.status]));
  }
}

run().catch(() => {
  console.error("Pilot stopped. Check the four IDs, worker environment, transcript status and connectivity.");
  process.exitCode = 1;
});
