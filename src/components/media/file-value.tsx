import { ExternalLink, FileText } from "lucide-react";
import { isImagePath, mediaUrl, storedFiles } from "@/lib/media";

export function FileValue({ value, className = "h-16 w-12 rounded-lg object-cover" }: { value: string; className?: string }) {
  const files = storedFiles(value);
  if (files.length === 0) {
    const text = (value ?? "").trim();
    return text && text !== "[]" && text !== "{}" ? text : "—";
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      {files.map((file) => {
        const href = mediaUrl(file.path);
        if (!href) return <span key={file.path}>{file.name || file.path}</span>;
        const label = file.name || "View file";
        if (isImagePath(file.path)) {
          return (
            <a
              key={file.path}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title={label}
              className="group inline-grid cursor-pointer gap-1 text-xs"
            >
              <img src={href} alt={label} className={`${className} transition-opacity group-hover:opacity-90`} />
              {file.name ? (
                <span className="inline-flex items-center gap-1 font-medium text-blue-600 transition-colors group-hover:text-blue-700 group-hover:underline dark:text-blue-400 dark:group-hover:text-blue-300">
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden />
                  <span>{file.name}</span>
                </span>
              ) : null}
            </a>
          );
        }
        return (
          <a
            key={file.path}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={label}
            className="inline-flex max-w-full cursor-pointer items-center gap-1.5 font-medium text-blue-600 transition-colors hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
          >
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="break-words">{label}</span>
            <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden />
          </a>
        );
      })}
    </span>
  );
}
