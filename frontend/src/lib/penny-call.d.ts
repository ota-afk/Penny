// Types for penny-call.js (docs/contracts.md §2), so TypeScript screens can import all five functions.
export function register(identity: string): Promise<boolean>
export function call(identity: string): Promise<void>
export function onIncoming(handler: (caller: { identity: string }) => void): () => void
export function answer(): void
export function hangUp(): void

export function setCallMuted(muted: boolean): void
