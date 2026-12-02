export type EmployeeSection = {
  key: string;
  title: string;
  description: string;
};

const SECTION_META: Record<string, EmployeeSection> = {
  basic: {
    key: "basic",
    title: "Basic Information",
    description: "Code and name for this employee.",
  },
  contact: {
    key: "contact",
    title: "Contact Information",
    description: "Email address and phone number.",
  },
  identity: {
    key: "identity",
    title: "Identity & Passport",
    description: "Identity numbers, passport dates, and date of birth.",
  },
  documents: {
    key: "documents",
    title: "Documents",
    description: "Photos and files stored on this employee.",
  },
  details: {
    key: "details",
    title: "Additional details",
    description: "Family names and other personal details stored on this employee.",
  },
  address: {
    key: "address",
    title: "Address Information",
    description: "Present and permanent addresses.",
  },
  status: {
    key: "status",
    title: "Status",
    description: "The status stored on this employee.",
  },
  access: {
    key: "access",
    title: "User Access",
    description: "Login credentials and employee portal access.",
  },
};

/** Existing employee columns, in stored form order. Unknown columns stay where they are. */
const EMPLOYEE_SECTION_KEY: Record<string, string> = {
  code: "basic",
  name: "basic",
  email: "contact",
  mobile: "contact",
  nid: "identity",
  nid_file_path: "identity",
  passport_no: "identity",
  passport_issue_date: "identity",
  passport_expire_date: "identity",
  passport_file_path: "identity",
  dob: "identity",
  full_photo_file_path: "documents",
  half_photo_file_path: "documents",
  father_name: "details",
  mother_name: "details",
  nationality: "details",
  gender: "details",
  blood_group: "details",
  present_address_house: "address",
  permanent_address_house: "address",
  cv_file_path: "documents",
  status: "status",
  username: "access",
  password: "access",
  password_confirmation: "access",
};

export type PlacedEmployeeField<T> = { field: T; index: number };

/** Group employee create fields without changing their order. */
export function arrangeEmployeeCreateFields<T extends { name: string; input: string }>(fields: T[]): {
  hidden: PlacedEmployeeField<T>[];
  sections: Array<EmployeeSection & { items: PlacedEmployeeField<T>[] }>;
} {
  const tagged = fields.map((field, index) => ({ field, index }));
  const hidden = tagged.filter((item) => item.field.input === "hidden");
  const sections: Array<EmployeeSection & { items: PlacedEmployeeField<T>[] }> = [];
  for (const item of tagged) {
    if (item.field.input === "hidden") continue;
    const key = EMPLOYEE_SECTION_KEY[item.field.name] ?? "details";
    const meta = SECTION_META[key] ?? SECTION_META.details;
    const last = sections[sections.length - 1];
    if (last && last.key === key) last.items.push(item);
    else sections.push({ ...meta, items: [item] });
  }
  return { hidden, sections };
}
