import { mkdtemp, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { AnalysisRepository } from "@/lib/analysis/repository";
import { requestRecovery } from "@/lib/analysis/split-analysis";
import { requestEligibilityClassification, requestPostInterviewAnalysis as requestDirect } from "@/lib/openai/analysis";
import { createServiceRoleSupabaseRuntimeClient } from "@/lib/supabase/service-role";
import { compareInterview, models, validPilotIds } from "./analysis-pilot";

async function run() {
  const ids = process.argv.slice(2);
  if (!validPilotIds(ids)) throw new Error("Provide one, four or thirteen distinct pilot interview UUIDs.");
  const reader = new AnalysisRepository(createServiceRoleSupabaseRuntimeClient());
  const folder = await mkdtemp(join(homedir(), "listening-post-pilot-"));
  console.log("Private review folder", folder);
  const expanded = ids.length === 13;
  const runCase = async (id: string, index: number) => {
    let stage = "reading case " + (index + 1);
    const comparison = await compareInterview(id, reader, model => {
      process.env.OPENAI_POST_INTERVIEW_MODEL = model;
      return {
        requestEligibilityClassification(input) {
          stage = "eligibility for case " + (index + 1) + " with " + model;
          return requestEligibilityClassification(input);
        },
        requestPostInterviewAnalysis(input) {
          stage = "analysis for case " + (index + 1) + " with " + model;
          return requestDirect(input);
        },
        requestRecovery(input) {
          stage = "recap recovery for case " + (index + 1) + " with " + model;
          return requestRecovery(input);
        },
      };
    }, expanded ? [models[1]] : models).catch(() => {
      console.error("Case", index + 1, "failed while", stage);
      process.exitCode = 1;
      return null;
    });
    if (!comparison) return;
    await writeFile(join(folder, `case-${index + 1}.json`), JSON.stringify(comparison, null, 2),
      { flag: "wx", mode: 0o600 });
    console.log("Case", index + 1, comparison.runs.map(run => [run.model, run.status]));
  };
  // Concurrent workers only ever use the same pinned model.
  const width = expanded ? 3 : 1;
  for (let i = 0; i < ids.length; i += width) {
    await Promise.all(ids.slice(i, i + width).map((id, n) => runCase(id, i + n)));
  }
}

run().catch(() => {
  console.error("Pilot input or file operation failed.");
  process.exitCode = 1;
});
