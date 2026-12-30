import React from "react";
import { motion } from "framer-motion";
import { BrandLogo } from "../../components/ui/BrandLogo";
import { openCookiePreferences } from "../../utils/cookieConsent";

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle: string;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({ children, title, subtitle }) => {
  return (
    <div className="flex min-h-screen text-text-primary app-background items-center justify-center p-4 pt-[max(env(safe-area-inset-top),24px)] pb-8 selection:bg-accent-gold/25 relative overflow-hidden">
      {/* Background gradients */}
      <div className="absolute top-[10%] left-[10%] w-72 h-72 bg-accent-indigo/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-[10%] right-[10%] w-72 h-72 bg-accent-cyan/10 rounded-full blur-3xl pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-md glass-elevated rounded-2xl p-6 md:p-8 relative z-10"
      >
        <div className="text-center mb-6">
          {/* Logo container */}
          <div className="inline-flex items-center justify-center mb-3">
            <BrandLogo size="xl" className="rounded-xl" />
          </div>
          <h1 className="text-2xl font-medium tracking-[-0.02em] text-text-primary">
            {title}
          </h1>
          <p className="text-xs text-text-secondary mt-1.5 leading-normal">
            {subtitle}
          </p>
        </div>

        {children}

        {/* Legal & Compliance Footer Links */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-text-muted mt-6 pt-4 border-t border-border-color">
          <a href="#/privacy" className="hover:text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent-gold rounded p-0.5">
            Privacy
          </a>
          <span>•</span>
          <a href="#/terms" className="hover:text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent-gold rounded p-0.5">
            Terms
          </a>
          <span>•</span>
          <a href="#/cookies" className="hover:text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent-gold rounded p-0.5">
            Cookies
          </a>
          <span>•</span>
          <a href="#/refund" className="hover:text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent-gold rounded p-0.5">
            Refunds
          </a>
          <span>•</span>
          <button
            type="button"
            onClick={openCookiePreferences}
            className="hover:text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-accent-gold rounded p-0.5 cursor-pointer underline"
          >
            Cookie Preferences
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default AuthLayout;
