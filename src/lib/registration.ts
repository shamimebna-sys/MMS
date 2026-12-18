import { z } from "zod";

export const AGENT_REQUIRED_MESSAGE = "Please select an Agent Name.";

export const CV_MAX_BYTES = 5 * 1024 * 1024;
export const CV_ACCEPT_ATTR =
  ".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const CV_TYPE_ERROR = "CV must be a PDF, DOC, or DOCX file.";
export const CV_SIZE_ERROR = "CV file must be 5 MB or smaller.";
export const CV_CONTENT_ERROR = "The uploaded CV file is corrupted or does not match its file type.";

export type CvExtension = ".pdf" | ".doc" | ".docx";

const CV_MIME_BY_EXT: Record<CvExtension, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const CV_ALLOWED_MIMES = new Set<string>(Object.values(CV_MIME_BY_EXT));

function extractExtension(filename: string): string {
  const base = filename.trim().replace(/^.*[/\\]/, "");
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot).toLowerCase() : "";
}

export function validateCvFileMeta(file: {
  name: string;
  type?: string | null;
  size: number;
}): { ok: true; extension: CvExtension; mimeType: string } | { ok: false; error: string } {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: CV_TYPE_ERROR };
  }
  if (file.size > CV_MAX_BYTES) {
    return { ok: false, error: CV_SIZE_ERROR };
  }
  const ext = extractExtension(file.name);
  if (ext !== ".pdf" && ext !== ".doc" && ext !== ".docx") {
    return { ok: false, error: CV_TYPE_ERROR };
  }
  const declared = (file.type ?? "").split(";")[0].trim().toLowerCase();
  if (declared && declared !== "application/octet-stream" && !CV_ALLOWED_MIMES.has(declared)) {
    return { ok: false, error: CV_TYPE_ERROR };
  }
  return { ok: true, extension: ext, mimeType: CV_MIME_BY_EXT[ext] };
}

/**
 * Verifies file signature bytes match the claimed CV extension (.pdf, .doc, or .docx).
 */
export function verifyCvFileBytes(bytes: Uint8Array, extension: CvExtension): boolean {
  if (bytes.length < 8) return false;
  if (extension === ".pdf") {
    // %PDF- header + %%EOF marker
    if (
      bytes[0] !== 0x25 ||
      bytes[1] !== 0x50 ||
      bytes[2] !== 0x44 ||
      bytes[3] !== 0x46 ||
      bytes[4] !== 0x2d
    ) {
      return false;
    }
    const tail = Buffer.from(bytes.subarray(Math.max(0, bytes.length - 1024))).toString("latin1");
    return tail.includes("%%EOF");
  }
  if (extension === ".doc") {
    // OLE2 Compound File Binary Format: D0 CF 11 E0 A1 B1 1A E1
    return (
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0 &&
      bytes[4] === 0xa1 &&
      bytes[5] === 0xb1 &&
      bytes[6] === 0x1a &&
      bytes[7] === 0xe1
    );
  }
  // .docx is an OpenXML ZIP archive: PK\x03\x04
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

export const candidateRegistrationSchema = z
  .object({
    name: z.string().trim().min(2, "Full name is required.").max(100, "Full name is too long."),
    fatherName: optionalText(100),
    motherName: optionalText(100),
    gender: z
      .enum(["", "Male", "Female", "Other"])
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    dob: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Enter a valid date of birth.")
      .transform((v) => (v && v.length > 0 ? v : null)),
    passportNo: z.string().trim().min(4, "Passport number is required.").max(50, "Passport number is too long."),
    mobile: z
      .string()
      .trim()
      .min(6, "Mobile number is required.")
      .max(20, "Mobile number is too long.")
      .regex(/^\+?[0-9\s-]{6,20}$/, "Enter a valid mobile number."),
    email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(255),
    presentAddress: optionalText(255),
    permanentAddress: optionalText(255),
    agentId: z
      .string()
      .trim()
      .refine((v) => /^[1-9]\d*$/.test(v), AGENT_REQUIRED_MESSAGE)
      .transform((v) => Number(v)),
    password: z.string().min(8, "Password must be at least 8 characters.").max(128, "Password is too long."),
    passwordConfirmation: z.string().min(1, "Please confirm your password."),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Passwords do not match.",
  });

export type CandidateRegistrationInput = z.infer<typeof candidateRegistrationSchema>;

function str(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val : "";
}

export function parseCandidateRegistrationFormData(
  formData: FormData,
): { ok: true; data: CandidateRegistrationInput } | { ok: false; error: string } {
  const parsed = candidateRegistrationSchema.safeParse({
    name: str(formData, "name"),
    fatherName: str(formData, "father_name"),
    motherName: str(formData, "mother_name"),
    gender: str(formData, "gender"),
    dob: str(formData, "dob"),
    passportNo: str(formData, "passport_no"),
    mobile: str(formData, "mobile"),
    email: str(formData, "email"),
    presentAddress: str(formData, "present_address_house"),
    permanentAddress: str(formData, "permanent_address_house"),
    agentId: str(formData, "agent_id"),
    password: str(formData, "password"),
    passwordConfirmation: str(formData, "password_confirmation"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the registration form." };
  }
  return { ok: true, data: parsed.data };
}
