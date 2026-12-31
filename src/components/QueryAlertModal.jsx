"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import AlertModal from "./AlertModal";

export default function QueryAlertModal({
  errorMessage = "",
  successMessage = "",
  clearHref = "",
}) {
  const router = useRouter();
  const [dismissedKey, setDismissedKey] = useState("");

  const activeMessage = errorMessage || successMessage || "";
  const activeVariant = errorMessage ? "error" : "success";
  const currentKey = `${activeVariant}:${activeMessage}`;
  const isOpen = Boolean(activeMessage && dismissedKey !== currentKey);

  function handleClose() {
    setDismissedKey(currentKey);
    if (clearHref) {
      router.replace(clearHref, { scroll: false });
    }
  }

  return (
    <AlertModal
      open={isOpen}
      variant={activeVariant}
      title={activeVariant === "error" ? "Unable to Save Changes" : "Saved Successfully"}
      message={activeMessage}
      onClose={handleClose}
    />
  );
}
