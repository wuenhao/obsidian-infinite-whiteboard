const pending: Promise<void>[] = [];

export function test(name: string, run: () => void | Promise<void>): void {
  const result = run();
  if (result instanceof Promise) {
    pending.push(result.then(() => { console.log(`✓ ${name}`); }));
  } else {
    console.log(`✓ ${name}`);
  }
}

export async function completeTests(): Promise<void> {
  await Promise.all(pending);
}
