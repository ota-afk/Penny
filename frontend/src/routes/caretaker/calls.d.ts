declare module '*penny-call.js' {
  export function register(identity: string): Promise<boolean>
  export function call(identity: string): Promise<void>
  export function hangUp(): void
}
