import crypto from 'node:crypto';
import { hashSecret, store } from '../store/memoryStore.js';
import type { GpsRejectionReason, LocationUpdate } from '../types/domain.js';
import { ForbiddenError, UnauthorizedError, UnprocessableEntityError } from '../utils/errors.js';
import { clearMissingUpdateAlert } from './missingUpdateMonitor.js';

export interface GpsIngestPayload {
  deviceId?: unknown;
  lat?: unknown;
  lon?: unknown;
  speed?: unknown;
  heading?: unknown;
  deviceTs?: unknown;
  battery?: unknown;
  token?: unknown;
}

export interface GpsIngestResult {
  accepted: boolean;
  duplicate?: boolean;
  flagged?: 'NULL_ISLAND' | 'JUMP';
  vehicleId: string;
}

/** Haversine distance in kilometers */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function logRejection(
  reasonCode: GpsRejectionReason,
  rawPayload: unknown,
  deviceUid: string | null = null,
  vehicleId: string | null = null
): void {
  store.gpsRejectionLogs.unshift({
    id: crypto.randomUUID(),
    deviceUid,
    vehicleId,
    reasonCode,
    rawPayload,
    createdAt: new Date().toISOString(),
  });
}

export function processGpsUpdate(payload: GpsIngestPayload, headerToken?: string): GpsIngestResult {
  const token = headerToken ?? (typeof payload.token === 'string' ? payload.token : undefined);
  const deviceUid = typeof payload.deviceId === 'string' ? payload.deviceId : null;

  // 1. Device authentication
  if (!token) {
    logRejection('AUTH', payload, deviceUid);
    throw new UnauthorizedError('Missing device authentication token', 'AUTH');
  }

  if (!deviceUid) {
    logRejection('SCHEMA', payload, null);
    throw new UnprocessableEntityError('Missing deviceId', 'SCHEMA');
  }

  const device = store.gpsDevices.find((d) => d.deviceUid === deviceUid);
  if (!device || device.status !== 'active' || device.tokenHash !== hashSecret(token)) {
    logRejection('AUTH', payload, deviceUid);
    throw new ForbiddenError('Unknown, unbound, or unauthorized GPS device', 'AUTH');
  }

  const vehicle = store.vehicles.find((v) => v.deviceId === device.id);
  if (!vehicle) {
    logRejection('AUTH', payload, deviceUid);
    throw new ForbiddenError('GPS device is not bound to any vehicle', 'AUTH');
  }

  // 2. Schema check
  const { lat, lon, speed, heading, deviceTs } = payload;
  if (
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    typeof lon !== 'number' ||
    !Number.isFinite(lon) ||
    typeof speed !== 'number' ||
    !Number.isFinite(speed) ||
    speed < 0 ||
    typeof heading !== 'number' ||
    !Number.isFinite(heading) ||
    heading < 0 ||
    heading > 360 ||
    typeof deviceTs !== 'string'
  ) {
    logRejection('SCHEMA', payload, deviceUid, vehicle.id);
    throw new UnprocessableEntityError('Invalid or missing numeric GPS fields', 'SCHEMA');
  }

  const parsedTs = new Date(deviceTs);
  if (Number.isNaN(parsedTs.getTime())) {
    logRejection('SCHEMA', payload, deviceUid, vehicle.id);
    throw new UnprocessableEntityError('Malformed deviceTs timestamp', 'SCHEMA');
  }

  // 3. Range check
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    logRejection('RANGE', payload, deviceUid, vehicle.id);
    throw new UnprocessableEntityError('Coordinates out of valid range', 'RANGE');
  }

  // 4. Timestamp check (not > 5 min future, not > 24 h past)
  const nowMs = Date.now();
  const tsMs = parsedTs.getTime();
  if (tsMs > nowMs + 5 * 60 * 1000 || tsMs < nowMs - 24 * 60 * 60 * 1000) {
    logRejection('TIMESTAMP', payload, deviceUid, vehicle.id);
    throw new UnprocessableEntityError('Timestamp outside allowed window', 'TIMESTAMP');
  }

  // 6. Duplicate check on (vehicleId, deviceTs)
  const isoTs = parsedTs.toISOString();
  const existingDup = store.locationUpdates.find(
    (u) => u.vehicleId === vehicle.id && u.deviceTs === isoTs
  );
  if (existingDup) {
    return { accepted: true, duplicate: true, vehicleId: vehicle.id };
  }

  // Null island (0, 0) flagged suspicious and excluded from map
  if (lat === 0 && lon === 0) {
    logRejection('RANGE', payload, deviceUid, vehicle.id);
    store.locationUpdates.push({
      vehicleId: vehicle.id,
      deviceTs: isoTs,
      receivedTs: new Date(nowMs).toISOString(),
      lat,
      lon,
      speed,
      heading,
      validFlag: false,
    });
    return { accepted: true, flagged: 'NULL_ISLAND', vehicleId: vehicle.id };
  }

  // 5. Jump check (> 200 km/h implied speed from last valid point)
  const prev = store.latestPositions.get(vehicle.id);
  if (prev) {
    const dtHours = Math.abs(tsMs - new Date(prev.deviceTs).getTime()) / 3_600_000;
    if (dtHours > 0) {
      const distKm = haversineKm(prev.lat, prev.lon, lat, lon);
      const impliedSpeed = distKm / dtHours;
      if (impliedSpeed > 200) {
        logRejection('JUMP', payload, deviceUid, vehicle.id);
        store.locationUpdates.push({
          vehicleId: vehicle.id,
          deviceTs: isoTs,
          receivedTs: new Date(nowMs).toISOString(),
          lat,
          lon,
          speed,
          heading,
          validFlag: false,
        });
        return { accepted: true, flagged: 'JUMP', vehicleId: vehicle.id };
      }
    }
  }

  // Persist valid update
  const receivedIso = new Date(nowMs).toISOString();
  const update: LocationUpdate = {
    vehicleId: vehicle.id,
    deviceTs: isoTs,
    receivedTs: receivedIso,
    lat,
    lon,
    speed,
    heading,
    validFlag: true,
  };
  store.locationUpdates.push(update);

  // Update device metadata
  device.lastSeenAt = receivedIso;
  if (typeof payload.battery === 'number' && payload.battery >= 0 && payload.battery <= 100) {
    device.battery = payload.battery;
  }

  // Update latest-position cache only if deviceTs is newer than cached
  const shouldUpdateCache = !prev || tsMs >= new Date(prev.deviceTs).getTime();
  if (shouldUpdateCache) {
    if (prev && tsMs > new Date(prev.deviceTs).getTime()) {
      const movedKm = haversineKm(prev.lat, prev.lon, lat, lon);
      if (movedKm > 0.005) {
        vehicle.odometerKm = Number((vehicle.odometerKm + movedKm).toFixed(2));
      }
    }
    store.latestPositions.set(vehicle.id, {
      vehicleId: vehicle.id,
      cityId: vehicle.cityId,
      plate: vehicle.plate,
      lat,
      lon,
      speed,
      heading,
      deviceTs: isoTs,
      receivedTs: receivedIso,
      status: vehicle.status === 'maintenance' ? 'maintenance' : speed > 1 ? 'moving' : 'idle',
    });
  }

  // Auto-clear missing-update alert if any active
  clearMissingUpdateAlert(vehicle.id);

  return { accepted: true, vehicleId: vehicle.id };
}
