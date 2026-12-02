"use client";

export function PassportInput({
  id,
  name,
  defaultValue,
  placeholder,
  required,
  maxLength,
}: {
  id: string;
  name: string;
  defaultValue: string;
  placeholder?: string;
  required: boolean;
  maxLength?: number;
}) {
  return (
    <input
      id={id}
      name={name}
      type="text"
      defaultValue={defaultValue}
      placeholder={placeholder}
      required={required}
      maxLength={maxLength}
      autoCapitalize="characters"
      spellCheck={false}
      className="control"
      onInput={(event) => {
        const next = event.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (next !== event.currentTarget.value) event.currentTarget.value = next;
      }}
    />
  );
}
