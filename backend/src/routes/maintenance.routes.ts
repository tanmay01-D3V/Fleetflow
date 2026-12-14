import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';
import { recordAudit } from '../utils/audit.js';
import { NotFoundError, UnprocessableEntityError, ValidationError } from '../utils/errors.js';

export const maintenanceRouter = Router();

maintenanceRouter.get(
  '/maintenance/tasks',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'maintenance_officer', 'dispatcher'),
  (req, res) => {
    const tasks = store.maintenanceTasks.filter((t) => {
      const veh = store.vehicles.find((v) => v.id === t.vehicleId);
      if (req.user!.role !== 'system_admin' && req.user!.cityId && veh && veh.cityId !== req.user!.cityId) {
        return false;
      }
      return true;
    });
    res.json({ tasks });
  }
);

const createTaskSchema = z.object({
  vehicleId: z.string().min(1),
  type: z.string().min(2),
  dueKm: z.number().positive().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().optional(),
  odometerKm: z.number().nonnegative().optional(),
});

maintenanceRouter.post(
  '/maintenance/tasks',
  requireAuth,
  requireRole('system_admin', 'maintenance_officer'),
  (req, res, next) => {
    try {
      const parsed = createTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid maintenance task payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }
      const data = parsed.data;
      const vehicle = store.vehicles.find((v) => v.id === data.vehicleId);
      if (!vehicle) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, vehicle.cityId);

      // TC-MT05: Reject decreasing odometer
      if (data.odometerKm !== undefined && data.odometerKm < vehicle.odometerKm) {
        throw new UnprocessableEntityError(
          `Odometer (${data.odometerKm} km) cannot be less than current vehicle odometer (${vehicle.odometerKm} km)`,
          'DECREASING_ODOMETER'
        );
      }
      if (data.odometerKm !== undefined) {
        vehicle.odometerKm = data.odometerKm;
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      const isOverdue =
        (data.dueDate && data.dueDate < todayStr) ||
        (data.dueKm !== undefined && vehicle.odometerKm >= data.dueKm);

      const task = {
        id: crypto.randomUUID(),
        vehicleId: vehicle.id,
        type: data.type,
        dueKm: data.dueKm ?? null,
        dueDate: data.dueDate ?? null,
        completedAt: null,
        cost: null,
        status: isOverdue ? ('overdue' as const) : ('scheduled' as const),
        notes: data.notes ?? null,
        createdAt: new Date().toISOString(),
      };
      store.maintenanceTasks.push(task);

      if (isOverdue) {
        vehicle.maintenanceBlocked = true;
      }

      recordAudit(req.user!.id, 'MAINTENANCE_CREATED', 'maintenance_task', task.id, { vehicleId: vehicle.id });
      res.status(201).json({ task });
    } catch (err) {
      next(err);
    }
  }
);

maintenanceRouter.post(
  '/maintenance/tasks/:id/complete',
  requireAuth,
  requireRole('system_admin', 'maintenance_officer'),
  (req, res, next) => {
    try {
      const task = store.maintenanceTasks.find((t) => t.id === req.params.id);
      if (!task) throw new NotFoundError('Maintenance task not found');

      const vehicle = store.vehicles.find((v) => v.id === task.vehicleId);
      if (!vehicle) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, vehicle.cityId);

      const parsed = z
        .object({
          cost: z.number().nonnegative(),
          odometerKm: z.number().nonnegative().optional(),
          nextDueKm: z.number().positive().optional(),
          nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) throw new ValidationError('Invalid completion payload');

      if (parsed.data.odometerKm !== undefined && parsed.data.odometerKm < vehicle.odometerKm) {
        throw new UnprocessableEntityError('Decreasing odometer reading rejected', 'DECREASING_ODOMETER');
      }
      if (parsed.data.odometerKm !== undefined) {
        vehicle.odometerKm = parsed.data.odometerKm;
      }

      task.status = 'completed';
      task.cost = parsed.data.cost;
      task.completedAt = new Date().toISOString();

      // Recompute block flag
      const stillOverdue = store.maintenanceTasks.some(
        (m) => m.vehicleId === vehicle.id && m.status === 'overdue'
      );
      vehicle.maintenanceBlocked = stillOverdue;
      if (!stillOverdue && vehicle.status === 'maintenance') {
        vehicle.status = 'active';
      }

      // Optionally schedule next preventive task (TC-MT03)
      let nextTask = null;
      if (parsed.data.nextDueKm || parsed.data.nextDueDate) {
        nextTask = {
          id: crypto.randomUUID(),
          vehicleId: vehicle.id,
          type: task.type,
          dueKm: parsed.data.nextDueKm ?? null,
          dueDate: parsed.data.nextDueDate ?? null,
          completedAt: null,
          cost: null,
          status: 'scheduled' as const,
          notes: 'Auto-scheduled after completion',
          createdAt: new Date().toISOString(),
        };
        store.maintenanceTasks.push(nextTask);
      }

      recordAudit(req.user!.id, 'MAINTENANCE_COMPLETED', 'maintenance_task', task.id, { cost: task.cost });
      res.json({ task, nextTask, maintenanceBlocked: vehicle.maintenanceBlocked });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * FR-14, TC-MT02: Check upcoming maintenance (7 days or 500 km before due) & overdue blocks
 */
maintenanceRouter.post(
  '/maintenance/check-due',
  requireAuth,
  requireRole('system_admin', 'maintenance_officer', 'fleet_manager'),
  (_req, res) => {
    const todayMs = Date.now();
    const sevenDaysMs = todayMs + 7 * 86400_000;
    let reminders = 0;
    let blocked = 0;

    for (const task of store.maintenanceTasks) {
      if (task.status === 'completed') continue;
      const veh = store.vehicles.find((v) => v.id === task.vehicleId);
      if (!veh) continue;

      const dueDateMs = task.dueDate ? new Date(`${task.dueDate}T00:00:00Z`).getTime() : null;
      const isOverdue =
        (dueDateMs !== null && dueDateMs < todayMs) ||
        (task.dueKm !== null && veh.odometerKm >= task.dueKm);

      if (isOverdue) {
        task.status = 'overdue';
        veh.maintenanceBlocked = true;
        blocked += 1;
        continue;
      }

      const isDueSoon =
        (dueDateMs !== null && dueDateMs <= sevenDaysMs) ||
        (task.dueKm !== null && task.dueKm - veh.odometerKm <= 500);

      if (isDueSoon) {
        reminders += 1;
        store.notificationLogs.push({
          id: crypto.randomUUID(),
          userId: null,
          channel: 'in_app',
          payload: { type: 'MAINTENANCE_DUE_SOON', vehicleId: veh.id, taskId: task.id },
          status: 'sent',
          attempts: 1,
          createdAt: new Date().toISOString(),
        });
      }
    }

    res.json({ reminders, blocked });
  }
);
