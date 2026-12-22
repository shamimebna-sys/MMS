"use client";

import { useEffect, useRef, useState } from "react";
import type { FormChoice, FormField } from "@/server/bread-form";

type CascadePosition = {
  id: string;
  label: string;
  occupiedCandidates?: FormChoice[];
};
type CascadeLicense = { id: string; label: string; positions: CascadePosition[] };

export function CandidateCompanyLicenseFields({
  companyField,
  positionField,
  excludeCandidateId,
  onScopeChange,
}: {
  companyField: FormField;
  positionField: FormField;
  excludeCandidateId?: number;
  onScopeChange?: (scope: {
    scoped: boolean;
    candidates: FormChoice[];
    resetSelection: boolean;
  }) => void;
}) {
  const [companyId, setCompanyId] = useState(companyField.value ?? "");
  const [licenses, setLicenses] = useState<CascadeLicense[]>([]);
  const [licenseId, setLicenseId] = useState("");
  const [positionId, setPositionId] = useState(positionField.value ?? "");
  const [loading, setLoading] = useState(false);
  const initialCompanyRef = useRef(companyField.value ?? "");
  const initialPositionRef = useRef(positionField.value ?? "");
  const hydratedInitialRef = useRef(false);
  const userChangedRef = useRef(false);
  const onScopeChangeRef = useRef(onScopeChange);
  useEffect(() => {
    onScopeChangeRef.current = onScopeChange;
  }, [onScopeChange]);

  useEffect(() => {
    const cleanCompany = companyId.trim();
    if (!/^[1-9]\d*$/.test(cleanCompany)) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const startRaf = requestAnimationFrame(() => {
      if (!cancelled) setLoading(true);
    });
    const qs = new URLSearchParams({ companyId: cleanCompany });
    if (excludeCandidateId != null && excludeCandidateId > 0) {
      qs.set("excludeCandidateId", String(excludeCandidateId));
    }
    fetch(`/api/candidates/company-licenses?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : { licenses: [] }))
      .then((data: { licenses?: CascadeLicense[] }) => {
        if (cancelled) return;
        const fetched = Array.isArray(data.licenses) ? data.licenses : [];
        setLicenses(fetched);

        if (!hydratedInitialRef.current && cleanCompany === initialCompanyRef.current && initialPositionRef.current) {
          hydratedInitialRef.current = true;
          const matchingLic = fetched.find((lic) =>
            lic.positions.some((p) => p.id === initialPositionRef.current),
          );
          if (matchingLic) {
            setLicenseId(matchingLic.id);
            setPositionId(initialPositionRef.current);
            const matchedPos = matchingLic.positions.find((p) => p.id === initialPositionRef.current);
            onScopeChangeRef.current?.({
              scoped: true,
              candidates: matchedPos?.occupiedCandidates ?? [],
              resetSelection: false,
            });
            return;
          }
          if (fetched.length === 1) {
            const onlyLic = fetched[0]!;
            setLicenseId(onlyLic.id);
            if (onlyLic.positions.some((p) => p.id === initialPositionRef.current)) {
              setPositionId(initialPositionRef.current);
              const matchedPos = onlyLic.positions.find((p) => p.id === initialPositionRef.current);
              onScopeChangeRef.current?.({
                scoped: true,
                candidates: matchedPos?.occupiedCandidates ?? [],
                resetSelection: false,
              });
              return;
            }
            if (onlyLic.positions.length === 1) {
              const onlyPos = onlyLic.positions[0]!;
              setPositionId(onlyPos.id);
              onScopeChangeRef.current?.({
                scoped: true,
                candidates: onlyPos.occupiedCandidates ?? [],
                resetSelection: false,
              });
              return;
            }
          }
          onScopeChangeRef.current?.({ scoped: false, candidates: [], resetSelection: false });
          return;
        }

        hydratedInitialRef.current = true;
        if (fetched.length === 1) {
          const onlyLic = fetched[0]!;
          setLicenseId(onlyLic.id);
          if (onlyLic.positions.length === 1) {
            const onlyPos = onlyLic.positions[0]!;
            setPositionId(onlyPos.id);
            onScopeChangeRef.current?.({
              scoped: true,
              candidates: onlyPos.occupiedCandidates ?? [],
              resetSelection: userChangedRef.current,
            });
          } else {
            setPositionId("");
            onScopeChangeRef.current?.({
              scoped: false,
              candidates: [],
              resetSelection: userChangedRef.current,
            });
          }
        } else {
          setLicenseId("");
          setPositionId("");
          onScopeChangeRef.current?.({
            scoped: false,
            candidates: [],
            resetSelection: userChangedRef.current,
          });
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled && !controller.signal.aborted) setLoading(false);
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(startRaf);
      controller.abort();
    };
  }, [companyId, excludeCandidateId]);

  function handleCompanyChange(nextCompanyId: string) {
    hydratedInitialRef.current = true;
    userChangedRef.current = true;
    setCompanyId(nextCompanyId);
    setLicenseId("");
    setPositionId("");
    setLicenses([]);
    onScopeChangeRef.current?.({ scoped: false, candidates: [], resetSelection: true });
  }

  function handleLicenseChange(nextLicenseId: string) {
    userChangedRef.current = true;
    setLicenseId(nextLicenseId);
    const matched = licenses.find((lic) => lic.id === nextLicenseId);
    if (matched && matched.positions.length === 1) {
      const onlyPos = matched.positions[0]!;
      setPositionId(onlyPos.id);
      onScopeChangeRef.current?.({
        scoped: true,
        candidates: onlyPos.occupiedCandidates ?? [],
        resetSelection: true,
      });
    } else {
      setPositionId("");
      onScopeChangeRef.current?.({ scoped: false, candidates: [], resetSelection: true });
    }
  }

  function handlePositionChange(nextPositionId: string) {
    userChangedRef.current = true;
    setPositionId(nextPositionId);
    const activeLic = licenses.find((lic) => lic.id === licenseId);
    const matchedPos = activeLic?.positions.find((p) => p.id === nextPositionId);
    onScopeChangeRef.current?.({
      scoped: Boolean(activeLic && matchedPos),
      candidates: matchedPos?.occupiedCandidates ?? [],
      resetSelection: true,
    });
  }

  const activeLicense = licenses.find((lic) => lic.id === licenseId);
  const positionOptions: Array<{ value: string; label: string }> = activeLicense
    ? activeLicense.positions.map((p) => ({ value: p.id, label: p.label }))
    : companyId && licenses.length > 0
      ? []
      : positionField.options;

  return (
    <>
      <div>
        <label htmlFor="field-companier_id" className="record-label">
          {companyField.label}
          {companyField.required ? (
            <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        <select
          id="field-companier_id"
          name="companier_id"
          value={companyId}
          onChange={(e) => handleCompanyChange(e.target.value)}
          required={companyField.required}
          className="control"
        >
          <option value="">{companyField.required ? "Select an option" : "— None —"}</option>
          {companyField.options.map((opt) => (
            <option key={`companier_id-${opt.value}`} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="field-candidate_license_id" className="record-label">
          License
        </label>
        <select
          id="field-candidate_license_id"
          value={licenseId}
          onChange={(e) => handleLicenseChange(e.target.value)}
          disabled={!companyId || loading || licenses.length === 0}
          className="control disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="">
            {!companyId
              ? "Select a company first"
              : loading
                ? "Loading licenses..."
                : licenses.length === 0
                  ? "No active licenses"
                  : "Select license"}
          </option>
          {licenses.map((lic) => (
            <option key={`candidate_license-${lic.id}`} value={lic.id}>
              {lic.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="field-position_id" className="record-label">
          {positionField.label}
          {positionField.required ? (
            <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        <select
          id="field-position_id"
          name="position_id"
          value={positionId}
          onChange={(e) => handlePositionChange(e.target.value)}
          required={positionField.required}
          disabled={Boolean(companyId && licenses.length > 0 && !licenseId)}
          className="control disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="">
            {companyId && licenses.length > 0 && !licenseId
              ? "Select a license first"
              : positionField.required
                ? "Select an option"
                : "— None —"}
          </option>
          {positionOptions.map((opt) => (
            <option key={`position_id-${opt.value}`} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
