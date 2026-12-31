import { db } from "@/lib/db";

/**
 * Saves an immutable JSON snapshot into DeletedRecordSnapshot BEFORE any deletion,
 * archival, or financial reversal so the Developer can recover accidentally deleted records.
 */
export async function saveDeletedSnapshot({
  entityType,
  entityId,
  label,
  payload,
  session,
  reason = null,
}) {
  try {
    await db.deletedRecordSnapshot.create({
      data: {
        entityType: String(entityType || "UNKNOWN"),
        entityId: String(entityId || ""),
        label: String(label || "Deleted Record"),
        payloadJson: JSON.stringify(payload ?? {}),
        deletedBy: session?.name || session?.username || "System",
        deletedRole: session?.role || "SYSTEM",
        reason: reason ? String(reason) : null,
      },
    });
  } catch (err) {
    console.warn("[RecoverySnapshot] Failed to record pre-delete snapshot:", err?.message || err);
  }
}
