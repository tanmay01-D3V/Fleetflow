import crypto from 'node:crypto';
import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { assertCityAccess, requireAuth, requireRole } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';
import { NotFoundError, UnprocessableEntityError, ValidationError } from '../utils/errors.js';

export const fuelReportsRouter = Router();

const fuelEntrySchema = z.object({
  vehicleId: z.string().min(1),
  driverId: z.string().nullable().optional(),
  liters: z.number().positive(),
  cost: z.number().nonnegative(),
  odometerKm: z.number().nonnegative(),
  filledAt: z.string().datetime().optional(),
});

fuelReportsRouter.get(
  '/fuel',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'dispatcher'),
  (req, res) => {
    const entries = store.fuelEntries.filter((f) => {
      const veh = store.vehicles.find((v) => v.id === f.vehicleId);
      if (req.user!.role !== 'system_admin' && req.user!.cityId && veh && veh.cityId !== req.user!.cityId) {
        return false;
      }
      return true;
    });
    res.json({ fuelEntries: entries });
  }
);

fuelReportsRouter.post(
  '/fuel',
  requireAuth,
  requireRole('system_admin', 'fleet_manager', 'driver'),
  (req, res, next) => {
    try {
      const parsed = fuelEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ValidationError('Invalid fuel entry payload', 'VALIDATION_ERROR', parsed.error.flatten());
      }
      const data = parsed.data;
      const veh = store.vehicles.find((v) => v.id === data.vehicleId);
      if (!veh) throw new NotFoundError('Vehicle not found');
      assertCityAccess(req.user!, veh.cityId);

      if (data.odometerKm < veh.odometerKm) {
        throw new UnprocessableEntityError('Odometer cannot decrease below current vehicle odometer', 'DECREASING_ODOMETER');
      }
      veh.odometerKm = data.odometerKm;

      const entry = {
        id: crypto.randomUUID(),
        vehicleId: data.vehicleId,
        driverId: data.driverId ?? null,
        liters: data.liters,
        cost: data.cost,
        odometerKm: data.odometerKm,
        filledAt: data.filledAt ?? new Date().toISOString(),
        source: 'manual' as const,
      };
      store.fuelEntries.push(entry);
      res.status(201).json({ fuelEntry: entry });
    } catch (err) {
      next(err);
    }
  }
);

type ReportRow = Record<string, string | number>;

function buildReportData(type: string, cityId?: string): { title: string; rows: ReportRow[] } {
  const vehicles = store.vehicles.filter((v) => !cityId || v.cityId === cityId);

  switch (type) {
    case 'fuel-efficiency': {
      const rows = vehicles.map((v) => {
        const entries = store.fuelEntries.filter((f) => f.vehicleId === v.id);
        const totalLiters = entries.reduce((s, e) => s + e.liters, 0);
        const totalCost = entries.reduce((s, e) => s + e.cost, 0);
        return {
          plate: v.plate,
          odometerKm: v.odometerKm,
          totalLiters: Number(totalLiters.toFixed(2)),
          totalCost: Number(totalCost.toFixed(2)),
          kmPerLiter: totalLiters > 0 ? Number((v.odometerKm / totalLiters).toFixed(2)) : 0,
        };
      });
      return { title: 'Fuel Efficiency Report', rows };
    }
    case 'vehicle-utilisation': {
      const rows = vehicles.map((v) => {
        const tripCount = store.allocations.filter((a) => a.vehicleId === v.id).length;
        return {
          plate: v.plate,
          type: v.type,
          status: v.status,
          tripCount,
        };
      });
      return { title: 'Vehicle Utilisation Report', rows };
    }
    case 'on-time-delivery': {
      const total = store.deliveries.length;
      const delivered = store.deliveries.filter((d) => d.status === 'Delivered').length;
      const failed = store.deliveries.filter((d) => d.status === 'Failed').length;
      return {
        title: 'On-Time Delivery Report',
        rows: [{ totalDeliveries: total, delivered, failed, inProgress: total - delivered - failed }],
      };
    }
    case 'driver-performance': {
      const drivers = store.drivers.filter((d) => !cityId || d.cityId === cityId);
      const rows = drivers.map((d) => ({
        driver: d.name,
        licenceNo: d.licenceNo,
        allocations: store.allocations.filter((a) => a.driverId === d.id).length,
        status: d.status,
      }));
      return { title: 'Driver Performance Report', rows };
    }
    case 'maintenance-cost': {
      const rows = vehicles.map((v) => {
        const tasks = store.maintenanceTasks.filter((m) => m.vehicleId === v.id);
        const totalCost = tasks.reduce((s, m) => s + (m.cost ?? 0), 0);
        return {
          plate: v.plate,
          taskCount: tasks.length,
          completedCount: tasks.filter((m) => m.status === 'completed').length,
          totalCost: Number(totalCost.toFixed(2)),
        };
      });
      return { title: 'Maintenance Cost Report', rows };
    }
    default:
      throw new ValidationError(`Unknown report type: ${type}`);
  }
}

fuelReportsRouter.get(
  '/reports/:type',
  requireAuth,
  requireRole('system_admin', 'fleet_manager'),
  (req, res, next) => {
    try {
      const reportType = String(req.params.type);
      const format = typeof req.query.format === 'string' ? req.query.format : 'json';
      const cityId = req.user!.role === 'system_admin'
        ? (typeof req.query.city === 'string' && req.query.city ? req.query.city : undefined)
        : (req.user!.cityId ?? undefined);

      const { title, rows } = buildReportData(reportType, cityId);

      if (format === 'csv') {
        const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
        const csvLines = [
          headers.join(','),
          ...rows.map((r) => headers.map((h) => JSON.stringify(r[h] ?? '')).join(',')),
        ];
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${reportType}.csv"`);
        res.send(csvLines.join('\n'));
        return;
      }

      if (format === 'pdf') {
        const doc = new PDFDocument({ margin: 40 });
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${reportType}.pdf"`);
        doc.pipe(res);
        doc.fontSize(18).text(`FleetFlow — ${title}`, { underline: true });
        doc.moveDown();
        doc.fontSize(10).text(`Generated: ${new Date().toISOString()}`);
        doc.moveDown();
        if (rows.length === 0) {
          doc.text('No data available for the selected filters.');
        } else {
          for (const row of rows) {
            doc.text(Object.entries(row).map(([k, v]) => `${k}: ${v}`).join(' | '));
            doc.moveDown(0.3);
          }
        }
        doc.end();
        return;
      }

      res.json({ title, rows, empty: rows.length === 0 });
    } catch (err) {
      next(err);
    }
  }
);
