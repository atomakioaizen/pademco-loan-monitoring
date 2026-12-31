"use client";

import React, { useState, useTransition } from "react";
import AlertModal from "./AlertModal";

export default function SimpleAddForm({
  title,
  description,
  fieldLabel,
  placeholder,
  submitLabel,
  successMessage,
  action,
}) {
  const [value, setValue] = useState("");
  const [alertState, setAlertState] = useState({ open: false, variant: "info", title: "", message: "" });
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setAlertState({
        open: true,
        variant: "error",
        title: "Required Field",
        message: `Please enter a valid ${fieldLabel.toLowerCase()}.`,
      });
      return;
    }

    const fd = new FormData();
    fd.set("name", trimmed);

    startTransition(async () => {
      try {
        const res = await action(fd);
        if (res?.error) {
          setAlertState({
            open: true,
            variant: "error",
            title: "Unable to Save",
            message: res.error,
          });
          return;
        }
        setValue("");
        setAlertState({
          open: true,
          variant: "success",
          title: "Saved Successfully",
          message: successMessage || `"${trimmed}" has been added.`,
        });
      } catch {
        setAlertState({
          open: true,
          variant: "error",
          title: "Action Failed",
          message: "An unexpected error occurred. Please try again.",
        });
      }
    });
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 self-start space-y-6">
      <div>
        <h3 className="text-lg font-black text-slate-800">{title}</h3>
        <p className="text-xs text-slate-400 mt-1">{description}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="simple-add-name" className="block text-sm font-semibold text-slate-700">
            {fieldLabel}
          </label>
          <input
            type="text"
            name="name"
            id="simple-add-name"
            required
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={isPending}
            placeholder={placeholder}
            className="mt-1 block w-full rounded-xl border border-slate-300 px-4 py-2.5 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 text-slate-900 text-sm transition-all disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-semibold shadow-md transition-all hover:shadow-lg cursor-pointer"
        >
          {isPending ? "Saving..." : submitLabel}
        </button>
      </form>

      <AlertModal
        open={alertState.open}
        variant={alertState.variant}
        title={alertState.title}
        message={alertState.message}
        onClose={() => setAlertState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
