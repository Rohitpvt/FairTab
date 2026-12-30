export const COOKIE_CONSENT_KEY = "fairtab:cookie_consent_v1";
export const OPEN_COOKIE_PREFERENCES_EVENT = "fairtab:open-cookie-preferences";

export interface CookieConsentPreferences {
  essential: true;
  functional: boolean;
  analytics: false;
  marketing: false;
  updatedAt: string;
}

export function getCookieConsent(): CookieConsentPreferences | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    // Backward compatibility with legacy string value
    if (raw === "accepted") {
      return {
        essential: true,
        functional: true,
        analytics: false,
        marketing: false,
        updatedAt: new Date().toISOString(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<CookieConsentPreferences>;
    if (typeof parsed.functional === "boolean") {
      return {
        essential: true,
        functional: parsed.functional,
        analytics: false,
        marketing: false,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCookieConsent(functional: boolean): CookieConsentPreferences {
  const prefs: CookieConsentPreferences = {
    essential: true,
    functional,
    analytics: false,
    marketing: false,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
  return prefs;
}

export function openCookiePreferences(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_COOKIE_PREFERENCES_EVENT));
  }
}
