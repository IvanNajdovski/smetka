// companies' `country` is stored as an English name ("North Macedonia");
// shown in the page's language through the platform's own country names
// (Intl.DisplayNames), so no list of translations to keep. A name missing
// here is shown as stored; add its ISO code when a new one appears.
const COUNTRY_CODES: Record<string, string> = {
  'North Macedonia': 'MK', Serbia: 'RS', Croatia: 'HR', Slovenia: 'SI', 'Bosnia and Herzegovina': 'BA', Montenegro: 'ME',
  Kosovo: 'XK', Albania: 'AL', Bulgaria: 'BG', Greece: 'GR', Turkey: 'TR', Romania: 'RO', Hungary: 'HU',
  Italy: 'IT', Germany: 'DE', France: 'FR', Spain: 'ES', Portugal: 'PT', Austria: 'AT', Switzerland: 'CH',
  Netherlands: 'NL', Belgium: 'BE', Luxembourg: 'LU', Denmark: 'DK', Sweden: 'SE', Finland: 'FI', Norway: 'NO',
  Ireland: 'IE', 'United Kingdom': 'GB', Poland: 'PL', 'Czech Republic': 'CZ', Slovakia: 'SK', Lithuania: 'LT',
  Latvia: 'LV', Estonia: 'EE', Ukraine: 'UA', Russia: 'RU', Cyprus: 'CY', Israel: 'IL', Tunisia: 'TN',
  'United States': 'US', Canada: 'CA', Mexico: 'MX', Brazil: 'BR', Argentina: 'AR', Bermuda: 'BM',
  China: 'CN', 'Hong Kong': 'HK', Japan: 'JP', 'South Korea': 'KR', Vietnam: 'VN', Thailand: 'TH',
  Indonesia: 'ID', India: 'IN', Australia: 'AU', 'New Zealand': 'NZ',
};

// "Hong Kong SAR China" and the like read badly on a label
const SHORT: Record<string, Record<string, string>> = {
  HK: { mk: 'Хонгконг', en: 'Hong Kong', sq: 'Hong-Kong' },
  US: { mk: 'САД', en: 'United States', sq: 'SHBA' },
};

const displayNames = new Map<string, Intl.DisplayNames>();

export const countryName = (country: string, locale: string): string => {
  const code = COUNTRY_CODES[country];
  if (!code) return country;
  const short = SHORT[code]?.[locale];
  if (short) return short;
  try {
    let names = displayNames.get(locale);
    if (!names) {
      names = new Intl.DisplayNames([locale], { type: 'region' });
      displayNames.set(locale, names);
    }
    return names.of(code) ?? country;
  } catch {
    return country;
  }
};
