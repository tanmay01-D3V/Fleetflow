import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';
import type { DeliveryStatus } from '../types/domain.js';
import { NotFoundError, UnprocessableEntityError, ValidationError } from '../utils/errors.js';

export const deliveriesRouter = Router();

// BR-4 & SDD §4.5 Delivery Status State Machine
const ALLOWED_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  Assigned: ['PickedUp'],
  PickedUp: ['InTransit'],
  InTransit: ['Delivered', 'Failed'],
  Failed: ['Assigned'],
  Delivered: [],
};

deliveriesRouter.get(
  '/deliveries',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher', 'driver', 'customer_service'),
  (req, res) => {
    const trackingCode = typeof req.query.trackingCode === 'string' ? req.query.trackingCode.trim().toLowerCase() : undefined;

    const driverRecord = req.user!.role === 'driver'
      ? store.drivers.find((d) => d.userId === req.user!.id)
      : undefined;

    const results = store.deliveries.filter((d) => {
      if (trackingCode && !d.trackingCode.toLowerCase().includes(trackingCode)) return false;
      if (req.user!.role === 'system_admin' || req.user!.role === 'customer_service') return true;

      const stop = store.stops.find((s) => s.id === d.stopId);
      const route = stop ? store.routes.find((r) => r.id === stop.routeId) : undefined;
      const alc = route ? store.allocations.find((a) => a.id === route.allocationId) : undefined;
      if (!alc) return false;

      if (req.user!.role === 'driver') {
        return driverRecord ? alc.driverId === driverRecord.id : false;
      }
      return req.user!.cityId ? alc.cityId === req.user!.cityId : true;
    });

    const enriched = results.map((d) => {
      const stop = store.stops.find((s) => s.id === d.stopId);
      return {
        ...d,
        address: stop?.address ?? null,
        seq: stop?.seq ?? null,
      };
    });

    res.json({ deliveries: enriched });
  }
);

const updateStatusSchema = z.object({
  status: z.enum(['Assigned', 'PickedUp', 'InTransit', 'Delivered', 'Failed']),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  deviceTs: z.string().datetime().optional(),
  proofType: z.enum(['photo', 'otp']).optional(),
  proofRef: z.string().min(1).optional(),
});

deliveriesRouter.post(
  '/deliveries/:stopId/status',
  requireAuth,
  requireRole('system_admin', 'dispatcher', 'driver'),
  (req, res, next) => {
    try {
      const delivery = store.deliveries.find((d) => d.stopId === req.params.stopId);
      if (!delivery) throw new NotFoundError('Delivery for stop not found');

      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid delivery status payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }

      const nextStatus = parsed.data.status;
      const allowed = ALLOWED_TRANSITIONS[delivery.status];
      if (!allowed.includes(nextStatus)) {
        throw new UnprocessableEntityError(
          `Invalid delivery status transition from ${delivery.status} to ${nextStatus}`,
          'INVALID_STATE_TRANSITION'
        );
      }

      delivery.status = nextStatus;
      delivery.statusTs = parsed.data.deviceTs ?? new Date().toISOString();
      if (parsed.data.lat !== undefined) delivery.lat = parsed.data.lat;
      if (parsed.data.lon !== undefined) delivery.lon = parsed.data.lon;
      if (parsed.data.proofType) delivery.proofType = parsed.data.proofType;
      if (parsed.data.proofRef) delivery.proofRef = parsed.data.proofRef;
      delivery.updatedAt = new Date().toISOString();

      const stop = store.stops.find((s) => s.id === delivery.stopId);
      if (stop) {
        if (nextStatus === 'Delivered') stop.status = 'completed';
        else if (nextStatus === 'Failed') stop.status = 'failed';
        else stop.status = 'pending';
      }

      res.json({ delivery });
    } catch (err) {
      next(err);
    }
  }
);
