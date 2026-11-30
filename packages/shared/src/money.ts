/** Money helpers. Amounts are integer minor units (bigint) plus an ISO-4217 currency code. */

/** Number of minor-unit digits for a currency (2 for USD, 0 for JPY). */
export function currencyExponent(currency: string): number {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

/**
 * Convert a provider decimal amount (for example 1234.56) to minor units.
 * @param value Decimal amount as returned by a provider API.
 * @param currency ISO-4217 code.
 */
export function decimalToMinor(value: number, currency: string): bigint {
  return BigInt(Math.round(value * 10 ** currencyExponent(currency)));
}

/**
 * Format minor units for display. Only use at the UI edge.
 * @param minor Amount in minor units, as bigint or a decimal string from the API.
 */
export function formatMinor(minor: bigint | string, currency: string, locale?: string): string {
  const exponent = currencyExponent(currency);
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(Number(BigInt(minor)) / 10 ** exponent);
}
