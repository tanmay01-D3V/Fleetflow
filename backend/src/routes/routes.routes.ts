import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { haversineKm } from '../services/gpsValidator.js';
import { store } from '../store/memoryStore.js';
import { recordAudit } from '../utils/audit.js';
import { ConflictError, NotFoundError, UnprocessableEntityError, ValidationError } from '../utils/errors.js';

export const routesRouter = Router();

const stopInputSchema = z.object({
  id: z.string().optional(),
  seq: z.number().int().positive(),
  address: z.string().min(2),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  status: z.enum(['pending', 'completed', 'failed']).optional(),
});

const updateRouteSchema = z.object({
  version: z.number().int().positive(),
  stops: z.array(stopInputSchema).min(1),
  roadBlocked: z.boolean().optional(),
});

routesRouter.get(
  '/routes',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher', 'driver'),
  (req, res) => {
    const driverRecord = req.user!.role === 'driver'
      ? store.drivers.find((d) => d.userId === req.user!.id)
      : undefined;

    const routes = store.routes
      .filter((r) => {
        const alc = store.allocations.find((a) => a.id === r.allocationId);
        if (!alc) return false;
        if (req.user!.role === 'driver') return driverRecord ? alc.driverId === driverRecord.id : false;
        if (req.user!.role !== 'system_admin' && req.user!.cityId && alc.cityId !== req.user!.cityId) return false;
        return true;
      })
      .map((r) => ({
        ...r,
        stops: store.stops.filter((s) => s.routeId === r.id).sort((a, b) => a.seq - b.seq),
      }));

    res.json({ routes });
  }
);

routesRouter.put(
  '/routes/:id',
  requireAuth,
  requireRole('system_admin', 'dispatcher'),
  (req, res, next) => {
    try {
      const route = store.routes.find((r) => r.id === req.params.id);
      if (!route) throw new NotFoundError('Route not found');

      const allocation = store.allocations.find((a) => a.id === route.allocationId);
      if (allocation) assertCityAccess(req.user!, allocation.cityId);

      const parsed = updateRouteSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid route update payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }

      // TC-R07: Optimistic locking check
      if (parsed.data.version !== route.version) {
        throw new ConflictError(
          `Route version conflict: expected ${route.version}, received ${parsed.data.version}`,
          'OPTIMISTIC_LOCK_CONFLICT',
          { currentVersion: route.version }
        );
      }

      // TC-R03: Completed stops cannot be removed
      const existingCompleted = store.stops.filter((s) => s.routeId === route.id && s.status === 'completed');
      for (const comp of existingCompleted) {
        if (!parsed.data.stops.some((incoming) => incoming.id === comp.id)) {
          throw new UnprocessableEntityError(
            `Completed stop '${comp.address}' cannot be removed`,
            'COMPLETED_STOP_IMMUTABLE'
          );
        }
      }

      // Compute ETA sequentially using Haversine fallback (40 km/h avg city speed)
      const nowMs = Date.now();
      let cumulativeMinutes = 0;
      const orderedStops = [...parsed.data.stops].sort((a, b) => a.seq - b.seq);
      const newStops = orderedStops.map((s, idx) => {
        if (idx > 0) {
          const prev = orderedStops[idx - 1];
          const distKm = haversineKm(prev.lat, prev.lon, s.lat, s.lon);
          cumulativeMinutes += Math.max(5, Math.round((distKm / 35) * 60));
        } else {
          cumulativeMinutes += 15;
        }
        const stopId = s.id ?? crypto.randomUUID();
        return {
          id: stopId,
          routeId: route.id,
          seq: idx + 1,
          address: s.address,
          lat: s.lat,
          lon: s.lon,
          plannedEta: new Date(nowMs + cumulativeMinutes * 60_000).toISOString(),
          status: s.status ?? ('pending' as const),
        };
      });

      // Replace stops for this route and ensure delivery shell exists for new stops
      store.stops = store.stops.filter((s) => s.routeId !== route.id);
      store.stops.push(...newStops);

      for (const stp of newStops) {
        if (!store.deliveries.some((d) => d.stopId === stp.id)) {
          store.deliveries.push({
            id: crypto.randomUUID(),
            stopId: stp.id,
            trackingCode: `FF-TRK-${Math.floor(1000 + Math.random() * 9000)}`,
            status: 'Assigned',
            statusTs: new Date().toISOString(),
            lat: null,
            lon: null,
            proofType: null,
            proofRef: null,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      route.version += 1;
      route.plannedEta = newStops[newStops.length - 1]?.plannedEta ?? route.plannedEta;
      route.updatedAt = new Date().toISOString();

      // Notify assigned driver (FR-12)
      if (allocation) {
        const driver = store.drivers.find((d) => d.id === allocation.driverId);
        if (driver?.userId) {
          store.notificationLogs.push({
            id: crypto.randomUUID(),
            userId: driver.userId,
            channel: 'push',
            payload: { type: 'ROUTE_UPDATED', routeId: route.id, version: route.version },
            status: 'sent',
            attempts: 1,
            createdAt: new Date().toISOString(),
          });
        }
      }

      recordAudit(req.user!.id, 'ROUTE_UPDATED', 'route', route.id, {
        version: route.version,
        stopCount: newStops.length,
        roadBlocked: Boolean(parsed.data.roadBlocked),
      });

      res.json({ route, stops: newStops });
    } catch (err) {
      next(err);
    }
  }
);
