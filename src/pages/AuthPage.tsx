import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Shield,
  UserCheck,
  Users,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { SyntheticDemoNotice } from '../components/StatusIndicator';
import { useOfferTrust } from '../hooks/useOfferTrustStore';
import type { UserRole } from '../types';

const ROLES: {
  id: UserRole;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'candidate',
    label: 'Candidate',
    desc: 'Vault offers & control salary privacy',
    icon: UserCheck,
  },
  {
    id: 'hr',
    label: 'HR',
    desc: 'Verify candidate offers & request access',
    icon: Users,
  },
  {
    id: 'company',
    label: 'Company',
    desc: 'Issue signed offers & manage proofs',
    icon: Building2,
  },
  {
    id: 'admin',
    label: 'Administrator',
    desc: 'Investigate fraud & govern platform',
    icon: Shield,
  },
];

interface FormErrors {
  name?: string;
  email?: string;
  organization?: string;
  password?: string;
  confirmPassword?: string;
}

export const AuthPage: React.FC = () => {
  const {
    authMode,
    setAuthMode,
    setCurrentView,
    loginWithCredentials,
    registerAccount,
    requestPasswordReset,
    resendVerification,
    loginAsDemoRole,
    authError,
    authNotice,
    clearAuthError,
    clearAuthNotice,
  } = useOfferTrust();

  const [selectedRole, setSelectedRole] = useState<UserRole>('candidate');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const visibleRoles =
    authMode === 'register' ? ROLES.filter((r) => r.id !== 'admin') : ROLES;

  const validate = (): boolean => {
    const nextErrors: FormErrors = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (authMode === 'register' && name.trim().length < 2) {
      nextErrors.name = 'Please enter your full name (at least 2 characters).';
    }

    if (!emailRegex.test(email.trim())) {
      nextErrors.email = 'Please enter a valid work or personal email address.';
    }

    if (
      authMode === 'register' &&
      (selectedRole === 'hr' || selectedRole === 'company') &&
      organization.trim().length < 2
    ) {
      nextErrors.organization = 'Organization name is required for HR and Company accounts.';
    }

    if (password.length < 8 || !/\d/.test(password)) {
      nextErrors.password = 'Password must be at least 8 characters and include at least 1 number.';
    }

    if (authMode === 'register' && password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    clearAuthNotice();

    if (resetMode) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setErrors({ email: 'Please enter a valid email address to reset your password.' });
        return;
      }
      setErrors({});
      setSubmitting(true);
      try {
        await requestPasswordReset(email.trim());
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!validate()) return;

    setSubmitting(true);
    try {
      if (authMode === 'login') {
        await loginWithCredentials(email.trim(), selectedRole, password);
      } else {
        const safeRole: UserRole = selectedRole === 'admin' ? 'candidate' : selectedRole;
        await registerAccount({
          name: name.trim(),
          email: email.trim(),
          organization: organization.trim(),
          role: safeRole,
          password,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (mode: 'login' | 'register') => {
    clearAuthError();
    clearAuthNotice();
    setResetMode(false);
    setAuthMode(mode);
    if (mode === 'register' && selectedRole === 'admin') {
      setSelectedRole('candidate');
    }
    setErrors({});
  };

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14 bg-nexus-grid">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Context & Quick Demo Access */}
          <div className="lg:col-span-5 space-y-6">
            <button
              type="button"
              onClick={() => setCurrentView('landing')}
              className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-cyan-300 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Landing Page</span>
            </button>

            <div className="space-y-3">
              <h1 className="font-display text-3xl font-bold text-white text-balance">
                {authMode === 'login'
                  ? 'Sign in to OFFERTRUST NEXUS'
                  : 'Create your OFFERTRUST NEXUS account'}
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Select your operational role to access cryptographic offer issuance, verification,
                candidate privacy controls, or platform governance.
              </p>
            </div>

            <SyntheticDemoNotice label="Frontend Demo Auth — Form validation is active. You may register a temporary session or use one-click demo access below." />

            <div className="p-5 rounded-xl bg-[#0C1529] border border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-slate-200">
                One-Click Synthetic Demo Personas
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {ROLES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => loginAsDemoRole(r.id)}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-left transition-colors"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Demo {r.label} Dashboard
                      </div>
                      <div className="text-[11px] text-slate-400">{r.desc}</div>
                    </div>
                    <span className="text-xs font-medium text-cyan-400 shrink-0 ml-2">Enter</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Form Card */}
          <div className="lg:col-span-7 p-6 sm:p-8 rounded-xl bg-[#0C1529] border border-slate-800 space-y-6">
            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#060B18] border border-slate-800">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2.5 text-sm font-semibold rounded-md transition-colors ${
                  authMode === 'login'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2.5 text-sm font-semibold rounded-md transition-colors ${
                  authMode === 'register'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Role Selection */}
              {!resetMode && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-200">
                      Select Role
                    </label>
                    {authMode === 'register' && (
                      <span className="text-[11px] text-slate-400">
                        Admin privileges cannot be self-assigned
                      </span>
                    )}
                  </div>
                  <div
                    className={`grid grid-cols-2 ${
                      visibleRoles.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
                    } gap-2.5`}
                  >
                    {visibleRoles.map((role) => {
                      const Icon = role.icon;
                      const active = selectedRole === role.id;
                      return (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() => setSelectedRole(role.id)}
                          className={`p-3 rounded-lg border text-left transition-colors flex flex-col gap-1.5 ${
                            active
                              ? 'bg-cyan-500/15 border-cyan-400 text-white'
                              : 'bg-[#060B18] border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 ${active ? 'text-cyan-400' : 'text-slate-400'}`}
                          />
                          <span className="text-xs font-semibold">{role.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {authMode === 'register' && !resetMode && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-200">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Mehta"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                  {errors.name && <p className="text-xs text-rose-400">{errors.name}</p>}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-200">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.demo"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                />
                {errors.email && <p className="text-xs text-rose-400">{errors.email}</p>}
              </div>

              {authMode === 'register' && (selectedRole === 'hr' || selectedRole === 'company') && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-org" className="block text-xs font-medium text-slate-200">
                    Organization Name
                  </label>
                  <input
                    id="auth-org"
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="e.g. Northstar Cloud Systems (Demo)"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                  {errors.organization && (
                    <p className="text-xs text-rose-400">{errors.organization}</p>
                  )}
                </div>
              )}

              {!resetMode && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-200">
                      Password
                    </label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          clearAuthError();
                          clearAuthNotice();
                          setErrors({});
                          setResetMode(true);
                        }}
                        className="text-xs text-cyan-400 hover:text-cyan-300 transition-colors"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters with 1 number"
                      className="w-full pl-3.5 pr-11 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && <p className="text-xs text-rose-400">{errors.password}</p>}
                </div>
              )}

              {authMode === 'register' && !resetMode && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full pl-3.5 pr-11 py-2.5 rounded-lg bg-[#060B18] border border-slate-700 focus:border-cyan-400 focus:outline-none text-sm text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {errors.confirmPassword && (
                    <p className="text-xs text-rose-400">{errors.confirmPassword}</p>
                  )}
                </div>
              )}

              {authError && (
                <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/40 text-xs text-rose-300">
                  {authError}
                </div>
              )}

              {authNotice && (
                <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-xs text-emerald-300 space-y-2">
                  <div>{authNotice}</div>
                  {email.trim().includes('@') && (
                    <button
                      type="button"
                      onClick={() => resendVerification(email.trim())}
                      className="text-cyan-300 hover:underline font-medium"
                    >
                      Resend verification email
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {resetMode
                      ? 'Send Password Reset Instructions'
                      : authMode === 'login'
                      ? `Sign In as ${ROLES.find((r) => r.id === selectedRole)?.label}`
                      : `Register ${visibleRoles.find((r) => r.id === selectedRole)?.label ?? 'Candidate'} Account`}
                  </span>
                </button>

                {resetMode && (
                  <button
                    type="button"
                    onClick={() => setResetMode(false)}
                    className="w-full py-2 text-xs text-slate-400 hover:text-slate-200 transition-colors"
                  >
                    Return to Sign In
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
