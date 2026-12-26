/** The whole page goes there, and not a new tab: a telephone loses a tab, and Google brings him back to this one. */
export function leaveForGoogle(address: string): void {
  window.location.assign(address)
}
