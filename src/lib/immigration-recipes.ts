export type ImmigrationRecipeFieldFlag = "browse" | "read" | "edit" | "add" | "delete";

export type ImmigrationRecipeField = {
  field: string;
  type: string;
  displayName: string;
  required: boolean;
  browse: boolean;
  read: boolean;
  edit: boolean;
  add: boolean;
  delete: boolean;
  details: Record<string, unknown>;
  order: number;
};

const width = (value: string | number) => ({ display: { width: value } });

export const IMMIGRATION_RECIPE_FIELDS: readonly ImmigrationRecipeField[] = [
  { field: "id", type: "text", displayName: "Id", required: true, browse: false, read: false, edit: false, add: false, delete: false, details: {}, order: 1 },
  { field: "candidate_id", type: "hidden", displayName: "Candidate Id", required: false, browse: false, read: true, edit: true, add: true, delete: true, details: {}, order: 2 },
  { field: "document_type_id", type: "hidden", displayName: "Document Type Id", required: false, browse: false, read: true, edit: true, add: true, delete: true, details: {}, order: 3 },
  { field: "file_path", type: "file", displayName: "File Upload", required: false, browse: true, read: true, edit: true, add: true, delete: true, details: width(4), order: 4 },
  {
    field: "issue_type",
    type: "select_dropdown",
    displayName: "Issue Type",
    required: false,
    browse: true,
    read: true,
    edit: true,
    add: true,
    delete: true,
    details: { ...width(4), default: "NEW", options: { NEW: "New", RENEWAL: "Renewal" } },
    order: 5,
  },
  {
    field: "status",
    type: "select_dropdown",
    displayName: "Status",
    required: false,
    browse: true,
    read: true,
    edit: true,
    add: true,
    delete: true,
    details: { ...width(4), default: "A", options: { A: "Active", I: "Inactive" } },
    order: 6,
  },
  { field: "issue_date", type: "date", displayName: "Issue Date", required: false, browse: true, read: true, edit: true, add: true, delete: true, details: width(4), order: 7 },
  { field: "expire_date", type: "date", displayName: "Expiry Date", required: false, browse: true, read: true, edit: true, add: true, delete: true, details: width(4), order: 8 },
  { field: "reason", type: "text_area", displayName: "Remarks", required: false, browse: true, read: true, edit: true, add: true, delete: true, details: width(12), order: 9 },
  { field: "created_by", type: "hidden", displayName: "Created By", required: false, browse: false, read: false, edit: true, add: true, delete: false, details: {}, order: 10 },
  { field: "created_at", type: "timestamp", displayName: "Created At", required: false, browse: false, read: false, edit: false, add: false, delete: false, details: {}, order: 11 },
  { field: "updated_at", type: "timestamp", displayName: "Updated At", required: false, browse: false, read: false, edit: false, add: false, delete: false, details: {}, order: 12 },
];

export const IMMIGRATION_RECIPE_TYPE_NAMES = ["immigration receipt", "immigration recipe"] as const;

export const IMMIGRATION_RECIPE_SQL_FILTER = `t.document_type_id IN (
  SELECT id FROM document_types WHERE LOWER(btrim(COALESCE(name, ''))) IN ('immigration receipt', 'immigration recipe')
)`;

export function isImmigrationRecipeSlug(slug: string): boolean {
  const normalized = slug.trim().toLowerCase();
  return normalized === "immigration-recipes" || normalized === "immigration_recipes" || normalized === "immigration-recipe";
}

export function immigrationRecipeDataType(kind: "list" | "form"): {
  id: 0;
  slug: "immigration-recipes";
  table: "candidate_documents";
  title: string;
  synthetic: true;
} {
  return {
    id: 0,
    slug: "immigration-recipes",
    table: "candidate_documents",
    title: kind === "list" ? "Immigration Recipes" : "Immigration Recipe",
    synthetic: true,
  };
}

export function immigrationRecipeFieldRows(
  flag: ImmigrationRecipeFieldFlag,
): Array<{ field: string; type: string; display_name: string; required: number; details: string | null }> {
  return IMMIGRATION_RECIPE_FIELDS.filter((field) => field[flag])
    .slice()
    .sort((left, right) => left.order - right.order)
    .map((field) => ({
      field: field.field,
      type: field.type,
      display_name: field.displayName,
      required: field.required ? 1 : 0,
      details: JSON.stringify(field.details),
    }));
}
