import { cn } from "@/lib/cn";

export function TrinetraMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 40"
      className={cn("size-8 shrink-0", className)}
      fill="none"
    >
      <path
        d="M4 22.5Q20 4.5 36 22.5Q20 40.5 4 22.5Z"
        stroke="#ACEDC6"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="22.5" r="5.5" fill="currentColor" />
      <circle cx="20" cy="22.5" r="2.1" fill="#003332" />
      <path
        d="M20 3.5v4.5M11.5 6l2.2 3.6M28.5 6l-2.2 3.6"
        stroke="#FF894A"
        strokeLinecap="round"
        strokeWidth="2.8"
      />
    </svg>
  );
}

/**
 * Signature Trinetra verification seal: three connected observation checkpoints
 * resolving into a verified mark. Only rendered on server-verified resolutions.
 */
export function VerifiedSeal({ animate = true, className }: { animate?: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 56 56"
      className={cn("size-12 shrink-0", className)}
      fill="none"
    >
      <rect width="56" height="56" rx="12" fill="#EDF9F2" stroke="#ACEDC6" strokeWidth="1.5" />
      {/* Three connected checkpoints across the top arc */}
      <path d="M16 15.5h24" stroke="#ACEDC6" strokeWidth="1.5" strokeLinecap="round" />
      <circle
        cx="16"
        cy="15.5"
        r="2.5"
        fill="#006B5C"
        className={animate ? "animate-verify-dot-1" : undefined}
      />
      <circle
        cx="28"
        cy="15.5"
        r="2.5"
        fill="#006B5C"
        className={animate ? "animate-verify-dot-2" : undefined}
      />
      <circle
        cx="40"
        cy="15.5"
        r="2.5"
        fill="#006B5C"
        className={animate ? "animate-verify-dot-3" : undefined}
      />
      {/* Verified eye-arch checkmark */}
      <circle cx="28" cy="34" r="11" fill="#006B5C" />
      <path
        d="M22.8 34.2l3.4 3.4 7-7.2"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animate ? "animate-verify-check" : undefined}
      />
    </svg>
  );
}
