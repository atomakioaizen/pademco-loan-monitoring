"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import AlertModal from "@/components/AlertModal";

function getRoleBadgeClass(role) {
  switch (role) {
    case "ADMIN":
      return "bg-purple-100 text-purple-800 border-purple-200";
    case "CASHIER":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "AGENT":
      return "bg-indigo-100 text-indigo-800 border-indigo-200";
    case "BOOKKEEPER":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "MANAGER":
      return "bg-blue-100 text-blue-800 border-blue-200";
    default:
      return "bg-slate-100 text-slate-800 border-slate-200";
  }
}

export default function EditStaffUserModal({ editUser, updateStaffUserAction }) {
  const router = useRouter();
  const [name, setName] = useState(editUser.name || "");
  const [username, setUsername] = useState(editUser.username || "");
  const [wantResetPassword, setWantResetPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleClose() {
    router.push("/settings");
  }

  function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const trimmedName = name.trim();
    const trimmedUsername = username.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError("Display Name must be at least 2 characters.");
      return;
    }
    if (trimmedUsername.length < 3) {
      setError("Username must be at least 3 characters.");
      return;
    }
    if (wantResetPassword) {
      if (newPassword.length < 4) {
        setError("New password must be at least 4 characters.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setError("New password and confirmation do not match.");
        return;
      }
    }

    const fd = new FormData();
    fd.set("id", editUser.id);
    fd.set("name", trimmedName);
    fd.set("username", trimmedUsername);
    if (wantResetPassword && newPassword) {
      fd.set("newPassword", newPassword);
    }

    startTransition(async () => {
      try {
        const res = await updateStaffUserAction(fd);
        if (res?.error) {
          setError(res.error);
          return;
        }
        router.push(`/settings?success=${encodeURIComponent(`Account "${trimmedUsername}" updated successfully.`)}`);
        router.refresh();
      } catch {
        setError("Failed to update user account. Please try again.");
      }
    });
  }

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0" onClick={() => !isPending && handleClose()} />
      <div className="relative z-10 bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-200 overflow-hidden animate-fadeIn max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-slate-900">Edit Staff Account</h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <span className="font-mono font-semibold text-slate-700">{editUser.username}</span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${getRoleBadgeClass(
                  editUser.role
                )}`}
              >
                {editUser.role}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={handleClose}
            aria-label="Close"
            className="h-8 w-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 whitespace-nowrap" htmlFor="edit-staff-name">
                Display Name
              </label>
              <input
                id="edit-staff-name"
                type="text"
                required
                minLength={2}
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isPending}
                className="w-full h-10 border border-slate-300 rounded-xl px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                placeholder="Full display name"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 whitespace-nowrap" htmlFor="edit-staff-username">
                Login Username
              </label>
              <input
                id="edit-staff-username"
                type="text"
                required
                minLength={3}
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isPending}
                className="w-full h-10 border border-slate-300 rounded-xl px-3.5 text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                placeholder="e.g. cashier01"
              />
            </div>
          </div>

          {/* Explicit Opt-In Password Reset */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={wantResetPassword}
                onChange={(e) => {
                  setWantResetPassword(e.target.checked);
                  if (!e.target.checked) {
                    setNewPassword("");
                    setConfirmPassword("");
                  }
                }}
                disabled={isPending}
                className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary/20 cursor-pointer"
              />
              <span className="text-xs font-semibold text-slate-700">
                Reset / Change Password for this account
              </span>
            </label>

            {wantResetPassword && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500">New Login Password</span>
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    {showPw ? "Hide" : "Show"}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={isPending}
                    placeholder="New password (min. 4 characters)"
                    className="w-full h-10 border border-slate-300 bg-white rounded-xl px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                  <input
                    type={showPw ? "text" : "password"}
                    required
                    minLength={4}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={isPending}
                    placeholder="Confirm new password"
                    className="w-full h-10 border border-slate-300 bg-white rounded-xl px-3.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={isPending}
              onClick={handleClose}
              className="h-10 px-5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="h-10 px-6 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            >
              {isPending ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>

      <AlertModal
        open={Boolean(error)}
        variant="error"
        title="Unable to Update Staff Account"
        message={error}
        onClose={() => setError("")}
      />
    </div>
  );
}
