import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CookieConsentBanner } from "../components/legal/CookieConsentBanner";
import {
  COOKIE_CONSENT_KEY,
  getCookieConsent,
  openCookiePreferences,
} from "../utils/cookieConsent";
import { RegisterForm } from "../features/auth/RegisterForm";
import { PrivacyPolicyPage } from "../features/legal/PrivacyPolicyPage";
import { TermsPage } from "../features/legal/TermsPage";
import { CookiePolicyPage } from "../features/legal/CookiePolicyPage";
import { RefundPolicyPage } from "../features/legal/RefundPolicyPage";

vi.mock("../features/auth/AuthProvider", () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    authState: "unauthenticated",
    trustedDevice: false,
    setTrustedDevicePreference: vi.fn(),
    bootstrapProfile: vi.fn(),
  }),
}));

describe("CookieConsentBanner & Preferences", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("renders Accept All, Reject All, and Customize without pre-activating non-essential storage", () => {
    render(
      <MemoryRouter>
        <CookieConsentBanner />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Accept All" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject All" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Customize/i })).toBeInTheDocument();
    expect(getCookieConsent()).toBeNull();
  });

  test("Reject All stores essential-only consent and hides banner; openCookiePreferences reopens it", () => {
    render(
      <MemoryRouter>
        <CookieConsentBanner />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Reject All" }));
    const saved = getCookieConsent();
    expect(saved).not.toBeNull();
    expect(saved?.essential).toBe(true);
    expect(saved?.functional).toBe(false);
    expect(saved?.analytics).toBe(false);
    expect(saved?.marketing).toBe(false);
    expect(localStorage.getItem(COOKIE_CONSENT_KEY)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept All" })).not.toBeInTheDocument();

    // Reopen via preference trigger
    fireEvent(window, new CustomEvent("fairtab:open-cookie-preferences"));
    expect(screen.getByRole("button", { name: "Save Preferences" })).toBeInTheDocument();
  });

  test("Customize allows toggling functional storage and saving preferences", () => {
    render(
      <MemoryRouter>
        <CookieConsentBanner />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Customize/i }));
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Save Preferences" }));
    expect(getCookieConsent()?.functional).toBe(true);
    expect(openCookiePreferences).toBeTypeOf("function");
  });
});

describe("Form Consents & Legal Pages", () => {
  test("RegisterForm checkboxes are not pre-selected", () => {
    render(
      <MemoryRouter>
        <RegisterForm />
      </MemoryRouter>
    );

    const rememberCheckbox = screen.getByLabelText(/Remember FairTab data on this device/i);
    const termsCheckbox = screen.getByLabelText(/I agree to the/i);
    expect(rememberCheckbox).not.toBeChecked();
    expect(termsCheckbox).not.toBeChecked();
  });

  test("All 4 legal pages render expected headings and disclosures", () => {
    const { rerender } = render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByText(/Google Firebase/i)).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Intellectual Property/i })).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <CookiePolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: /Cookie & Local Storage Policy/i })).toBeInTheDocument();
    expect(screen.getByText("fairtab:cookie_consent_v1")).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <RefundPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { name: /Refund & Cancellation Policy/i })).toBeInTheDocument();
  });
});
