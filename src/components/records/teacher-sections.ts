export type TeacherSection = {
  key: string;
  title: string;
  description: string;
  documents: boolean;
  names: readonly string[];
};

export const TEACHER_CREATE_SECTIONS: readonly TeacherSection[] = [
  {
    key: "identity",
    title: "Identity & Personal",
    description: "Code, name, family details, identification, documents, and career background.",
    documents: true,
    names: [
      "code",
      "name",
      "father_name",
      "mother_name",
      "gender",
      "dob",
      "bid",
      "nid",
      "passport_no",
      "passport_issue_date",
      "passport_expire_date",
      "nid_file_path",
      "passport_file_path",
      "cv_file_path",
      "present_address_house",
      "permanent_address_house",
      "full_photo_file_path",
      "half_photo_file_path",
      "basic_info_career",
      "basic_info_special",
    ],
  },
  {
    key: "contact",
    title: "Status, Contact & User Access",
    description: "Status, email addresses, phone numbers, and optional portal login credentials.",
    documents: false,
    names: [
      "status",
      "email",
      "secondary_email",
      "mobile",
      "secondary_mobile",
      "emergency_mobile",
      "username",
      "password",
      "password_confirmation",
    ],
  },
] as const;

export type PlacedTeacherField<T> = { field: T; index: number };

/** Group teacher create/edit fields cleanly without altering order inside each section. */
export function arrangeTeacherFields<T extends { name: string; input: string }>(fields: T[]): {
  hidden: PlacedTeacherField<T>[];
  sections: Array<TeacherSection & { items: PlacedTeacherField<T>[] }>;
} {
  const tagged = fields.map((field, index) => ({ field, index }));
  const hidden = tagged.filter((item) => item.field.input === "hidden");
  const visible = tagged.filter((item) => item.field.input !== "hidden");
  const claimed = new Set<number>();
  const sections = TEACHER_CREATE_SECTIONS.map((section) => {
    const items: PlacedTeacherField<T>[] = [];
    for (const name of section.names) {
      for (const item of visible) {
        if (item.field.name !== name || claimed.has(item.index)) continue;
        items.push(item);
        claimed.add(item.index);
        break;
      }
    }
    return { ...section, items };
  }).filter((section) => section.items.length > 0);
  return { hidden, sections };
}
