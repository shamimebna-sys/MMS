"use client";

import { useEffect, useRef, type InputHTMLAttributes } from "react";
import { defaultValueForTemporalInput } from "@/lib/date-time-defaults";

type TemporalInputType = "date" | "time" | "datetime-local";

export function DefaultDateTimeInput({
  type,
  autoFill = false,
  defaultValue,
  step,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  type: TemporalInputType;
  autoFill?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!autoFill) return;
    const el = inputRef.current;
    if (!el || el.value) return;
    el.value = defaultValueForTemporalInput(type, step);
  }, [autoFill, type, step]);

  return <input ref={inputRef} type={type} defaultValue={defaultValue} step={step} {...props} />;
}
