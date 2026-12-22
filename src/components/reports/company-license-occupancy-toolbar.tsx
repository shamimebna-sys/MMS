"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OccupancyCompanyOption } from "@/server/company-license-occupancy";

export function CompanyLicenseOccupancyToolbar({
  scopedCompany,
  companyOptions,
  selectedCompanyId,
  selectedStatus,
  q,
}: {
  scopedCompany: boolean;
  companyOptions: OccupancyCompanyOption[];
  selectedCompanyId: string;
  selectedStatus: "" | "A" | "I";
  q: string;
}) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(q);
  const filtered = Boolean(selectedCompanyId || selectedStatus || q);

  function navigate(next: { company?: string; status?: string; q?: string }) {
    const params = new URLSearchParams();
    const nextQ = (next.q ?? searchText).trim();
    const nextCompany = next.company ?? selectedCompanyId;
    const nextStatus = next.status ?? selectedStatus;
    if (nextQ) params.set("q", nextQ);
    if (nextCompany) params.set("company", nextCompany);
    if (nextStatus) params.set("status", nextStatus);
    const qs = params.toString();
    router.replace(qs ? `/reports/company-license-occupancy?${qs}` : "/reports/company-license-occupancy");
  }

  return (
    <form
      className="listing-toolbar"
      action="/reports/company-license-occupancy"
      onSubmit={(e) => {
        e.preventDefault();
        navigate({ q: searchText });
      }}
    >
      <label className="listing-search">
        <span className="sr-only">Search company, license, or candidate</span>
        <Search className="listing-search-icon" />
        <input
          name="q"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder="Company, license, A.M.E, candidate, passport, ARC, MP/Visa"
          className="listing-field"
        />
      </label>
      {!scopedCompany ? (
        <label className="listing-select">
          <span className="sr-only">Company</span>
          <select
            name="company"
            value={selectedCompanyId}
            onChange={(e) => navigate({ company: e.target.value })}
            aria-label="Company"
            className="listing-field"
          >
            <option value="">Select a Company</option>
            {companyOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="listing-select">
        <span className="sr-only">License Status</span>
        <select
          name="status"
          value={selectedStatus}
          onChange={(e) => navigate({ status: e.target.value })}
          aria-label="License Status"
          className="listing-field"
        >
          <option value="">All Statuses</option>
          <option value="A">Active</option>
          <option value="I">Inactive</option>
        </select>
      </label>
      <button type="submit" className="listing-btn">
        Search
      </button>
      {filtered ? (
        <Link href="/reports/company-license-occupancy" className="listing-clear">
          Clear all
        </Link>
      ) : null}
    </form>
  );
}
