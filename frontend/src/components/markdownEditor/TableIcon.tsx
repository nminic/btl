/** A table: a frame with a head and its cells. Drawn like the icons of `app/icons.tsx` and kept here,
 *  because that file is downloaded by every visitor and only this editor has a table to make. */
export function TableIcon({ className }: { className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 5h16v14H4zM4 10h16M4 14.5h16M12 10v9" />
    </svg>
  )
}
