/**
 * Explicit strategy master switches.
 * Only the literal string "true" enables Squeeze Momentum.
 */
export function isSqueezeEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SQUEEZE_ENABLED === 'true';
}
