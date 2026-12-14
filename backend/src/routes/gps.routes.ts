import { Router } from 'express';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { processGpsUpdate } from '../services/gpsValidator.js';
import { runMissingUpdateCheck } from '../services/missingUpdateMonitor.js';
import { store } from '../store/memoryStore.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';

export const gpsRouter = Router();

// Device-to-Server GPS Ingestion (FF-SDD-001 §6.1)
gpsRouter.post('/gps/ingest', (req, res, next) => {
  try {
    const headerToken = typeof req.headers['x-device-token'] === 'string' ? req.headers['x-device-token'] : undefined;
    const result = processGpsUpdate(req.body ?? {}, headerToken);
    res.status(202).json(result);
  } catch (err) {
    next(err);
  }
});

// Live Map Positions (FR-08)
gpsRouter.get(
  '/tracking/live',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer'),
  (req, res, next) => {
    try {
      const cityFilter = typeof req.query.city === 'string' && req.query.city ? req.query.city : undefined;
      const statusFilter = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
      if (cityFilter) assertCityAccess(req.user!, cityFilter);

      const positions = Array.from(store.latestPositions.values()).filter((p) => {
        if (req.user!.role !== 'system_admin' && req.user!.cityId && p.cityId !== req.user!.cityId) return false;
        if (cityFilter && p.cityId !== cityFilter) return false;
        if (statusFilter && p.status !== statusFilter) return false;
        return true;
      });

      res.json({ positions, serverTs: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  }
);

// Vehicle Location History (FR-09)
gpsRouter.get(
  '/vehicles/:id/history',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher'),
  (req, res, next) => {
    try {
      const vehicle = store.vehicles.find((v) => v.id === req.params.id);
      if (!vehicle) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, vehicle.cityId);

      const fromMs = typeof req.query.from === 'string' && req.query.from ? new Date(req.query.from).getTime() : 0;
      const toMs = typeof req.query.to === 'string' && req.query.to ? new Date(req.query.to).getTime() : Date.now();

      const history = store.locationUpdates
        .filter((u) => {
          if (u.vehicleId !== vehicle.id || !u.validFlag) return false;
          const t = new Date(u.deviceTs).getTime();
          return t >= fromMs && t <= toMs;
        })
        .sort((a, b) => new Date(a.deviceTs).getTime() - new Date(b.deviceTs).getTime());

      res.json({ vehicleId: vehicle.id, plate: vehicle.plate, history });
    } catch (err) {
      next(err);
    }
  }
);

// Alerts (FR-10)
gpsRouter.get(
  '/alerts',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer'),
  (req, res) => {
    const activeOnly = req.query.active === 'true';
    const alerts = store.alerts.filter((a) => {
      if (activeOnly && a.clearedAt !== null) return false;
      const veh = store.vehicles.find((v) => v.id === a.vehicleId);
      if (req.user!.role !== 'system_admin' && req.user!.cityId && veh && veh.cityId !== req.user!.cityId) {
        return false;
      }
      return true;
    });
    res.json({ alerts });
  }
);

gpsRouter.post(
  '/alerts/:id/acknowledge',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher'),
  (req, res, next) => {
    try {
      const alert = store.alerts.find((a) => a.id === req.params.id);
      if (!alert) throw new NotFoundError('Alert not found');
      alert.acknowledgedBy = req.user!.id;
      res.json({ alert });
    } catch (err) {
      next(err);
    }
  }
);

// Academic GPS Simulator Step & Fault Injection
gpsRouter.post(
  '/simulator/step',
  requireAuth,
  requireRole('system_admin', 'dispatcher', 'fleet_manager'),
  (req, res, next) => {
    try {
      const parsed = z
        .object({
          fault: z.enum(['NONE', 'SILENCE_CHECK']).optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) throw new ValidationError('Invalid simulator payload');

      if (parsed.data.fault === 'SILENCE_CHECK') {
        const raised = runMissingUpdateCheck(Date.now() + 200_000);
        res.json({ stepped: 0, alertsRaised: raised });
        return;
      }

      let stepped = 0;
      const now = new Date().toISOString();
      for (const veh of store.vehicles) {
        if (veh.status !== 'active' || !veh.deviceId) continue;
        const dev = store.gpsDevices.find((d) => d.id === veh.deviceId);
        if (!dev) continue;
        const prev = store.latestPositions.get(veh.id);
        const city = store.cities.find((c) => c.id === veh.cityId);
        const baseLat = prev?.lat ?? city?.centerLat ?? 19.076;
        const baseLon = prev?.lon ?? city?.centerLon ?? 72.8777;
        const deltaLat = (Math.random() - 0.5) * 0.004;
        const deltaLon = (Math.random() - 0.5) * 0.004;
        const speed = Math.round(25 + Math.random() * 30);

        store.locationUpdates.push({
          vehicleId: veh.id,
          deviceTs: now,
          receivedTs: now,
          lat: Number((baseLat + deltaLat).toFixed(6)),
          lon: Number((baseLon + deltaLon).toFixed(6)),
          speed,
          heading: Math.round(Math.random() * 359),
          validFlag: true,
        });
        store.latestPositions.set(veh.id, {
          vehicleId: veh.id,
          cityId: veh.cityId,
          plate: veh.plate,
          lat: Number((baseLat + deltaLat).toFixed(6)),
          lon: Number((baseLon + deltaLon).toFixed(6)),
          speed,
          heading: Math.round(Math.random() * 359),
          deviceTs: now,
          receivedTs: now,
          status: 'moving',
        });
        stepped += 1;
      }
      res.json({ stepped, serverTs: now });
    } catch (err) {
      next(err);
    }
  }
);
