import {
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";

export function normalizeWriterPhone(phone: string, country?: string) {
  if (!phone.trim()) return { phone: null, country: null };
  const region = country && isSupportedCountry(country) ? country : undefined;
  if (country && !region) return null;
  const parsed = parsePhoneNumberFromString(phone.trim(), {
    defaultCountry: region,
    extract: false,
  });
  if (!parsed || !parsed.isPossible() || parsed.ext) return null;
  if (region && parsed.countryCallingCode !== getCountryCallingCode(region))
    return null;
  return { phone: parsed.number, country: region ?? parsed.country ?? null };
}
