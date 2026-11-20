// Ambient declarations for the Vite entry HTML, the Electron preload bridge
// and the opt-in dev harness globals.

interface Window {
  electronAPI?: {
    quit: () => void
    saveDevIssues?: (issues: unknown) => void
  }
  webkitAudioContext?: typeof AudioContext
  __G?: unknown
  __openMap?: (...args: never[]) => void
  __openInventory?: (...args: never[]) => void
  __charPreview?: (...args: never[]) => void
  __startGame?: (...args: never[]) => void
  __dev?: unknown
  __devChat?: unknown
}
