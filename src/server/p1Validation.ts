export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function normalizeNullableText(
  value: unknown,
  fieldName: string,
  maxLength: number,
): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new Error(`${fieldName} phải là chuỗi hoặc null.`);
  }
  const normalized = value.trim();
  if (!normalized) throw new Error(`${fieldName} không được để trống.`);
  if (normalized.length > maxLength) {
    throw new Error(`${fieldName} không được vượt quá ${maxLength} ký tự.`);
  }
  return normalized;
}

export function isProvided(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}
