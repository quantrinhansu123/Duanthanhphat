export type TemperaturePoint = { temperature: number | null; note: string };

export function validPoints(value: unknown): value is TemperaturePoint[] {
  return Array.isArray(value) && value.length > 0 && value.every(p => p && typeof p.note === "string" && (p.temperature === null || Number.isFinite(p.temperature)));
}

export function pointMean(points?: TemperaturePoint[]) {
  const readings = points?.flatMap(p => p.temperature === null ? [] : [p.temperature]) ?? [];
  return readings.length ? readings.reduce((sum, value) => sum + value, 0) / readings.length : undefined;
}
