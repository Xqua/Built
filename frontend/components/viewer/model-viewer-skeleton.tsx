export function ModelViewerSkeleton() {
  return (
    <div
      className="relative w-full overflow-hidden rounded-xl bg-paper border border-rule flex flex-col items-center justify-center gap-3"
      style={{ aspectRatio: '16/9' }}
      aria-label="Loading 3D viewer"
    >
      <svg
        className="animate-spin h-8 w-8 text-ink-3"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
        />
      </svg>
      <span className="text-sm text-ink-3 select-none">Loading 3D viewer...</span>
    </div>
  )
}
