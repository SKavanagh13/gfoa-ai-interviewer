import basePostInterviewOutputSchema from "@/schemas/post-interview-output.schema.json";
import { CODED_FIELD_VALUE_OPTIONS, OBJECTIVE_FIELD_NAMES, MAX_TOPIC_TAGS, MAX_QUOTES, OBJECTIVES } from "@/lib/analysis/constants";

const objectiveSchema = basePostInterviewOutputSchema.properties.objective_results.items;

// Keep the v3 source schema intact; constrain generation from the same coding rules as validation.
export const postInterviewOutputSchema = {
  ...basePostInterviewOutputSchema,
  properties: {
    ...basePostInterviewOutputSchema.properties,
    objective_results: {
      ...basePostInterviewOutputSchema.properties.objective_results,
      items: {
        ...objectiveSchema,
        properties: {
          ...objectiveSchema.properties,
          structured_fields: {
            type: "array",
            items: {
              anyOf: Object.values(OBJECTIVE_FIELD_NAMES).flat().flatMap((fieldName) => {
                const allowedValues = CODED_FIELD_VALUE_OPTIONS[fieldName];
                const properties = {
                  field_name: { type: "string", enum: [fieldName] },
                };
                return [
                  {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      ...properties,
                      value: allowedValues
                        ? { type: "string", enum: allowedValues }
                        : { type: "string" },
                      value_status: { type: "string", enum: ["supported"] },
                    },
                    required: ["field_name", "value", "value_status"],
                  },
                  {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      ...properties,
                      value: { type: "null" },
                      value_status: { type: "string", enum: ["not_discussed", "unclear"] },
                    },
                    required: ["field_name", "value", "value_status"],
                  },
                ];
              }),
            },
          },
        },
      },
    },
  },
};

export function analysisSchemaForEvidence(evidenceIds: string[], turns?: { participant: number[]; interviewer: number[] }) {
  // Each request owns its schema so concurrent interviews never share citation IDs.
  const schema = structuredClone(postInterviewOutputSchema);
  const { objective_results, topic_tags, representative_quotes } = schema.properties;
  const items = { $ref: "#/$defs/participantSegment" };
  Object.assign(objective_results, { minItems: OBJECTIVES.length, maxItems: OBJECTIVES.length });
  Object.assign(topic_tags, { maxItems: MAX_TOPIC_TAGS });
  Object.assign(representative_quotes, { maxItems: MAX_QUOTES });
  Object.assign(objective_results.items.properties.supporting_segment_ids, { items });
  Object.assign(topic_tags.items.properties.supporting_segment_ids, { items, minItems: 1 });
  Object.assign(representative_quotes.items.properties.proposed_segment_ids, { items, minItems: 1 });
  return {
    ...schema,
    required: ["recap_findings", ...schema.required],
    properties: {
      recap_findings: {
        type: "array",
        maxItems: turns?.interviewer.length ? turns.participant.length : 0,
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            objective: { type: "string", enum: [...OBJECTIVES] },
            participant_turn: { type: "integer", enum: turns?.participant.length ? turns.participant : [0] },
            interviewer_turn: { type: "integer", enum: turns?.interviewer.length ? turns.interviewer : [0] },
            source: { type: "string", enum: ["partial_with_recap", "recap_only"] },
            statement: { type: "string" },
          },
          required: ["objective", "participant_turn", "interviewer_turn", "source", "statement"],
        },
      },
      ...schema.properties,
    },
    $defs: { participantSegment: { type: "string", enum: evidenceIds } },
  };
}

export const eligibilityOutputSchema = (evidenceIds: string[]) => ({
  type: "object",
  $defs: { participantSegment: { type: "string", enum: evidenceIds } },
  additionalProperties: false,
  properties: {
    eligible: { type: "boolean" },
    supporting_objective: {
      type: ["string", "null"],
      enum: [
        "current_issue",
        "enduring_concern",
        "theory_vs_practice",
        "recent_change",
        "unmet_need",
        "innovation_orientation",
        null,
      ],
    },
    damaged_segment_ids: {
      type: "array",
      items: { $ref: "#/$defs/participantSegment" },
      maxItems: evidenceIds.length,
    },
    participant_claims: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          segment_id: { $ref: "#/$defs/participantSegment" },
          statement: { type: "string" },
        },
        required: ["segment_id", "statement"],
      },
    },
    supporting_segment_ids: {
      type: "array",
      items: { $ref: "#/$defs/participantSegment" },
      maxItems: evidenceIds.length,
    },
    rationale: { type: "string" },
  },
  required: [
    "eligible",
    "supporting_objective",
    "damaged_segment_ids",
    "participant_claims",
    "supporting_segment_ids",
    "rationale",
  ],
} as const);

export function collectObjectSchemaIssues(
  schema: unknown,
  path = "$",
): string[] {
  if (!schema || typeof schema !== "object") {
    return [];
  }

  const value = schema as {
    type?: unknown;
    properties?: Record<string, unknown>;
    items?: unknown;
    additionalProperties?: unknown;
    required?: unknown;
    anyOf?: unknown[];
    oneOf?: unknown[];
  };

  const issues: string[] = [];
  const types = Array.isArray(value.type) ? value.type : [value.type];

  if (types.includes("object")) {
    if (value.additionalProperties !== false) {
      issues.push(`${path} must set additionalProperties: false`);
    }

    const propertyNames = Object.keys(value.properties ?? {});
    const requiredNames = Array.isArray(value.required)
      ? value.required
      : [];

    for (const propertyName of propertyNames) {
      if (!requiredNames.includes(propertyName)) {
        issues.push(`${path}.${propertyName} must be required`);
      }
    }
  }

  for (const [propertyName, child] of Object.entries(value.properties ?? {})) {
    issues.push(...collectObjectSchemaIssues(child, `${path}.${propertyName}`));
  }

  if (value.items) {
    issues.push(...collectObjectSchemaIssues(value.items, `${path}[]`));
  }

  for (const option of [...(value.anyOf ?? []), ...(value.oneOf ?? [])]) {
    issues.push(...collectObjectSchemaIssues(option, path));
  }

  return issues;
}
