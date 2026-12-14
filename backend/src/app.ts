import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { allocationsRouter } from './routes/allocations.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { deliveriesRouter } from './routes/deliveries.routes.js';
import { driversRouter } from './routes/drivers.routes.js';
import { fuelReportsRouter } from './routes/fuelReports.routes.js';
import { gpsRouter } from './routes/gps.routes.js';
import { maintenanceRouter } from './routes/maintenance.routes.js';
import { routesRouter } from './routes/routes.routes.js';
import { vehiclesRouter } from './routes/vehicles.routes.js';
import { errorHandler } from './utils/errors.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'fleetflow-backend', ts: new Date().toISOString() });
  });

  app.use('/api/v1', authRouter);
  app.use('/api/v1', vehiclesRouter);
  app.use('/api/v1', driversRouter);
  app.use('/api/v1', gpsRouter);
  app.use('/api/v1', allocationsRouter);
  app.use('/api/v1', routesRouter);
  app.use('/api/v1', deliveriesRouter);
  app.use('/api/v1', maintenanceRouter);
  app.use('/api/v1', fuelReportsRouter);

  app.use(errorHandler);
  return app;
}
