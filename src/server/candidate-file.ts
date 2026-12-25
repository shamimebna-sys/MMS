import type { AccessUser } from "@/lib/auth/permissions";
import { journeyCompletionFromSource, type JourneyCompletion } from "@/lib/candidate-journey-status";
import { pool } from "@/lib/db";
import type { FormField } from "@/server/bread-form";
import { getResource, visibilitySql } from "@/server/resources";

export type CandidateChip = {
  label: string;
  mark: string;
  href?: string;
};

export type CandidateFile = {
  id: number;
  code: string;
  name: string;
  agency: string;
  photo: string;
  chips: CandidateChip[];
  journey: JourneyCompletion;
};

const STAMP_FIELDS = [
  "code",
  "name",
  "country_id",
  "passport_no",
  "passport_issue_date",
  "passport_expire_date",
  "passport_file_path",
  "stamp_file_path",
  "remarks",
];

const BASIC_FIELDS = [
  "code",
  "name",
  "father_name",
  "mother_name",
  "gender",
  "dob",
  "bid",
  "nid",
  "country_id",
  "passport_no",
  "passport_issue_date",
  "passport_expire_date",
  "cv_file_path",
  "nid_file_path",
  "passport_file_path",
  "present_address_house",
  "permanent_address_house",
  "full_photo_file_path",
  "half_photo_file_path",
  "basic_info_career",
  "basic_info_special",
  "other_skills",
  "local_ex",
  "abroad_ex",
  "height",
  "weight",
  "remarks",
  "status",
  "email",
  "secondary_email",
  "mobile",
  "secondary_mobile",
  "emergency_mobile",
  "agent_id",
  "sub_agent_id",
  "class_group_id",
  "agencier_id",
  "companier_id",
  "position_id",
  "company_status",
  "replaced_by_candidate_id",
  "applied_position_id",
  "applied_position_source",
  "stamp_file_path",
  "password",
  "password_confirmation",
];

export const CANDIDATE_STEPS = [
  { step: 1, label: "Basic Info", href: (id: number) => `/records/candidates/${id}`, completionKey: "basicInfo" as const },
  { step: 2, label: "Passport With Stamp", href: (id: number) => `/records/candidates/${id}?stamp=Y`, completionKey: "passportStamp" as const },
  { step: 3, label: "Police Clearance", href: (id: number) => `/records/police-clearances?candidate=${id}`, completionKey: "police" as const },
  { step: 4, label: "Medical & Ministry", href: (id: number) => `/records/medicals?candidate=${id}`, completionKey: "medical" as const },
  { step: 5, label: "Immigration Recipe", href: (id: number) => `/records/immigration-recipes?candidate=${id}`, completionKey: "immigrationRecipe" as const },
  { step: 6, label: "Visa Immigration", href: (id: number) => `/records/visa-immigrations?candidate=${id}`, completionKey: "visa" as const },
  { step: 7, label: "Manpower", href: (id: number) => `/records/manpower-trainings?candidate=${id}`, completionKey: "manpower" as const },
  { step: 8, label: "Flight Schedule", href: (id: number) => `/records/flight-schedules?candidate=${id}`, completionKey: "flight" as const },
  { step: 9, label: "ARC", href: (id: number) => `/records/arcs?candidate=${id}`, completionKey: "arc" as const },
  { step: 10, label: "Labour Contract", href: (id: number) => `/records/labour-contracts?candidate=${id}`, completionKey: "labour" as const },
  { step: 11, label: "Document", href: (id: number) => `/records/candidate-documents?candidate=${id}&create=1`, completionKey: "document" as const },
  { step: 12, label: "Payment", href: (id: number) => `/records/payment-requests?candidate=${id}&create=1`, completionKey: "payment" as const },
] as const;

export const CANDIDATE_STEP_BY_SLUG: Record<string, number> = {
  "police-clearances": 3,
  medicals: 4,
  "immigration-recipes": 5,
  immigration_recipes: 5,
  "visa-immigrations": 6,
  "manpower-trainings": 7,
  "flight-schedules": 8,
  arcs: 9,
  "labour-contracts": 10,
  "candidate-documents": 11,
  "payment-requests": 12,
  payment_requests: 12,
};

function groupMark(name: string): string {
  const text = name.trim();
  if (!text) return "✕";
  return text.length > 9 ? `${text.slice(0, 7)}..` : text;
}

const CANDIDATE_BASIC_REQUIRED = new Set(["name", "passport_no", "email", "mobile", "agent_id", "class_group_id"]);
const CANDIDATE_STAMP_REQUIRED = new Set(["name", "passport_no"]);

export function presentCandidateFields(fields: FormField[], stamp: boolean): FormField[] {
  const byName = new Map<string, FormField>();
  for (const field of fields) {
    const existing = byName.get(field.name);
    if (!existing || (existing.input !== "select" && field.input === "select")) byName.set(field.name, field);
  }
  const visibleNames = stamp ? STAMP_FIELDS : BASIC_FIELDS.filter((name) => name !== "stamp_file_path");
  const visible = visibleNames.flatMap((name) => {
    if (!stamp && (name === "password" || name === "password_confirmation")) {
      const existing = byName.get(name);
      if (existing) return [{ ...existing, required: false, value: "" }];
      return [
        {
          name,
          label: name === "password" ? "Password" : "Re-Password",
          input: "password" as const,
          required: false,
          multiple: false,
          options: [],
          value: "",
        },
      ];
    }
    const field = byName.get(name);
    if (!field) return [];
    const requiredSet = stamp ? CANDIDATE_STAMP_REQUIRED : CANDIDATE_BASIC_REQUIRED;
    if (requiredSet.has(name)) {
      return [{ ...field, required: true }];
    }
    return [field];
  });
  const shown = new Set(visible.map((field) => field.name));
  const preserved = fields
    .filter((field) => !shown.has(field.name) && field.input !== "password")
    .map((field) => ({ ...field, input: "hidden" as const }));
  return [...visible, ...preserved];
}

