import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Cookie, SlidersHorizontal, X } from "lucide-react";
import { Button } from "../ui/Button";
import {
  getCookieConsent,
  saveCookieConsent,
  OPEN_COOKIE_PREFERENCES_EVENT,
} from "../../utils/cookieConsent";

export const CookieConsentBanner: React.FC = () => {
  const [isVisible, setIsVisible] = useState(() => getCookieConsent() === null);
  const [showCustomize, setShowCustomize] = useState(false);
  const [functionalEnabled, setFunctionalEnabled] = useState(() => {
    const existing = getCookieConsent();
    return existing ? existing.functional : false;
  });

  useEffect(() => {
    const handleOpen = () => {
      const existing = getCookieConsent();
      setFunctionalEnabled(existing ? existing.functional : false);
      setShowCustomize(true);
      setIsVisible(true);
    };
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen);
  }, []);

  const handleAcceptAll = () => {
    saveCookieConsent(true);
    setShowCustomize(false);
    setIsVisible(false);
  };

  const handleRejectAll = () => {
    saveCookieConsent(false);
    setShowCustomize(false);
    setIsVisible(false);
  };

  const handleSaveCustom = () => {
    saveCookieConsent(functionalEnabled);
    setShowCustomize(false);
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <aside
      aria-label="Cookie and Local Storage Consent"
      role="region"
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-50 animate-in fade-in slide-in-from-bottom-5 duration-300"
    >
      <div className="glass-elevated border border-border-color/30 bg-surface-primary/95 backdrop-blur-2xl rounded-2xl p-4 sm:p-5 shadow-2xl text-left flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-text-primary font-bold text-xs">
            <div className="p-1.5 rounded-lg bg-accent-cyan/10 text-accent-cyan">
              <Cookie className="h-4 w-4" />
            </div>
            <span>Privacy &amp; Storage Preferences</span>
          </div>
          <button
            type="button"
            onClick={handleRejectAll}
            className="text-text-muted hover:text-text-primary p-1 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
            aria-label="Reject non-essential storage and close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-[11px] text-text-secondary leading-relaxed">
          FairTab uses strictly essential storage (authentication and offline sync) and optional functional storage (theme and notification state). We use zero analytics or advertising trackers.
        </p>

        {showCustomize && (
          <div className="flex flex-col gap-2.5 p-3 rounded-xl bg-surface-secondary/70 border border-border-color/30 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary">Essential Storage</p>
                <p className="text-text-muted">Auth session, consent state &amp; offline ledger outbox.</p>
              </div>
              <span className="text-[10px] font-semibold text-success uppercase">Always Active</span>
            </div>

            <label className="flex items-center justify-between gap-2 pt-2 border-t border-border-color/20 cursor-pointer">
              <div>
                <span className="font-semibold text-text-primary block">Functional Storage</span>
                <span className="text-text-muted block">Theme preference &amp; notification seen timestamps.</span>
              </div>
              <input
                type="checkbox"
                checked={functionalEnabled}
                onChange={(e) => setFunctionalEnabled(e.target.checked)}
                className="w-4 h-4 accent-accent-cyan cursor-pointer shrink-0"
              />
            </label>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-color/20">
              <div>
                <p className="font-semibold text-text-primary">Analytics &amp; Marketing</p>
                <p className="text-text-muted">Not used by FairTab.</p>
              </div>
              <span className="text-[10px] font-semibold text-text-muted uppercase">None</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-color/30">
          <div className="flex gap-2 text-[10px] text-text-muted">
            <Link to="/cookies" className="hover:text-accent-cyan transition-colors underline">
              Cookie Policy
            </Link>
            <span>•</span>
            <Link to="/privacy" className="hover:text-accent-cyan transition-colors underline">
              Privacy Policy
            </Link>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {!showCustomize ? (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowCustomize(true)}
                  className="text-xs py-1.5 px-2.5 h-auto min-h-[32px] flex items-center gap-1"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Customize
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleRejectAll}
                  className="text-xs py-1.5 px-2.5 h-auto min-h-[32px]"
                >
                  Reject All
                </Button>
                <Button
                  size="sm"
                  variant="gradient"
                  onClick={handleAcceptAll}
                  className="text-xs py-1.5 px-3 h-auto min-h-[32px]"
                >
                  Accept All
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleRejectAll}
                  className="text-xs py-1.5 px-2.5 h-auto min-h-[32px]"
                >
                  Reject All
                </Button>
                <Button
                  size="sm"
                  variant="gradient"
                  onClick={handleSaveCustom}
                  className="text-xs py-1.5 px-3 h-auto min-h-[32px]"
                >
                  Save Preferences
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};

export default CookieConsentBanner;
