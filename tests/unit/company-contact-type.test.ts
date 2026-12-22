import { describe, expect, it } from "vitest";
import { sectionKeyFor } from "@/components/records/form-sections";
import {
  COMPANY_CONTACT_TYPE,
  CONTACT_TYPE_REQUIRED_MESSAGE,
  DUPLICATE_COMPANY_EMAIL_MESSAGE,
  INDIVIDUAL_CONTACT_TYPES,
  normalizeCompanyContactType,
  normalizeCompanyEmail,
  validateCompanyContactType,
} from "@/lib/company-contact-type";

describe("company contact type conditional logic", () => {
  it("forces General Contact when Company Type is Company", () => {
    expect(normalizeCompanyContactType("Company", "")).toBe(COMPANY_CONTACT_TYPE);
    expect(normalizeCompanyContactType("Company", "Domestic")).toBe(COMPANY_CONTACT_TYPE);
    expect(validateCompanyContactType("Company", "")).toEqual({
      ok: true,
      contactType: "General Contact",
    });
    expect(validateCompanyContactType("Company", "Domestic")).toEqual({
      ok: true,
      contactType: "General Contact",
    });
  });

  it("allows only Domestic or Agriculture Labour when Company Type is Individual", () => {
    expect(INDIVIDUAL_CONTACT_TYPES).toEqual(["Domestic", "Agriculture Labour"]);
    expect(normalizeCompanyContactType("Individual", "General Contact")).toBe("");
    expect(normalizeCompanyContactType("Individual", "domestic")).toBe("Domestic");
    expect(normalizeCompanyContactType("Individual", "Agriculture Labour")).toBe("Agriculture Labour");

    expect(validateCompanyContactType("Individual", "Domestic")).toEqual({
      ok: true,
      contactType: "Domestic",
    });
    expect(validateCompanyContactType("Individual", "Agriculture Labour")).toEqual({
      ok: true,
      contactType: "Agriculture Labour",
    });
    expect(validateCompanyContactType("Individual", "General Contact")).toEqual({
      ok: false,
      error: CONTACT_TYPE_REQUIRED_MESSAGE,
    });
    expect(validateCompanyContactType("Individual", "")).toEqual({
      ok: false,
      error: CONTACT_TYPE_REQUIRED_MESSAGE,
    });
  });

  it("places contact_type and ID fields inside Identity and Employer Liability between Contact and Specifications", () => {
    expect(sectionKeyFor("contact_type", "select")).toBe("identity");
    expect(sectionKeyFor("id_no", "text")).toBe("identity");
    expect(sectionKeyFor("id_file_path", "file")).toBe("identity");
    expect(sectionKeyFor("employer_liability_expire_date", "date")).toBe("employer_liability");
    expect(sectionKeyFor("employer_liability_file_path", "file")).toBe("employer_liability");
    expect(sectionKeyFor("ame", "text")).toBe("identification");
  });

  it("normalizes company email cleanly for duplicate checks", () => {
    expect(normalizeCompanyEmail("  ShamimEbna@Gmail.COM  ")).toBe("shamimebna@gmail.com");
    expect(normalizeCompanyEmail("   ")).toBe("");
    expect(normalizeCompanyEmail(null)).toBe("");
    expect(DUPLICATE_COMPANY_EMAIL_MESSAGE).toBe("This email address is already registered to another company.");
  });
});
