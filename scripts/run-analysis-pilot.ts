import { mkdtemp, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { AnalysisRepository } from "@/lib/analysis/repository";
import { requestDirect, requestRecovery } from "./split-analysis";
import { requestEligibilityClassification } from "@/lib/openai/analysis";
import { createServiceRoleSupabaseRuntimeClient } from "@/lib/supabase/service-role";
import { compareInterview, validPilotIds } from "./analysis-pilot";

let stage = "checking pilot inputs";

async function run() {
  const ids = process.argv.slice(2);
  if (!validPilotIds(ids)) throw new Error("Provide one or four distinct pilot interview UUIDs.");
  const reader = new AnalysisRepository(createServiceRoleSupabaseRuntimeClient());
  const folder = await mkdtemp(join(homedir(), "listening-post-pilot-"));
  console.log("Private review folder", folder);
  for (const [index, id] of ids.entries()) {
    // Only this standalone process changes its own environment. Requests run serially.
    stage = "reading case " + (index + 1);
    const comparison = await compareInterview(id, reader, model => {
      process.env.OPENAI_ANALYSIS_MODEL = model;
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
    });
    stage = "saving case " + (index + 1);
    await writeFile(join(folder, `case-${index + 1}.json`), JSON.stringify(comparison, null, 2),
      { flag: "wx", mode: 0o600 });
    console.log("Case", index + 1, comparison.runs.map(run => [run.model, run.status]));
  }
}

run().catch(() => {
  console.error("Pilot stopped while " + stage + ".");
  process.exitCode = 1;
});
