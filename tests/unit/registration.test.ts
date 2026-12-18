import { describe, expect, it } from "vitest";
import {
  AGENT_REQUIRED_MESSAGE,
  CV_MAX_BYTES,
  CV_SIZE_ERROR,
  CV_TYPE_ERROR,
  parseCandidateRegistrationFormData,
  validateCvFileMeta,
  verifyCvFileBytes,
} from "@/lib/registration";

function makeForm(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("candidate-only public registration validation", () => {
  it("validates Candidate registration with basic information fields and required agent_id", () => {
    const valid = parseCandidateRegistrationFormData(
      makeForm({
        name: "Rahim Uddin",
        father_name: "Karim Uddin",
        mother_name: "Fatema Begum",
        gender: "Male",
        dob: "1998-05-14",
        passport_no: "A12345678",
        mobile: "+8801711000000",
        email: "Rahim@Example.com",
        present_address_house: "Uttara, Dhaka",
        permanent_address_house: "Cumilla",
        agent_id: "14",
        password: "Password@123",
        password_confirmation: "Password@123",
      }),
    );
    expect(valid).toEqual({
      ok: true,
      data: {
        name: "Rahim Uddin",
        fatherName: "Karim Uddin",
        motherName: "Fatema Begum",
        gender: "Male",
        dob: "1998-05-14",
        passportNo: "A12345678",
        mobile: "+8801711000000",
        email: "rahim@example.com",
        presentAddress: "Uttara, Dhaka",
        permanentAddress: "Cumilla",
        agentId: 14,
        password: "Password@123",
        passwordConfirmation: "Password@123",
      },
    });
  });

  it("blocks registration when Agent Name (agent_id) is missing or invalid", () => {
    for (const badAgent of ["", "0", "-3", "abc"]) {
      const res = parseCandidateRegistrationFormData(
        makeForm({
          name: "Rahim Uddin",
          passport_no: "A12345678",
          mobile: "+8801711000000",
          email: "rahim@example.com",
          agent_id: badAgent,
          password: "Password@123",
          password_confirmation: "Password@123",
        }),
      );
      expect(res).toEqual({ ok: false, error: AGENT_REQUIRED_MESSAGE });
    }
  });

  it("requires passport number and matching passwords", () => {
    expect(
      parseCandidateRegistrationFormData(
        makeForm({
          name: "Rahim Uddin",
          passport_no: "",
          mobile: "+8801711000000",
          email: "rahim@example.com",
          agent_id: "14",
          password: "Password@123",
          password_confirmation: "Password@123",
        }),
      ),
    ).toEqual({ ok: false, error: "Passport number is required." });

    expect(
      parseCandidateRegistrationFormData(
        makeForm({
          name: "Rahim Uddin",
          passport_no: "A12345678",
          mobile: "+8801711000000",
          email: "rahim@example.com",
          agent_id: "14",
          password: "Password@123",
          password_confirmation: "Different@123",
        }),
      ),
    ).toEqual({ ok: false, error: "Passwords do not match." });
  });

  it("validates CV file metadata for PDF, DOC, and DOCX up to 5 MB", () => {
    expect(validateCvFileMeta({ name: "resume.pdf", type: "application/pdf", size: 1024 })).toEqual({
      ok: true,
      extension: ".pdf",
      mimeType: "application/pdf",
    });
    expect(validateCvFileMeta({ name: "resume.doc", type: "application/msword", size: 2048 })).toEqual({
      ok: true,
      extension: ".doc",
      mimeType: "application/msword",
    });
    expect(
      validateCvFileMeta({
        name: "My CV.DOCX",
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        size: 4096,
      }),
    ).toEqual({
      ok: true,
      extension: ".docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    expect(validateCvFileMeta({ name: "script.exe", type: "application/x-msdownload", size: 1024 })).toEqual({
      ok: false,
      error: CV_TYPE_ERROR,
    });
    expect(validateCvFileMeta({ name: "photo.jpg", type: "image/jpeg", size: 1024 })).toEqual({
      ok: false,
      error: CV_TYPE_ERROR,
    });
    expect(validateCvFileMeta({ name: "resume.pdf", type: "application/pdf", size: CV_MAX_BYTES + 1 })).toEqual({
      ok: false,
      error: CV_SIZE_ERROR,
    });
  });

  it("verifies CV magic bytes for PDF, DOC, and DOCX", () => {
    const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "latin1");
    const validDoc = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
    const validDocx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00, 0x08, 0x00]);
    const fakeBytes = Buffer.from("not a real document file", "utf8");

    expect(verifyCvFileBytes(validPdf, ".pdf")).toBe(true);
    expect(verifyCvFileBytes(validDoc, ".doc")).toBe(true);
    expect(verifyCvFileBytes(validDocx, ".docx")).toBe(true);

    expect(verifyCvFileBytes(fakeBytes, ".pdf")).toBe(false);
    expect(verifyCvFileBytes(fakeBytes, ".doc")).toBe(false);
    expect(verifyCvFileBytes(fakeBytes, ".docx")).toBe(false);
    expect(verifyCvFileBytes(validPdf, ".docx")).toBe(false);
  });
});
