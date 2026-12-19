export async function health(base: string) {
  const res = await fetch(base + "/health");
  if (!res.ok) throw Error("API unavailable");
  return res.json() as Promise<{ status: string; stage: string }>;
}
