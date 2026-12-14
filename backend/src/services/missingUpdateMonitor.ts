import crypto from 'node:crypto';
import { store } from '../store/memoryStore.js';

/**
 * FR-10, SDD §5.3:
 * Checks on-duty vehicles every 10 s.
 * Threshold: 3x current interval -> 30 s (moving) or 180 s (idle).
 * Skips off-duty or maintenance/retired vehicles.
 * Raises 1 alert per outage and clears automatically when updates resume.
 */
export function runMissingUpdateCheck(nowMs = Date.now()): number {
  let raisedCount = 0;

  for (const vehicle of store.vehicles) {
    if (!vehicle.isOnDuty || vehicle.status === 'maintenance' || vehicle.status === 'retired') {
      continue;
    }

    const pos = store.latestPositions.get(vehicle.id);
    if (!pos) continue;

    const lastSeenMs = new Date(pos.receivedTs).getTime();
    const thresholdMs = pos.speed > 1 ? 30_000 : 180_000;

    if (nowMs - lastSeenMs >= thresholdMs) {
      pos.status = 'offline';
      const existingActive = store.alerts.find(
        (a) => a.vehicleId === vehicle.id && a.type === 'MISSING_GPS_UPDATE' && a.clearedAt === null
      );
      if (!existingActive) {
        store.alerts.unshift({
          id: crypto.randomUUID(),
          vehicleId: vehicle.id,
          type: 'MISSING_GPS_UPDATE',
          severity: 'high',
          message: `Vehicle ${vehicle.plate} silent for >= ${thresholdMs / 1000}s`,
          raisedAt: new Date(nowMs).toISOString(),
          clearedAt: null,
          acknowledgedBy: null,
        });
        raisedCount += 1;
      }
    }
  }

  return raisedCount;
}

export function clearMissingUpdateAlert(vehicleId: string): void {
  const nowIso = new Date().toISOString();
  for (const alert of store.alerts) {
    if (alert.vehicleId === vehicleId && alert.type === 'MISSING_GPS_UPDATE' && alert.clearedAt === null) {
      alert.clearedAt = nowIso;
    }
  }
}
