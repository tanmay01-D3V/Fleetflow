import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { hashSecret, store } from '../store/memoryStore.js';
import { recordAudit } from '../utils/audit.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';

export const vehiclesRouter = Router();

const createVehicleSchema = z.object({
  plate: z.string().min(4),
  vin: z.string().min(6),
  type: z.string().min(2),
  capacity: z.number().positive(),
  cityId: z.string().min(1),
  status: z.enum(['active', 'inactive', 'retired', 'maintenance']).optional(),
  deviceUid: z.string().min(3).optional(),
  odometerKm: z.number().nonnegative().optional(),
});

vehiclesRouter.get(
  '/vehicles',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer'),
  (req, res, next) => {
    try {
      const cityFilter = typeof req.query.city === 'string' && req.query.city ? req.query.city : undefined;
      const statusFilter = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;

      if (cityFilter) {
        assertCityAccess(req.user!, cityFilter);
      }

      const vehicles = store.vehicles.filter((v) => {
        if (req.user!.role !== 'system_admin' && req.user!.cityId && v.cityId !== req.user!.cityId) return false;
        if (cityFilter && v.cityId !== cityFilter) return false;
        if (statusFilter && v.status !== statusFilter) return false;
        return true;
      });
      res.json({ vehicles });
    } catch (err) {
      next(err);
    }
  }
);

vehiclesRouter.post(
  '/vehicles',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (req, res, next) => {
    try {
      const parsed = createVehicleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid vehicle payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }
      const data = parsed.data;
      assertCityAccess(req.user!, data.cityId);

      if (store.vehicles.some((v) => v.plate.toLowerCase() === data.plate.toLowerCase())) {
        throw new ConflictError(`Vehicle with plate ${data.plate} already exists`);
      }
      if (store.vehicles.some((v) => v.vin.toLowerCase() === data.vin.toLowerCase())) {
        throw new ConflictError(`Vehicle with VIN ${data.vin} already exists`);
      }

      let deviceId: string | null = null;
      if (data.deviceUid) {
        let device = store.gpsDevices.find((d) => d.deviceUid === data.deviceUid);
        if (!device) {
          device = {
            id: crypto.randomUUID(),
            deviceUid: data.deviceUid,
            tokenHash: hashSecret(`dev-token-${data.deviceUid}`),
            battery: 100,
            lastSeenAt: null,
            status: 'active',
          };
          store.gpsDevices.push(device);
        } else if (store.vehicles.some((v) => v.deviceId === device!.id)) {
          throw new ConflictError(`GPS device ${data.deviceUid} is already bound to another vehicle`);
        }
        deviceId = device.id;
      }

      const now = new Date().toISOString();
      const vehicle = {
        id: crypto.randomUUID(),
        plate: data.plate,
        vin: data.vin,
        type: data.type,
        capacity: data.capacity,
        cityId: data.cityId,
        status: data.status ?? ('active' as const),
        deviceId,
        odometerKm: data.odometerKm ?? 0,
        maintenanceBlocked: false,
        isOnDuty: true,
        createdAt: now,
        updatedAt: now,
      };
      store.vehicles.push(vehicle);
      recordAudit(req.user!.id, 'VEHICLE_CREATED', 'vehicle', vehicle.id, { plate: vehicle.plate });
      res.status(201).json({ vehicle });
    } catch (err) {
      next(err);
    }
  }
);

vehiclesRouter.patch(
  '/vehicles/:id',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (req, res, next) => {
    try {
      const vehicle = store.vehicles.find((v) => v.id === req.params.id);
      if (!vehicle) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, vehicle.cityId);

      const parsed = z
        .object({
          type: z.string().min(2).optional(),
          capacity: z.number().positive().optional(),
          status: z.enum(['active', 'inactive', 'retired', 'maintenance']).optional(),
          isOnDuty: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid vehicle update');

      Object.assign(vehicle, parsed.data, { updatedAt: new Date().toISOString() });
      recordAudit(req.user!.id, 'VEHICLE_UPDATED', 'vehicle', vehicle.id, parsed.data);
      res.json({ vehicle });
    } catch (err) {
      next(err);
    }
  }
);

vehiclesRouter.post(
  '/vehicles/:id/retire',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (req, res, next) => {
    try {
      const vehicle = store.vehicles.find((v) => v.id === req.params.id);
      if (!vehicle) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, vehicle.cityId);

      vehicle.status = 'retired';
      vehicle.isOnDuty = false;
      vehicle.updatedAt = new Date().toISOString();
      recordAudit(req.user!.id, 'VEHICLE_RETIRED', 'vehicle', vehicle.id);
      res.json({ vehicle });
    } catch (err) {
      next(err);
    }
  }
);
