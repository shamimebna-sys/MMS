"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { AgencyInvoicePaymentFilter } from "@/lib/agency-invoice-report";
import type { AgencyInvoiceOption } from "@/server/agency-invoice-report";

export function AgencyInvoiceToolbar({
  scopedAgency,
  agencyOptions,
  selectedAgencyId,
  selectedPayment,
  q,
}: {
  scopedAgency: boolean;
  agencyOptions: AgencyInvoiceOption[];
  selectedAgencyId: string;
  selectedPayment: AgencyInvoicePaymentFilter;
  q: string;
}) {
  const router = useRouter();
  const [prevQ, setPrevQ] = useState(q);
  const [searchText, setSearchText] = useState(q);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, startTransition] = useTransition();
  const filtered = Boolean((!scopedAgency && selectedAgencyId) || selectedPayment || q);

  if (q !== prevQ) {
    setPrevQ(q);
    setSearchText(q);
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function navigate(next: { agency?: string; payment?: string; q?: string }) {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const params = new URLSearchParams();
    const nextQ = (next.q ?? searchText).trim();
    const nextAgency = scopedAgency ? "" : (next.agency ?? selectedAgencyId);
    const nextPayment = next.payment ?? selectedPayment;
    if (nextQ) params.set("q", nextQ);
    if (nextAgency) params.set("agency", nextAgency);
    if (nextPayment) params.set("payment", nextPayment);
    const qs = params.toString();
    startTransition(() => {
      router.replace(qs ? `/reports/agency-invoices?${qs}` : "/reports/agency-invoices", { scroll: false });
    });
  }

  function scheduleSearch(nextQ: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      navigate({ q: nextQ });
    }, 300);
  }

  return (
    <form
      className="listing-toolbar"
      action="/reports/agency-invoices"
      onSubmit={(e) => {
        e.preventDefault();
        navigate({ q: searchText });
      }}
    >
      <label className="listing-search">
        <span className="sr-only">Search invoice, agency, company, or country</span>
        <Search className="listing-search-icon" />
        <input
          name="q"
          value={searchText}
          onChange={(e) => {
            const next = e.target.value;
            setSearchText(next);
            scheduleSearch(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && searchText) {
              e.preventDefault();
              setSearchText("");
              navigate({ q: "" });
            }
          }}
          placeholder="Invoice no, agency, company, country"
          className="listing-field"
        />
      </label>
      {!scopedAgency ? (
        <label className="listing-select">
          <span className="sr-only">Agency</span>
          <select
            name="agency"
            value={selectedAgencyId}
            onChange={(e) => navigate({ agency: e.target.value })}
            aria-label="Agency"
            className="listing-field"
          >
            <option value="">All Agencies</option>
            {agencyOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="listing-select">
        <span className="sr-only">Payment Status</span>
        <select
          name="payment"
          value={selectedPayment}
          onChange={(e) => navigate({ payment: e.target.value })}
          aria-label="Payment Status"
          className="listing-field"
        >
          <option value="">All Payments</option>
          <option value="paid">Paid</option>
          <option value="unpaid">Unpaid</option>
        </select>
      </label>
      {filtered ? (
        <Link href="/reports/agency-invoices" className="listing-clear">
          Clear all
        </Link>
      ) : null}
    </form>
  );
}
