import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';
import { recordAudit } from '../utils/audit.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';

export const driversRouter = Router();

const createDriverSchema = z.object({
  name: z.string().min(2),
  licenceNo: z.string().min(4),
  licenceClass: z.string().min(2),
  licenceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  contact: z.string().min(6),
  cityId: z.string().min(1),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
});

driversRouter.get(
  '/drivers',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher'),
  (req, res, next) => {
    try {
      const cityFilter = typeof req.query.city === 'string' && req.query.city ? req.query.city : undefined;
      if (cityFilter) assertCityAccess(req.user!, cityFilter);

      const drivers = store.drivers.filter((d) => {
        if (req.user!.role !== 'system_admin' && req.user!.cityId && d.cityId !== req.user!.cityId) return false;
        if (cityFilter && d.cityId !== cityFilter) return false;
        return true;
      });

      const today = new Date();
      const in30Days = new Date(Date.now() + 30 * 86400_000);
      const enriched = drivers.map((d) => {
        const exp = new Date(d.licenceExpiry);
        return {
          ...d,
          licenceExpired: exp < today,
          licenceExpiringSoon: exp >= today && exp <= in30Days,
        };
      });

      res.json({ drivers: enriched });
    } catch (err) {
      next(err);
    }
  }
);

driversRouter.post(
  '/drivers',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (req, res, next) => {
    try {
      const parsed = createDriverSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid driver payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }
      const data = parsed.data;
      assertCityAccess(req.user!, data.cityId);

      if (store.drivers.some((d) => d.licenceNo.toLowerCase() === data.licenceNo.toLowerCase())) {
        throw new ConflictError(`Driver with licence number ${data.licenceNo} already exists`);
      }

      const now = new Date().toISOString();
      const driver = {
        id: crypto.randomUUID(),
        userId: null,
        name: data.name,
        licenceNo: data.licenceNo,
        licenceClass: data.licenceClass,
        licenceExpiry: data.licenceExpiry,
        contact: data.contact,
        cityId: data.cityId,
        status: data.status ?? ('active' as const),
        createdAt: now,
        updatedAt: now,
      };
      store.drivers.push(driver);
      recordAudit(req.user!.id, 'DRIVER_CREATED', 'driver', driver.id, { licenceNo: driver.licenceNo });
      res.status(201).json({ driver });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * FR-04: Scan for licences expiring within 30 days and log manager notifications
 */
driversRouter.post(
  '/drivers/compliance-check',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (_req, res) => {
    const now = Date.now();
    const in30Days = now + 30 * 86400_000;
    const notificationsCreated: string[] = [];

    for (const drv of store.drivers) {
      const exp = new Date(drv.licenceExpiry).getTime();
      if (exp >= now && exp <= in30Days) {
        const managers = store.users.filter((u) => u.role === 'fleet_manager' && u.cityId === drv.cityId);
        for (const mgr of managers) {
          store.notificationLogs.push({
            id: crypto.randomUUID(),
            userId: mgr.id,
            channel: 'in_app',
            payload: {
              type: 'LICENCE_EXPIRY_WARNING',
              driverId: drv.id,
              driverName: drv.name,
              licenceExpiry: drv.licenceExpiry,
            },
            status: 'sent',
            attempts: 1,
            createdAt: new Date().toISOString(),
          });
          notificationsCreated.push(drv.id);
        }
      }
    }

    res.json({ checked: store.drivers.length, alertsTriggered: notificationsCreated.length });
  }
);

driversRouter.patch(
  '/drivers/:id',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (req, res, next) => {
    try {
      const driver = store.drivers.find((d) => d.id === req.params.id);
      if (!driver) throw new NotFoundError('Driver not found');
      assertCityAccess(req.user!, driver.cityId);

      const parsed = z
        .object({
          licenceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          contact: z.string().min(6).optional(),
          status: z.enum(['active', 'inactive', 'suspended']).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid driver update');

      Object.assign(driver, parsed.data, { updatedAt: new Date().toISOString() });
      recordAudit(req.user!.id, 'DRIVER_UPDATED', 'driver', driver.id, parsed.data);
      res.json({ driver });
    } catch (err) {
      next(err);
    }
  }
);
