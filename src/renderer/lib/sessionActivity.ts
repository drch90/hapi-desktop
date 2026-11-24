/** Display activity is independent of the native runtime's steering capability. */
export function hasForegroundWork(session?: {
  active: boolean
  thinking: boolean
  derivedToolWork?: boolean
}): boolean {
  return session?.active === true && (session.thinking || session.derivedToolWork === true)
}
