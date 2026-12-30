"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

function getRoleLabel(role) {
  switch (role) {
    case "ADMIN":
      return "Administrator";
    case "AGENT":
      return "Booking Agent";
    case "CASHIER":
      return "Cashier";
    case "BOOKKEEPER":
      return "Bookkeeper";
    case "MANAGER":
      return "Manager";
    case "VIEWER":
      return "Member";
    default:
      return role || "User";
  }
}

export default function ProfileClient({
  user,
  updateAccountInfoAction,
  changePasswordAction,
}) {
  const router = useRouter();

  // Form 1: Account Information (completely isolated from password inputs to prevent browser autofill clashes)
  const [name, setName] = useState(user.name || "");
  const [username, setUsername] = useState(user.username || "");
  const [infoError, setInfoError] = useState("");
  const [infoSuccess, setInfoSuccess] = useState("");
  const [isSavingInfo, startInfoTransition] = useTransition();

  // Form 2: Change Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");
  const [isSavingPw, startPwTransition] = useTransition();

  function handleSaveAccountInfo(e) {
    e.preventDefault();
    setInfoError("");
    setInfoSuccess("");

    const trimmedName = name.trim();
    const trimmedUsername = username.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setInfoError("Display Name must be at least 2 characters.");
      return;
    }
    if (trimmedUsername.length < 3) {
      setInfoError("Username must be at least 3 characters.");
      return;
    }

    const fd = new FormData();
    fd.set("name", trimmedName);
    fd.set("username", trimmedUsername);

    startInfoTransition(async () => {
      try {
        const res = await updateAccountInfoAction(fd);
        if (res?.error) {
          setInfoError(res.error);
          return;
        }
        if (res?.user) {
          setName(res.user.name);
          setUsername(res.user.username);
        }
        setInfoSuccess("Account details updated successfully.");
        router.refresh();
      } catch {
        setInfoError("Failed to update account details. Please try again.");
      }
    });
  }

  function handleChangePassword(e) {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");

    if (!currentPassword) {
      setPwError("Please enter your current password.");
      return;
    }
    if (newPassword.length < 4) {
      setPwError("New password must be at least 4 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPwError("New password must be different from your current password.");
      return;
    }

    const fd = new FormData();
    fd.set("currentPassword", currentPassword);
    fd.set("newPassword", newPassword);
    fd.set("confirmPassword", confirmPassword);

    startPwTransition(async () => {
      try {
        const res = await changePasswordAction(fd);
        if (res?.error) {
          setPwError(res.error);
          return;
        }
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPwSuccess("Password updated successfully. Use your new password next time you sign in.");
      } catch {
        setPwError("Failed to update password. Please try again.");
      }
    });
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fadeIn">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Update your display name, login username, or account password.
          </p>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700">
          {getRoleLabel(user.role)}
        </span>
      </div>

      {/* Card 1: Account Information (Name & Username) */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/60">
          <h2 className="text-sm font-bold text-slate-900">Account Information</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Changes apply immediately across your session and navigation sidebar.
          </p>
        </div>

        <form onSubmit={handleSaveAccountInfo} className="p-6 space-y-4">
          {infoError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
              {infoError}
            </div>
          )}
          {infoSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-700">
              {infoSuccess}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-display-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                required
                minLength={2}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isSavingInfo}
                className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="profile-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Login Username
              </label>
              <input
                id="profile-username"
                type="text"
                required
                minLength={3}
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isSavingInfo}
                className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono font-medium text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSavingInfo}
              className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              {isSavingInfo ? "Saving..." : "Save Account Details"}
            </button>
          </div>
        </form>
      </div>

      {/* Card 2: Change Password */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Change Password</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter your current password to set a new login password.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="text-xs font-semibold text-slate-600 hover:text-primary px-2.5 py-1 rounded-lg border border-slate-200 bg-white cursor-pointer shrink-0"
          >
            {showPasswords ? "Hide" : "Show"}
          </button>
        </div>

        <form onSubmit={handleChangePassword} className="p-6 space-y-4">
          {pwError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700">
              {pwError}
            </div>
          )}
          {pwSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-700">
              {pwSuccess}
            </div>
          )}

          <div>
            <label htmlFor="profile-current-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Current Password
            </label>
            <input
              id="profile-current-pw"
              type={showPasswords ? "text" : "password"}
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              disabled={isSavingPw}
              placeholder="Enter current password"
              className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="profile-new-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                New Password
              </label>
              <input
                id="profile-new-pw"
                type={showPasswords ? "text" : "password"}
                required
                minLength={4}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={isSavingPw}
                placeholder="Min. 4 characters"
                className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
              />
            </div>

            <div>
              <label htmlFor="profile-confirm-pw" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm New Password
              </label>
              <input
                id="profile-confirm-pw"
                type={showPasswords ? "text" : "password"}
                required
                minLength={4}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isSavingPw}
                placeholder="Re-enter new password"
                className="block w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSavingPw}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              {isSavingPw ? "Updating Password..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
