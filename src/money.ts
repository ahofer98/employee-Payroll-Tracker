export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function roundHours(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function splitInHalf(value: number): [number, number] {
  const cents = Math.round((value + Number.EPSILON) * 100);
  const second = Math.floor(cents / 2);
  return [(cents - second) / 100, second / 100];
}

export function sumMoney(values: number[]): number {
  const cents = values.reduce((sum, n) => sum + Math.round((n + Number.EPSILON) * 100), 0);
  return cents / 100;
}

export function money(n: number): string {
  return roundMoney(n).toFixed(2);
}

export function percentLabel(rate: number): string {
  const pct = Math.round(rate * 1000) / 10;
  return Number.isInteger(pct) ? `${pct.toFixed(0)}%` : `${pct}%`;
}
