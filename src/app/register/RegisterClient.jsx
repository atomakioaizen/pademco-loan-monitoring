"use client";

import { useState, useTransition } from "react";
import { registerAction } from "./actions";
import Link from "next/link";
import AlertModal from "@/components/AlertModal";

const PALAWAN_OFFICES = [
  "PENRO Palawan",
  "CENRO Coron",
  "CENRO Brookes Point",
  "CENRO Puerto Princesa",
  "CENRO Quezon",
  "CENRO Roxas",
  "CENRO Taytay",
];

export default function RegisterClient() {
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [showOptional, setShowOptional] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (event) => {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.target);

    const name = String(formData.get("name") || "").trim();
    const officeName = String(formData.get("officeName") || "").trim();
    const position = String(formData.get("position") || "").trim();
    const contactNumber = String(formData.get("contactNumber") || "").trim();
    const birthDate = String(formData.get("birthDate") || "").trim();
    const username = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    if (!name || !officeName || !position || !contactNumber || !birthDate || !username || !password || !confirmPassword) {
      setError("Please fill in all required registration fields marked with *.");
      return;
    }
    if (password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    startTransition(async () => {
      const result = await registerAction(null, formData);
      if (result && result.error) {
        setError(result.error);
      } else if (result && result.success) {
        setSuccess(true);
      }
    });
  };

  if (success) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
        <div className="w-full max-w-md bg-white px-8 py-10 shadow-sm rounded-2xl border border-slate-200 text-center space-y-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
            <svg className="h-7 w-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">Registration Submitted</h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your member account request has been received and is now{" "}
              <strong className="text-slate-900">Pending Administrator Approval</strong>.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600 leading-relaxed text-left">
            For account security, the PADEMCO Administrator will verify your employment details before activating your portal access.
          </div>
          <Link
            href="/login"
            className="inline-flex w-full justify-center rounded-xl bg-primary hover:bg-primary-hover px-4 py-3 text-sm font-semibold text-white transition-colors"
          >
            Return to Sign In
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6 lg:px-8 flex flex-col justify-center">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        {/* Institutional Header (Matches Login Page Palette) */}
        <div className="text-center space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            PADEMCO Multi-Purpose Cooperative
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Member Account Registration
          </h1>
          <p className="text-sm text-slate-500">
            Complete the required information below to request portal access.
          </p>
        </div>

        {/* Clean High-Contrast Registration Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="h-1.5 w-full bg-primary" />

          <form onSubmit={handleSubmit} noValidate className="p-6 sm:p-8 space-y-7">
            {/* Section 1: Personal & Employment Details (Required First) */}
            <section className="space-y-4">
              <div className="border-b border-slate-100 pb-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  1. Member &amp; Employment Information
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name (Last Name, First Name Middle Name) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="name"
                    name="name"
                    type="text"
                    required
                    autoComplete="off"
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                    placeholder="Dela Cruz, Juan Santos"
                  />
                </div>

                <div>
                  <label htmlFor="officeName" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    DENR Office / Station <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="officeName"
                    name="officeName"
                    required
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                  >
                    <option value="">Select office</option>
                    {PALAWAN_OFFICES.map((office) => (
                      <option key={office} value={office}>
                        {office}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="position" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Position / Designation <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="position"
                    name="position"
                    type="text"
                    required
                    autoComplete="off"
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                    placeholder="Administrative Officer"
                  />
                </div>

                <div>
                  <label htmlFor="contactNumber" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Mobile Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="contactNumber"
                    name="contactNumber"
                    type="text"
                    required
                    autoComplete="off"
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                    placeholder="09171234567"
                  />
                </div>

                <div>
                  <label htmlFor="birthDate" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Date of Birth <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="birthDate"
                    name="birthDate"
                    type="date"
                    required
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                  />
                </div>
              </div>
            </section>

            {/* Section 2: Portal Login Credentials */}
            <section className="space-y-4">
              <div className="border-b border-slate-100 pb-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Portal Login Credentials
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="username"
                    name="username"
                    type="text"
                    required
                    autoComplete="off"
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                    placeholder="Enter desired username"
                  />
                </div>

                <div>
                  <label htmlFor="password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    required
                    autoComplete="new-password"
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                    placeholder="Enter password"
                  />
                </div>

                <div>
                  <label htmlFor="confirmPassword" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Confirm Password <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    required
                    autoComplete="new-password"
                    disabled={isPending}
                    className="block w-full h-11 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                    placeholder="Re-enter password"
                  />
                </div>
              </div>
            </section>

            {/* Section 3: Collapsible Optional Profile Fields (Keeps form clean & uncluttered) */}
            <section className="rounded-xl border border-slate-200 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowOptional((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                <span>Additional Information (Optional — Employee ID, Email, Government ID)</span>
                <span className="text-slate-500">{showOptional ? "Hide" : "Add"}</span>
              </button>

              {showOptional && (
                <div className="px-4 pb-4 pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="employeeId" className="block text-xs font-semibold text-slate-700 mb-1">
                      Employee ID
                    </label>
                    <input
                      id="employeeId"
                      name="employeeId"
                      type="text"
                      autoComplete="off"
                      disabled={isPending}
                      className="block w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-primary focus:outline-none"
                      placeholder="Leave blank if auto-assigned"
                    />
                  </div>

                  <div>
                    <label htmlFor="gender" className="block text-xs font-semibold text-slate-700 mb-1">
                      Gender
                    </label>
                    <select
                      id="gender"
                      name="gender"
                      disabled={isPending}
                      className="block w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-primary focus:outline-none"
                    >
                      <option value="">Select gender</option>
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="email" className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="off"
                      disabled={isPending}
                      className="block w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none"
                      placeholder="name@denr.gov.ph"
                    />
                  </div>

                  <div>
                    <label htmlFor="govIdType" className="block text-xs font-semibold text-slate-700 mb-1">
                      Government ID Type
                    </label>
                    <input
                      id="govIdType"
                      name="govIdType"
                      type="text"
                      autoComplete="off"
                      disabled={isPending}
                      className="block w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none"
                      placeholder="UMID, GSIS, PRC, Driver's License"
                    />
                  </div>

                  <div>
                    <label htmlFor="govIdNumber" className="block text-xs font-semibold text-slate-700 mb-1">
                      Government ID Number
                    </label>
                    <input
                      id="govIdNumber"
                      name="govIdNumber"
                      type="text"
                      autoComplete="off"
                      disabled={isPending}
                      className="block w-full h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-primary focus:outline-none"
                      placeholder="ID number"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Approval Policy Note & Submit Actions */}
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500 leading-relaxed">
                <strong className="text-slate-700">Account Verification:</strong> Submitted registrations are reviewed and approved by the PADEMCO Administrator before portal access is enabled.
              </p>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center h-11 px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors"
                >
                  Back to Sign In
                </Link>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-primary hover:bg-primary-hover text-sm font-semibold text-white shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isPending ? "Submitting..." : "Submit Registration"}
                </button>
              </div>
            </div>
          </form>
        </div>

        <p className="text-center text-xs text-slate-400">
          &copy; {new Date().getFullYear()} Palawan DENR Employees&apos; Multi-Purpose Cooperative (PADEMCO)
        </p>
      </div>

      <AlertModal
        open={Boolean(error)}
        variant="error"
        title="Registration Notice"
        message={error}
        onClose={() => setError(null)}
      />
    </main>
  );
}
