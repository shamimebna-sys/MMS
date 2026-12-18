"use client";

import { useState, type ReactNode } from "react";
import {
  COMPANY_CONTACT_TYPE,
  INDIVIDUAL_CONTACT_TYPES,
  normalizeCompanyContactType,
  type CompanyEntityType,
} from "@/lib/company-contact-type";
import type { FormField } from "@/server/bread-form";

function normalizeEntity(raw: string): CompanyEntityType {
  return raw.trim().toLowerCase() === "individual" ? "Individual" : "Company";
}

export function CompanyTypeContactFields({
  companyTypeField,
  contactTypeField,
  otherIdentityNodes,
  logoNode,
  individualIdNodes,
}: {
  companyTypeField: FormField;
  contactTypeField: FormField;
  otherIdentityNodes?: ReactNode;
  logoNode?: ReactNode;
  individualIdNodes?: ReactNode;
}) {
  const [companyType, setCompanyType] = useState<CompanyEntityType>(() => normalizeEntity(companyTypeField.value));
  const [contactType, setContactType] = useState<string>(() =>
    normalizeCompanyContactType(normalizeEntity(companyTypeField.value), contactTypeField.value),
  );

  function handleCompanyTypeChange(nextRaw: string) {
    const nextType = normalizeEntity(nextRaw);
    setCompanyType(nextType);
    if (nextType === "Company") {
      setContactType(COMPANY_CONTACT_TYPE);
    } else {
      setContactType((prev) => normalizeCompanyContactType("Individual", prev));
    }
  }

  const isCompany = companyType === "Company";
  const showIndividualId =
    !isCompany && (contactType === "Domestic" || contactType === "Agriculture Labour");

  return (
    <>
      <div>
        <label htmlFor="field-owner_name" className="record-label">
          {companyTypeField.label}
          <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
            *
          </span>
        </label>
        <select
          id="field-owner_name"
          name="owner_name"
          value={companyType}
          onChange={(event) => handleCompanyTypeChange(event.target.value)}
          required
          className="control"
        >
          <option value="Company">Company</option>
          <option value="Individual">Individual</option>
        </select>
      </div>

      <div>
        <label htmlFor="field-contact_type" className="record-label">
          {contactTypeField.label}
          <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
            *
          </span>
        </label>

        {isCompany ? (
          <>
            <input type="hidden" name="contact_type" value={COMPANY_CONTACT_TYPE} />
            <select
              id="field-contact_type"
              value={COMPANY_CONTACT_TYPE}
              disabled
              className="control cursor-not-allowed opacity-80"
            >
              <option value={COMPANY_CONTACT_TYPE}>{COMPANY_CONTACT_TYPE}</option>
            </select>
          </>
        ) : (
          <select
            id="field-contact_type"
            name="contact_type"
            value={contactType}
            onChange={(event) => setContactType(event.target.value)}
            required
            className="control"
          >
            <option value="">Select Contact Type</option>
            {INDIVIDUAL_CONTACT_TYPES.map((opt) => (
              <option key={`contact_type-${opt}`} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        )}
      </div>

      {otherIdentityNodes}
      {isCompany ? logoNode : null}
      {showIndividualId ? individualIdNodes : null}
    </>
  );
}
