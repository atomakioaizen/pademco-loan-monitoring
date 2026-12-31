"use client";

import { useState, useTransition, useEffect } from "react";
import AlertModal from "./AlertModal";

export default function DeleteButton({
  id,
  action,
  label = "Delete",
  className = "text-danger hover:text-danger-dark font-semibold text-xs transition-colors p-1 px-2.5 rounded-lg hover:bg-danger-light cursor-pointer border border-transparent hover:border-danger-light disabled:opacity-50",
}) {
  const [isPending, startTransition] = useTransition();
  const [armed, setArmed] = useState(false);
  const [modalError, setModalError] = useState("");

  // Auto-disarm after 4 seconds if user doesn't confirm
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);

  const handleClick = (e) => {
    e.preventDefault();
    setModalError("");

    if (!armed) {
      setArmed(true);
      return;
    }

    // Second click — execute deletion
    setArmed(false);
    const formData = new FormData();
    formData.append("id", id);

    startTransition(async () => {
      const res = await action(formData);
      if (res && res.error) {
        setModalError(res.error);
      }
    });
  };

  return (
    <>
      <form onSubmit={(e) => e.preventDefault()} className="inline">
        <button
          type="button"
          disabled={isPending}
          onClick={handleClick}
          className={
            armed
              ? "text-white bg-danger border border-danger font-bold text-xs transition-all p-1 px-3 rounded-lg cursor-pointer shadow-sm"
              : className
          }
        >
          {isPending
            ? "Processing..."
            : armed
            ? "Tap Again to Confirm"
            : label}
        </button>
      </form>

      <AlertModal
        open={Boolean(modalError)}
        variant="error"
        title="Unable to Delete"
        message={modalError}
        onClose={() => setModalError("")}
      />
    </>
  );
}