export async function loadCandidateFile(user: AccessUser, id: number): Promise<CandidateFile | null> {
  const resource = getResource("candidates");
  if (!resource) return null;
  const params: unknown[] = [id];
  const visibility = visibilitySql(resource, user, params);
  const result = await pool.query(
    `SELECT c.id,
            COALESCE(c.code, '') AS code,
            COALESCE(c.name, '') AS name,
            COALESCE(ag.name, '') AS agency,
            COALESCE(NULLIF(btrim(c.half_photo_file_path), ''), NULLIF(btrim(c.full_photo_file_path), ''), '') AS photo,
            COALESCE(g.name, '') AS group_name,
            (c.cv_file_path IS NOT NULL AND btrim(c.cv_file_path) <> '') AS cv,
            (c.stamp_file_path IS NOT NULL AND btrim(c.stamp_file_path) <> '') AS stamp,
            EXISTS (SELECT 1 FROM labour_contracts x WHERE x.candidate_id = c.id) AS labour,
            EXISTS (SELECT 1 FROM police_clearances x WHERE x.candidate_id = c.id) AS police,
            EXISTS (SELECT 1 FROM medicals x WHERE x.candidate_id = c.id) AS medical,
            EXISTS (
              SELECT 1
              FROM candidate_documents x
              JOIN document_types dt ON dt.id = x.document_type_id
              WHERE x.candidate_id = c.id
                AND LOWER(btrim(COALESCE(dt.name, ''))) IN ('immigration receipt', 'immigration recipe')
            ) AS immigration_recipe,
            EXISTS (SELECT 1 FROM visa_immigrations x WHERE x.candidate_id = c.id) AS visa,
            EXISTS (SELECT 1 FROM manpower_trainings x WHERE x.candidate_id = c.id) AS bmet,
            EXISTS (SELECT 1 FROM arcs x WHERE x.candidate_id = c.id) AS arc,
            EXISTS (SELECT 1 FROM candidate_documents x WHERE x.candidate_id = c.id) AS document,
            EXISTS (SELECT 1 FROM payment_requests x WHERE x.candidate_id = c.id) AS payment_request,
            EXISTS (
              SELECT 1 FROM payments p
              WHERE p.candidate_id = c.id AND btrim(COALESCE(p.status, '')) = 'A' AND p.title ILIKE 'Manpower%'
            ) AS manpower,
            EXISTS (SELECT 1 FROM flight_schedules x WHERE x.candidate_id = c.id) AS flight
     FROM candidates c
     LEFT JOIN agenciers ag ON ag.id = c.agencier_id
     LEFT JOIN class_groups g ON g.id = c.class_group_id
     WHERE c.id = $1 AND c.id IN (SELECT id FROM candidates WHERE ${visibility})`,
    params,
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const yes = (value: unknown) => (value === true ? "✓" : "✕");
  const q = (slug: string) => `/records/${slug}?candidate=${id}`;
  return {
    id,
    code: String(row.code ?? ""),
    name: String(row.name ?? ""),
    agency: String(row.agency ?? ""),
    photo: String(row.photo ?? ""),
    chips: [
      { label: "REGISTRATION", mark: "✓", href: `/records/candidates/${id}` },
      { label: "CLASS GROUP", mark: groupMark(String(row.group_name ?? "")), href: `/records/candidates/${id}` },
      { label: "CV UPLOAD", mark: yes(row.cv), href: `/records/candidate-documents?candidate=${id}&create=1` },
      { label: "LABOUR", mark: yes(row.labour), href: q("labour-contracts") },
      { label: "POLICE CLEAR. & MEDICAL", mark: yes(row.police === true || row.medical === true), href: q("police-clearances") },
      { label: "IMMIGRATION RECIPE", mark: yes(row.immigration_recipe), href: q("immigration-recipes") },
      { label: "VISA", mark: yes(row.visa), href: q("visa-immigrations") },
      { label: "BMET TRAIN.", mark: yes(row.bmet), href: q("manpower-trainings") },
      { label: "MANPOWER", mark: yes(row.manpower), href: `/records/payment-requests?candidate=${id}&create=1&bill_type=manpower` },
      { label: "FLIGHT", mark: yes(row.flight), href: q("flight-schedules") },
      { label: "ARC", mark: yes(row.arc), href: q("arcs") },
    ],
    journey: journeyCompletionFromSource({
      stamp: row.stamp,
      police: row.police,
      medical: row.medical,
      immigrationRecipe: row.immigration_recipe,
      visa: row.visa,
      manpowerTraining: row.bmet,
      flight: row.flight,
      arc: row.arc,
      labour: row.labour,
      document: row.document,
      paymentRequest: row.payment_request,
    }),
  };
}
