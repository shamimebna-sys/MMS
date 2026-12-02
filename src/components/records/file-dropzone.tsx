"use client";

import { FileText, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
}

export function FileDropzone({
  id,
  name,
  accept,
  required,
  helperText,
}: {
  id: string;
  name: string;
  accept?: string;
  required?: boolean;
  helperText?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<{ name: string; size: number; previewUrl: string | null } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const url = selected?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected?.previewUrl]);

  function syncFromInput() {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setSelected(null);
      return;
    }
    const previewUrl = isImageFile(file) ? URL.createObjectURL(file) : null;
    setSelected({ name: file.name, size: file.size, previewUrl });
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0 || !inputRef.current) return;
    const dt = new DataTransfer();
    dt.items.add(files[0]);
    inputRef.current.files = dt.files;
    syncFromInput();
  }

  function clearSelection(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (inputRef.current) inputRef.current.value = "";
    setSelected(null);
  }

  return (
    <label
      htmlFor={id}
      onDragOver={(event) => {
        event.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={[
        "emp-dropzone group",
        dragging ? "emp-dropzone-dragging" : "",
        selected ? "emp-dropzone-selected" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        name={name}
        accept={accept}
        required={required}
        onChange={syncFromInput}
        className="sr-only"
      />

      {selected ? (
        <div className="emp-dropzone-file">
          {selected.previewUrl ? (
            <img
              src={selected.previewUrl}
              alt={selected.name}
              className="h-10 w-10 shrink-0 rounded-md border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : (
            <span className="emp-dropzone-badge emp-dropzone-badge-ready" aria-hidden="true">
              <FileText className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0 flex-1 text-left">
            <p className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">{selected.name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{formatFileSize(selected.size)} · Click to replace</p>
          </div>
          <button
            type="button"
            onClick={clearSelection}
            aria-label={`Remove ${selected.name}`}
            className="emp-dropzone-clear"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="emp-dropzone-empty">
          <span className="emp-dropzone-badge" aria-hidden="true">
            <Upload className="h-4 w-4" />
          </span>
          <div className="space-y-0.5">
            <p className="text-[12.5px] font-medium text-slate-700 dark:text-slate-200">
              <span className="font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 group-hover:decoration-slate-500 dark:text-white">
                Click to upload
              </span>{" "}
              <span className="font-normal text-slate-500 dark:text-slate-400">or drag and drop</span>
            </p>
            {helperText ? <p className="text-[11px] text-slate-500 dark:text-slate-400">{helperText}</p> : null}
          </div>
        </div>
      )}
    </label>
  );
}
