import { Mail, Phone, Plus, Search, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { AgentPdfControl } from "@/components/records/agent-pdf-control";
import { RoleSelect } from "@/components/records/role-select";
import type { CandidateFilters, CandidateRow, FilterOption } from "@/server/candidate-board";
import { CANDIDATE_PAGE_SIZE } from "@/server/candidate-board";
import { Portrait } from "@/components/media/portrait";
import { addLabel, listingCountLabel, listingDescription, statusTone, type StatusTone } from "@/components/records/listing";
import { ListingPager, ListingShell, savedNotice } from "@/components/records/listing-frame";
import { PageJump } from "@/components/records/page-jump";
import { labourExpiryTier, type LabourExpiryTier } from "@/lib/labour-expiry";
import { statusLabel } from "@/lib/utils";
import styles from "./candidate-board.module.css";

function queryString(filters: CandidateFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.field && filters.field !== "name") params.set("field", filters.field);
  if (filters.group) params.set("group", filters.group);
  if (filters.agent) params.set("agent", filters.agent);
  if (filters.agency) params.set("agency", filters.agency);
  if (filters.company) params.set("company", filters.company);
  if (filters.position) params.set("position", filters.position);
  if (filters.status) params.set("status", filters.status);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

function SelectFilter({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: FilterOption[];
}) {
  const caption = label.replace(/^All /, "");
  if (options.length >= 8) {
    return (
      <div className="listing-select">
        <RoleSelect
          id={`filter-${name}`}
          name={name}
          options={options.map((option) => ({ value: option.id, label: option.label }))}
          defaultValue={value}
          emptyLabel={label}
          searchPlaceholder={`Search ${caption.toLowerCase()}`}
          listLabel={caption}
          emptyMessage={`No matching ${caption.toLowerCase()}`}
          tone="brand"
          triggerClassName="listing-field"
        />
      </div>
    );
  }
  return (
    <label className="listing-select">
      <span className="sr-only">{caption}</span>
      <select name={name} defaultValue={value} className="listing-field" aria-label={caption}>
        <option value="">{label}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const COLUMNS = [
  ["Candidate", styles.colCandidate],
  ["Passport No", styles.colPassport],
  ["Status", styles.colStatus],
  ["Agent", styles.colAgent],
  ["Group", styles.colGroup],
  ["Agency", styles.colAgency],
  ["Company", styles.colCompany],
  ["Licence Position", styles.colLicense],
  ["Company Status", styles.colCompanyStatus],
  ["ARC NO.", styles.colArc],
  ["MP/Visa", styles.colVisa],
  ["Labour Expire", styles.colLabour],
  ["Live Status", styles.colLive],
  ["Payment", styles.colPayment],
] as const;

const BADGE_TONE: Record<StatusTone, string> = {
  success: styles.success,
  warning: styles.warning,
  danger: styles.danger,
  info: styles.info,
  neutral: styles.neutral,
};

const ROW_TIER_CLASS: Record<Exclude<LabourExpiryTier, null>, string> = {
  expired: styles.rowExpired,
  within15: styles.rowWithin15,
  within30: styles.rowWithin30,
  within60: styles.rowWithin60,
};

function CellValue({ value, mono = false, lines = 1 }: { value: string; mono?: boolean; lines?: 1 | 2 }) {
  const text = value.trim();
  if (!text) return <span className={styles.missing}>—</span>;
  const className = [lines === 2 ? styles.clamp : styles.clip, mono ? styles.mono : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={className} title={text}>
      {text}
    </span>
  );
}

function BoardBadge({ value, live = false }: { value: string; live?: boolean }) {
  const text = value.trim();
  if (!text || text === "—") return <span className={styles.missing}>—</span>;
  const tone = statusTone(text);
  if (!tone) return <CellValue value={text} />;
  return (
    <span className={[styles.badge, BADGE_TONE[tone], live ? styles.live : ""].filter(Boolean).join(" ")} title={text}>
      <span className={styles.dot} aria-hidden />
      <span className={styles.badgeLabel}>{text}</span>
    </span>
  );
}

const PAYMENT_BADGE = "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4";

function PaymentCell({ state, candidateId }: { state: string; candidateId: number }) {
  if (state === "Pending") {
    return (
      <Link
        href={`/records/payment-requests?candidate=${candidateId}&create=1`}
        title="Open payment for this candidate"
        className={`${PAYMENT_BADGE} border border-white/90 bg-[#B91C1C] !text-white font-semibold shadow-sm transition-colors hover:bg-red-800 hover:!text-white hover:no-underline`}
      >
        Pending
      </Link>
    );
  }
  if (state === "Under Process") {
    return <span className={`${PAYMENT_BADGE} border border-amber-200 bg-amber-50 text-amber-700`}>Under Process</span>;
  }
  if (state === "Done") {
    return (
      <span
        className={`${PAYMENT_BADGE} border border-emerald-200 bg-emerald-50 !text-emerald-800 transition-colors hover:bg-emerald-100 hover:!text-emerald-950 dark:border-emerald-700 dark:bg-emerald-900 dark:!text-emerald-50 dark:hover:bg-emerald-800 dark:hover:!text-white`}
      >
        Done
      </span>
    );
  }
  if (state === "Visa Updated") {
    return <span className={`${PAYMENT_BADGE} border border-sky-200 bg-sky-50 text-sky-700`}>Visa Updated</span>;
  }
  return <BoardBadge value={state || "—"} />;
}

function ContactLine({
  icon: Icon,
  label,
  value,
  className,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  className: string;
}) {
  const text = value.trim();
  return (
    <span className={`${styles.metaItem} ${className}`} title={text || undefined}>
      <Icon className={styles.metaIcon} aria-hidden />
      <span className="sr-only">{label}</span>
      {text ? <span className={styles.metaText}>{text}</span> : <span className={styles.missing}>—</span>}
    </span>
  );
}

export function CandidateBoard({
  rows,
  total,
  page,
  filters,
  canCreate,
  options,
  activeGroupLabel = null,
  showGroupAndAgent = true,
  canSwitchAgents = false,
  canViewOwnAgentPdf = false,
  pendingCount = 0,
  saved,
}: {
  rows: CandidateRow[];
  total: number;
  page: number;
  filters: CandidateFilters;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  options: {
    groups: FilterOption[];
    agents: FilterOption[];
    agencies: FilterOption[];
    companies: FilterOption[];
    positions: FilterOption[];
  };
  activeGroupLabel?: string | null;
  showGroupAndAgent?: boolean;
  canSwitchAgents?: boolean;
  canViewOwnAgentPdf?: boolean;
  pendingCount?: number;
  saved?: string;
}) {
  const from = total === 0 ? 0 : (page - 1) * CANDIDATE_PAGE_SIZE + 1;
  const to = Math.min(page * CANDIDATE_PAGE_SIZE, total);
  const pages = Math.max(1, Math.ceil(total / CANDIDATE_PAGE_SIZE));
  const notice = savedNotice("Candidates", saved);
  const isPendingFilter = (filters.status ?? "").trim().toUpperCase() === "P";
  const filtered = Boolean(
    filters.q ||
      (filters.field && filters.field !== "name") ||
      filters.group ||
      filters.agent ||
      filters.agency ||
      filters.company ||
      filters.position ||
      isPendingFilter,
  );

  const visibleColumns = showGroupAndAgent
    ? COLUMNS
    : COLUMNS.filter(([label]) => label !== "Agent" && label !== "Group");

  return (
    <ListingShell
      title="Candidates"
      description={listingDescription("candidates", "Candidates")}
      count={listingCountLabel("Candidates", from, to, total)}
      notice={
        notice || activeGroupLabel || pendingCount > 0 || isPendingFilter ? (
          <div className="flex flex-col gap-2">
            {notice ? <p className="record-success" role="status">{notice}</p> : null}
            {pendingCount > 0 || isPendingFilter ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Link
                  href={isPendingFilter ? "/records/candidates" : "/records/candidate-approval"}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors ${
                    isPendingFilter
                      ? "border-[#C5A059] bg-[#0F172A] !text-[#F8E7C1]"
                      : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  <span>Pending ({pendingCount.toLocaleString()})</span>
                  {isPendingFilter ? <span className="text-[11px] opacity-80">× Clear</span> : null}
                </Link>
              </div>
            ) : null}
            {activeGroupLabel ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-[13px] text-slate-700"
              >
                <span>
                  Filtered by Job Post:{" "}
                  <strong className="font-semibold text-slate-900">{activeGroupLabel}</strong>{" "}
                  <span className="text-slate-500">
                    ({total} {total === 1 ? "applicant" : "applicants"})
                  </span>
                </span>
                <Link href="/records/candidates" className="listing-clear">
                  Clear filter
                </Link>
              </div>
            ) : null}
          </div>
        ) : null
      }
      action={
        (canSwitchAgents && options.agents.length > 0) || (!canSwitchAgents && canViewOwnAgentPdf) || canCreate ? (
          <div className="flex flex-wrap items-center gap-2">
            {(canSwitchAgents && options.agents.length > 0) || (!canSwitchAgents && canViewOwnAgentPdf) ? (
              <AgentPdfControl
                agents={canSwitchAgents ? options.agents : []}
                initialAgentId={canSwitchAgents ? filters.agent : ""}
                canSwitchAgents={canSwitchAgents}
                canViewOwnPdf={canViewOwnAgentPdf}
              />
            ) : null}
            {canCreate ? (
              <Link
                href={`/records/candidates${queryString(filters, page)}${queryString(filters, page) ? "&" : "?"}create=1`}
                scroll={false}
                className="listing-cta"
              >
                <Plus className="h-4 w-4" />
                {addLabel("Candidates")}
              </Link>
            ) : null}
          </div>
        ) : null
      }
      toolbar={
        <form className="listing-toolbar" action="/records/candidates">
          <label className="listing-search">
            <span className="sr-only">Search</span>
            <Search className="listing-search-icon" />
            <input
              name="q"
              defaultValue={filters.q}
              placeholder="Name, code, passport, mobile, email"
              className="listing-field"
            />
          </label>
          <label className="listing-select">
            <span className="sr-only">Search field</span>
            <select name="field" defaultValue={filters.field || "name"} className="listing-field" aria-label="Search field">
              <option value="code">Code</option>
              <option value="name">Name</option>
              <option value="email">Email</option>
              <option value="mobile">Mobile</option>
              <option value="passport_no">Passport No</option>
              <option value="status">Status</option>
            </select>
          </label>
          {showGroupAndAgent ? (
            <SelectFilter name="group" label="All Groups" value={filters.group} options={options.groups} />
          ) : null}
          {canSwitchAgents ? (
            <SelectFilter name="agent" label="All Agents" value={filters.agent} options={options.agents} />
          ) : null}
          <SelectFilter name="agency" label="All Agencies" value={filters.agency} options={options.agencies} />
          <SelectFilter name="company" label="All Company" value={filters.company} options={options.companies} />
          <SelectFilter
            name="position"
            label="All Licence Positions"
            value={filters.position}
            options={options.positions}
          />
          <button type="submit" className="listing-btn">
            Search
          </button>
          {filtered ? (
            <Link href="/records/candidates" className="listing-clear">
              Clear all
            </Link>
          ) : null}
        </form>
      }
      footer={
        <ListingPager
          page={page}
          pages={pages}
          previousHref={page > 1 ? `/records/candidates${queryString(filters, page - 1)}` : null}
          nextHref={page < pages ? `/records/candidates${queryString(filters, page + 1)}` : null}
          jump={
            <PageJump
              page={page}
              pages={pages}
              basePath="/records/candidates"
              preservedParams={{
                q: filters.q || undefined,
                field: filters.field && filters.field !== "name" ? filters.field : undefined,
                group: filters.group || undefined,
                agent: filters.agent || undefined,
                agency: filters.agency || undefined,
                company: filters.company || undefined,
                position: filters.position || undefined,
              }}
            />
          }
        />
      }
    >
      <table className={`listing-table ${styles.table}`}>
        <colgroup>
          {visibleColumns.map(([label, column]) => (
            <col key={label} className={column} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {visibleColumns.map(([label]) => (
              <th key={label} scope="col" title={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td className="listing-empty-cell" colSpan={visibleColumns.length}>
                <p className="text-[13px] font-medium text-[var(--listing-muted)]">No candidates found</p>
                <p className="mt-1 text-[12px] text-[var(--listing-faint)]">
                  {filters.q ? "Try adjusting your search terms." : "No candidates match your current filters."}
                </p>
              </td>
            </tr>
          ) : null}
          {rows.map((row) => {
            const code = row.code.trim();
            const displayName = code ? `(${code}) ${row.name || "—"}` : row.name || "—";
            const tier = labourExpiryTier(row.labourExpire);
            return (
              <tr key={row.id} className={tier ? ROW_TIER_CLASS[tier] : undefined}>
                <td className={styles.candidate}>
                  <div className={styles.profile}>
                    <Portrait path={row.photo} name={row.name} className={styles.avatar} />
                    <div className={styles.profileBody}>
                      <Link href={`/records/candidates/${row.id}`} className={styles.identity}>
                        <span className={styles.name} title={displayName}>
                          {displayName}
                        </span>
                      </Link>
                      <div className={styles.meta}>
                        <ContactLine icon={Mail} label="Email" value={row.email} className={styles.metaEmail} />
                        <ContactLine icon={Phone} label="Mobile" value={row.mobile} className={styles.metaPhone} />
                      </div>
                    </div>
                  </div>
                </td>
              <td>
                <CellValue value={row.passportNo} mono />
              </td>
              <td>
                <BoardBadge value={statusLabel(row.status) || row.status || "—"} />
              </td>
              {showGroupAndAgent ? (
                <>
                  <td>
                    <CellValue value={row.agentLabel} lines={2} />
                  </td>
                  <td>
                    <CellValue value={row.groupLabel} lines={2} />
                  </td>
                </>
              ) : null}
              <td>
                <CellValue value={row.agencyName} lines={2} />
              </td>
              <td>
                <CellValue value={row.companyName} lines={2} />
              </td>
              <td>
                <CellValue value={row.licensePosition} lines={2} />
              </td>
              <td>
                <BoardBadge value={row.companyStatus || "—"} />
              </td>
              <td>
                <CellValue value={row.arcNo} mono />
              </td>
              <td>
                <CellValue value={row.visaMp} mono />
              </td>
              <td>
                <CellValue value={row.labourExpire} mono />
              </td>
              <td>
                <BoardBadge value={row.liveStatus || "—"} live />
              </td>
              <td>
                <PaymentCell state={row.paymentLabel} candidateId={row.id} />
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </ListingShell>
  );
}
