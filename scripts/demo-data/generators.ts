export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function randomElement<T>(array: readonly T[]): T {
  return array[Math.floor(Math.random() * array.length)]!;
}

export function randomElements<T>(array: T[], count: number): T[] {
  const shuffled = [...array].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, Math.min(count, array.length));
}

export function shuffleArray<T>(array: T[]): T[] {
  return [...array].sort(() => 0.5 - Math.random());
}

export function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

export function daysFromNow(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

export function randomDateBetween(start: Date, end: Date): Date {
  const startTime = start.getTime();
  const endTime = end.getTime();
  return new Date(startTime + Math.random() * (endTime - startTime));
}

export function randomPastDate(maxDaysAgo: number): Date {
  return randomDateBetween(daysAgo(maxDaysAgo), new Date());
}

export function randomFutureDate(maxDaysAhead: number): Date {
  return randomDateBetween(new Date(), daysFromNow(maxDaysAhead));
}

export function setTimeOnDate(date: Date, hour: number, minute: number = 0): Date {
  const result = new Date(date);
  result.setHours(hour, minute, 0, 0);
  return result;
}

export function randomWorkingHour(): number {
  const hours = [9, 10, 11, 12, 14, 15, 16, 17, 18, 19];
  return randomElement(hours);
}

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function generateInvoiceNumber(index: number): string {
  const year = new Date().getFullYear();
  return `INV-${year}-${String(index + 1).padStart(4, '0')}`;
}

export function generatePaymentReference(index: number): string {
  const year = new Date().getFullYear();
  return `PAY-${year}-${String(index + 1).padStart(4, '0')}`;
}

export function randomPaymentMethod(): string {
  const methods = ['cash', 'card', 'bank_transfer', 'cash', 'card', 'cash'];
  return randomElement(methods);
}

export function randomToothNumber(): number {
  const teeth = [
    11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38,
    41, 42, 43, 44, 45, 46, 47, 48,
  ];
  return randomElement(teeth);
}

export function generateTeethData(toothNumbers: number[]): Record<
  string,
  {
    toothNumber: number;
    status: 'healthy' | 'warning' | 'danger';
    comment?: string | null;
  }
> {
  const result: Record<
    string,
    {
      toothNumber: number;
      status: 'healthy' | 'warning' | 'danger';
      comment?: string | null;
    }
  > = {};

  for (const tooth of toothNumbers) {
    result[String(tooth)] = {
      toothNumber: tooth,
      status: randomElement(['warning', 'danger'] as const),
      comment: null,
    };
  }

  return result;
}

export function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
