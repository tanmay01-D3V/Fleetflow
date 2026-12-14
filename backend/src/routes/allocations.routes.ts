import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';
import { recordAudit } from '../utils/audit.js';
import { ConflictError, NotFoundError, UnprocessableEntityError, ValidationError } from '../utils/errors.js';

export const allocationsRouter = Router();

const createAllocationSchema = z.object({
  vehicleId: z.string().min(1),
  driverId: z.string().min(1),
  startTs: z.string().datetime(),
  endTs: z.string().datetime(),
});

function intervalsOverlap(s1: number, e1: number, s2: number, e2: number): boolean {
  // Half-open [start, end): back-to-back (e1 === s2 or e2 === s1) is allowed (TC-A08)
  return s1 < e2 && s2 < e1;
}

allocationsRouter.get(
  '/allocations',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher', 'driver'),
  (req, res) => {
    const driverRecord = req.user!.role === 'driver'
      ? store.drivers.find((d) => d.userId === req.user!.id)
      : undefined;

    const allocations = store.allocations.filter((a) => {
      if (req.user!.role === 'driver') {
        return driverRecord ? a.driverId === driverRecord.id : false;
      }
      if (req.user!.role !== 'system_admin' && req.user!.cityId && a.cityId !== req.user!.cityId) {
        return false;
      }
      return true;
    });
    res.json({ allocations });
  }
);

allocationsRouter.post(
  '/allocations',
  requireAuth,
  requireRole('system_admin', 'dispatcher'),
  (req, res, next) => {
    try {
      const parsed = createAllocationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid allocation payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }
      const { vehicleId, driverId, startTs, endTs } = parsed.data;
      const startMs = new Date(startTs).getTime();
      const endMs = new Date(endTs).getTime();
      if (endMs <= startMs) {
        throw new ValidationError('endTs must be strictly after startTs');
      }

      const vehicle = store.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, vehicle.cityId);

      // TC-A09: Retired or inactive vehicle
      if (vehicle.status !== 'active') {
        throw new UnprocessableEntityError(`Vehicle ${vehicle.plate} is ${vehicle.status} and cannot be allocated`, 'VEHICLE_UNAVAILABLE');
      }

      // TC-A06: Overdue/blocked for maintenance
      if (vehicle.maintenanceBlocked) {
        throw new UnprocessableEntityError(`Vehicle ${vehicle.plate} is blocked for overdue maintenance`, 'MAINTENANCE_BLOCKED');
      }

      // TC-A07: Scheduled maintenance during window
      const scheduledMaint = store.maintenanceTasks.find((m) => {
        if (m.vehicleId !== vehicle.id || m.status === 'completed' || !m.dueDate) return false;
        const dueDayStart = new Date(`${m.dueDate}T00:00:00Z`).getTime();
        const dueDayEnd = new Date(`${m.dueDate}T23:59:59Z`).getTime();
        return intervalsOverlap(startMs, endMs, dueDayStart, dueDayEnd);
      });
      if (scheduledMaint) {
        throw new UnprocessableEntityError(`Vehicle ${vehicle.plate} has scheduled maintenance (${scheduledMaint.type}) during this window`, 'MAINTENANCE_SCHEDULED');
      }

      const driver = store.drivers.find((d) => d.id === driverId);
      if (!driver) throw new NotFoundError('Driver not found');
      if (driver.status !== 'active') {
        throw new UnprocessableEntityError(`Driver ${driver.name} is ${driver.status}`, 'DRIVER_INACTIVE');
      }

      // TC-A04 & TC-A05: Driver licence must be valid for the entire trip window
      const licenceExpiryEndMs = new Date(`${driver.licenceExpiry}T23:59:59Z`).getTime();
      if (licenceExpiryEndMs < Date.now()) {
        throw new UnprocessableEntityError(`Driver ${driver.name} has an expired licence (${driver.licenceExpiry})`, 'LICENCE_EXPIRED');
      }
      if (licenceExpiryEndMs < endMs) {
        throw new UnprocessableEntityError(`Driver ${driver.name}'s licence expires (${driver.licenceExpiry}) before trip end`, 'LICENCE_EXPIRES_MID_TRIP');
      }

      // TC-A01: Vehicle overlap check
      const vehConflict = store.allocations.find(
        (a) =>
          a.status === 'active' &&
          a.vehicleId === vehicle.id &&
          intervalsOverlap(startMs, endMs, new Date(a.startTs).getTime(), new Date(a.endTs).getTime())
      );
      if (vehConflict) {
        throw new ConflictError(`Vehicle ${vehicle.plate} is already allocated to trip ${vehConflict.id}`, 'VEHICLE_CONFLICT', {
          conflictingAllocationId: vehConflict.id,
        });
      }

      // TC-A02: Driver overlap check
      const drvConflict = store.allocations.find(
        (a) =>
          a.status === 'active' &&
          a.driverId === driver.id &&
          intervalsOverlap(startMs, endMs, new Date(a.startTs).getTime(), new Date(a.endTs).getTime())
      );
      if (drvConflict) {
        throw new ConflictError(`Driver ${driver.name} is already allocated to trip ${drvConflict.id}`, 'DRIVER_CONFLICT', {
          conflictingAllocationId: drvConflict.id,
        });
      }

      const allocation = {
        id: crypto.randomUUID(),
        vehicleId: vehicle.id,
        driverId: driver.id,
        cityId: vehicle.cityId,
        startTs,
        endTs,
        status: 'active' as const,
        createdBy: req.user!.id,
        createdAt: new Date().toISOString(),
      };
      store.allocations.push(allocation);

      // Create default route shell per SDD ER diagram (ALLOCATION ||--|| ROUTE)
      const route = {
        id: crypto.randomUUID(),
        allocationId: allocation.id,
        status: 'planned' as const,
        plannedEta: endTs,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      store.routes.push(route);

      recordAudit(req.user!.id, 'ALLOCATION_CREATED', 'allocation', allocation.id, {
        vehicleId: vehicle.id,
        driverId: driver.id,
      });

      res.status(201).json({ allocation, route });
    } catch (err) {
      next(err);
    }
  }
);

allocationsRouter.post(
  '/allocations/:id/cancel',
  requireAuth,
  requireRole('system_admin', 'dispatcher'),
  (req, res, next) => {
    try {
      const allocation = store.allocations.find((a) => a.id === req.params.id);
      if (!allocation) throw new NotFoundError('Allocation not found');
      assertCityAccess(req.user!, allocation.cityId);

      allocation.status = 'cancelled';
      recordAudit(req.user!.id, 'ALLOCATION_CANCELLED', 'allocation', allocation.id);
      res.json({ allocation });
    } catch (err) {
      next(err);
    }
  }
);
