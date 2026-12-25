// React's act() for the ported tests: does `action`, then lets what it set going finish (the promises it started and
// Angular's zoneless scheduler, which draws on a macrotask). Always awaited: unlike React's, Angular draws later.
const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function act(action?: () => unknown): Promise<void> {
  await action?.();
  for (let i = 0; i < 4; i++) await turn();
}
