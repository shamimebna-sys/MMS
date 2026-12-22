"use client";

import { useEffect, useRef, useState } from "react";
import { RoleSelect } from "@/components/records/role-select";
import type { FormChoice, FormField } from "@/server/bread-form";

export function CandidateAgentSubAgentFields({
  agentField,
  subAgentField,
}: {
  agentField: FormField;
  subAgentField: FormField;
}) {
  const [agentId, setAgentId] = useState(agentField.value ?? "");
  const [subAgentId, setSubAgentId] = useState(subAgentField.value ?? "");
  const [subAgentOptions, setSubAgentOptions] = useState<FormChoice[]>(subAgentField.options);
  const [loading, setLoading] = useState(false);
  const hydratedInitialRef = useRef(false);

  useEffect(() => {
    const cleanAgent = agentId.trim();
    if (!/^[1-9]\d*$/.test(cleanAgent)) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const startRaf = requestAnimationFrame(() => {
      if (!cancelled) setLoading(true);
    });

    fetch(`/api/candidates/sub-agents?agentId=${encodeURIComponent(cleanAgent)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : { subAgents: [] }))
      .then((data: { subAgents?: FormChoice[] }) => {
        if (cancelled) return;
        const fetched = Array.isArray(data.subAgents) ? data.subAgents : [];
        setSubAgentOptions(fetched);
        setSubAgentId((prev) => {
          const cleanPrev = prev.trim();
          if (!cleanPrev) return "";
          return fetched.some((opt) => opt.value === cleanPrev) ? cleanPrev : "";
        });
        hydratedInitialRef.current = true;
      })
      .catch((err) => {
        if (cancelled || err?.name === "AbortError") return;
        setSubAgentOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      cancelAnimationFrame(startRaf);
      controller.abort();
    };
  }, [agentId]);

  const agentReadOnly = Boolean(agentField.readOnly);
  const subAgentReadOnly = Boolean(subAgentField.readOnly);

  return (
    <>
      <div>
        <label htmlFor="field-candidates-agent_id" className="record-label">
          {agentField.label}
          {agentField.required ? (
            <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {agentReadOnly ? <input type="hidden" name={agentField.name} value={agentId} /> : null}
        <RoleSelect
          id="field-candidates-agent_id"
          name={agentReadOnly ? `__${agentField.name}_readonly` : agentField.name}
          options={agentField.options}
          defaultValue={agentField.value}
          value={agentId}
          onValueChange={(next) => {
            hydratedInitialRef.current = true;
            setAgentId(next);
            if (!/^[1-9]\d*$/.test(next.trim())) {
              setSubAgentOptions([]);
              setSubAgentId("");
            }
          }}
          disabled={agentReadOnly}
          required={agentField.required}
          emptyLabel={agentField.required ? "Select an option" : "— None —"}
          searchPlaceholder={`Search ${agentField.label.toLowerCase()}`}
          listLabel={agentField.label}
          emptyMessage={`No matching ${agentField.label.toLowerCase()}`}
          tone="brand"
        />
      </div>

      <div>
        <label htmlFor="field-candidates-sub_agent_id" className="record-label">
          {subAgentField.label}
          {subAgentField.required ? (
            <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {subAgentReadOnly ? <input type="hidden" name={subAgentField.name} value={subAgentId} /> : null}
        <RoleSelect
          id="field-candidates-sub_agent_id"
          name={subAgentReadOnly ? `__${subAgentField.name}_readonly` : subAgentField.name}
          options={subAgentOptions}
          defaultValue={subAgentField.value}
          value={subAgentId}
          onValueChange={setSubAgentId}
          disabled={subAgentReadOnly || loading || !/^[1-9]\d*$/.test(agentId.trim())}
          required={subAgentField.required}
          emptyLabel={
            loading
              ? "Loading sub agents..."
              : !/^[1-9]\d*$/.test(agentId.trim())
                ? "Select an Agent first"
                : subAgentOptions.length === 0
                  ? "No sub agents for this agent"
                  : subAgentField.required
                    ? "Select an option"
                    : "— None —"
          }
          searchPlaceholder={`Search ${subAgentField.label.toLowerCase()}`}
          listLabel={subAgentField.label}
          emptyMessage={`No matching ${subAgentField.label.toLowerCase()}`}
          tone="brand"
        />
      </div>
    </>
  );
}
