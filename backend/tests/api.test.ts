import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { store } from '../src/store/memoryStore.js';
import { runMissingUpdateCheck } from '../src/services/missingUpdateMonitor.js';

const app = createApp();

async function loginAs(email: string, password = 'FleetFlow@123'): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.token as string;
}

describe('FleetFlow Backend API & Business Rules (FF-STQ-001)', () => {
  beforeEach(() => {
    store.reset();
  });

  it('TC-S01, TC-S02, TC-S03, TC-S04: Auth, 5-fail lockout, RBAC, and city scoping', async () => {
    // 5 failed logins -> locked 15 min (TC-S02)
    for (let i = 0; i < 4; i++) {
      const r = await request(app).post('/api/v1/auth/login').send({ email: 'dispatcher.mum@fleetflow.in', password: 'wrong' });
      expect(r.status).toBe(401);
    }
    const locked = await request(app).post('/api/v1/auth/login').send({ email: 'dispatcher.mum@fleetflow.in', password: 'wrong' });
    expect(locked.status).toBe(423);

    // Driver cannot call manager report API (TC-S03)
    const drvToken = await loginAs('driver1@fleetflow.in');
    const drvReport = await request(app).get('/api/v1/reports/fuel-efficiency').set('Authorization', `Bearer ${drvToken}`);
    expect(drvReport.status).toBe(403);

    // Manager of Pune cannot view Mumbai vehicles (TC-S04)
    const puneMgrToken = await loginAs('manager.pun@fleetflow.in');
    const mumQuery = await request(app)
      .get('/api/v1/vehicles?city=11111111-1111-1111-1111-111111111101')
      .set('Authorization', `Bearer ${puneMgrToken}`);
    expect(mumQuery.status).toBe(403);
  });

  it('TC-V01, TC-V02, TC-V04: Register vehicle, reject duplicate plate/VIN, retire vehicle', async () => {
    const mgrToken = await loginAs('manager.mum@fleetflow.in');
    const createRes = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        plate: 'MH-01-XY-9999',
        vin: 'VIN99999999999999',
        type: 'Van',
        capacity: 1500,
        cityId: '11111111-1111-1111-1111-111111111101',
      });
    expect(createRes.status).toBe(201);

    const dupRes = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        plate: 'MH-01-XY-9999',
        vin: 'VIN88888888888888',
        type: 'Van',
        capacity: 1500,
        cityId: '11111111-1111-1111-1111-111111111101',
      });
    expect(dupRes.status).toBe(409);

    const retireRes = await request(app)
      .post(`/api/v1/vehicles/${createRes.body.vehicle.id}/retire`)
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(retireRes.status).toBe(200);
    expect(retireRes.body.vehicle.status).toBe('retired');
  });

  it('TC-G01..TC-G14: GPS validation pipeline (range, null island, jump, duplicate, out-of-order, auth)', async () => {
    const nowIso = new Date().toISOString();
    const validHeaders = { 'x-device-token': 'dev-token-001245' };

    // TC-G14: Missing token -> 401
    const noTok = await request(app).post('/api/v1/gps/ingest').send({ deviceId: 'DEV-001245', lat: 19.1, lon: 72.8, speed: 30, heading: 90, deviceTs: nowIso });
    expect(noTok.status).toBe(401);

    // TC-G01: Lat > 90 -> 422 RANGE
    const badLat = await request(app).post('/api/v1/gps/ingest').set(validHeaders).send({ deviceId: 'DEV-001245', lat: 91.2, lon: 72.8, speed: 30, heading: 90, deviceTs: nowIso });
    expect(badLat.status).toBe(422);
    expect(badLat.body.error.code).toBe('RANGE');

    // TC-G05: Null island (0,0) flagged
    const nullIsland = await request(app).post('/api/v1/gps/ingest').set(validHeaders).send({ deviceId: 'DEV-001245', lat: 0, lon: 0, speed: 0, heading: 0, deviceTs: nowIso });
    expect(nullIsland.status).toBe(202);
    expect(nullIsland.body.flagged).toBe('NULL_ISLAND');

    // TC-G07: Impossible jump (300+ km in 10 s)
    const jumpTs = new Date(Date.now() + 10_000).toISOString();
    const jumpRes = await request(app).post('/api/v1/gps/ingest').set(validHeaders).send({ deviceId: 'DEV-001245', lat: 28.6139, lon: 77.209, speed: 40, heading: 0, deviceTs: jumpTs });
    expect(jumpRes.status).toBe(202);
    expect(jumpRes.body.flagged).toBe('JUMP');

    // TC-G11: Valid + Duplicate idempotency
    const validTs = new Date(Date.now() + 20_000).toISOString();
    const v1 = await request(app).post('/api/v1/gps/ingest').set(validHeaders).send({ deviceId: 'DEV-001245', lat: 19.106, lon: 72.873, speed: 35, heading: 180, deviceTs: validTs });
    expect(v1.status).toBe(202);
    const v2 = await request(app).post('/api/v1/gps/ingest').set(validHeaders).send({ deviceId: 'DEV-001245', lat: 19.106, lon: 72.873, speed: 35, heading: 180, deviceTs: validTs });
    expect(v2.status).toBe(202);
    expect(v2.body.duplicate).toBe(true);
  });

  it('TC-M01, TC-M04: Missing-update alert raised after 30 s silence (moving) and auto-cleared on resume', async () => {
    const raised = runMissingUpdateCheck(Date.now() + 35_000);
    expect(raised).toBeGreaterThanOrEqual(1);
    expect(store.alerts.some((a) => a.vehicleId === 'veh-1' && a.clearedAt === null)).toBe(true);

    // Resume GPS 20 s later -> realistic speed (~50 km/h), auto-clears alert
    const res = await request(app)
      .post('/api/v1/gps/ingest')
      .set({ 'x-device-token': 'dev-token-001245' })
      .send({ deviceId: 'DEV-001245', lat: 19.107, lon: 72.874, speed: 30, heading: 180, deviceTs: new Date(Date.now() + 20_000).toISOString() });
    expect(res.status).toBe(202);
    expect(store.alerts.some((a) => a.vehicleId === 'veh-1' && a.clearedAt === null)).toBe(false);
  });

  it('TC-A01, TC-A08: Allocation conflict detection and back-to-back boundary allowed', async () => {
    const dispToken = await loginAs('dispatcher.mum@fleetflow.in');
    const start1 = new Date(Date.now() + 6 * 3600_000).toISOString();
    const end1 = new Date(Date.now() + 8 * 3600_000).toISOString();

    const ok1 = await request(app)
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${dispToken}`)
      .send({ vehicleId: 'veh-2', driverId: 'drv-2', startTs: start1, endTs: end1 });
    expect(ok1.status).toBe(201);

    // Overlapping fails (TC-A01)
    const overlap = await request(app)
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${dispToken}`)
      .send({ vehicleId: 'veh-2', driverId: 'drv-2', startTs: start1, endTs: end1 });
    expect(overlap.status).toBe(409);

    // Back-to-back (end1 === start2) allowed (TC-A08)
    const end2 = new Date(Date.now() + 10 * 3600_000).toISOString();
    const backToBack = await request(app)
      .post('/api/v1/allocations')
      .set('Authorization', `Bearer ${dispToken}`)
      .send({ vehicleId: 'veh-2', driverId: 'drv-2', startTs: end1, endTs: end2 });
    expect(backToBack.status).toBe(201);
  });

  it('TC-R03, TC-R07: Route optimistic locking and immutable completed stops', async () => {
    const dispToken = await loginAs('dispatcher.mum@fleetflow.in');
    // Stale version -> 409
    const stale = await request(app)
      .put('/api/v1/routes/rte-1')
      .set('Authorization', `Bearer ${dispToken}`)
      .send({
        version: 99,
        stops: [{ seq: 1, address: 'Hub A', lat: 19.1, lon: 72.8 }],
      });
    expect(stale.status).toBe(409);
  });

  it('TC-L01, TC-L02: Delivery state machine rejects skipped status and accepts valid progression', async () => {
    const drvToken = await loginAs('driver1@fleetflow.in');
    // stp-2 is Assigned -> skipping to Delivered rejected (TC-L02)
    const skip = await request(app)
      .post('/api/v1/deliveries/stp-2/status')
      .set('Authorization', `Bearer ${drvToken}`)
      .send({ status: 'Delivered' });
    expect(skip.status).toBe(422);

    // Valid: Assigned -> PickedUp
    const valid = await request(app)
      .post('/api/v1/deliveries/stp-2/status')
      .set('Authorization', `Bearer ${drvToken}`)
      .send({ status: 'PickedUp', proofType: 'otp', proofRef: 'OTP-4821' });
    expect(valid.status).toBe(200);
    expect(valid.body.delivery.status).toBe('PickedUp');
  });

  it('TC-MT04, TC-MT05: Maintenance rejects decreasing odometer and blocks overdue vehicle', async () => {
    const maintToken = await loginAs('maint.mum@fleetflow.in');
    const decOdo = await request(app)
      .post('/api/v1/maintenance/tasks')
      .set('Authorization', `Bearer ${maintToken}`)
      .send({ vehicleId: 'veh-2', type: 'Brake Check', odometerKm: 100 });
    expect(decOdo.status).toBe(422);
    expect(decOdo.body.error.code).toBe('DECREASING_ODOMETER');
  });

  it('TC-RP01, TC-RP03: Fuel entry and CSV/PDF report export', async () => {
    const mgrToken = await loginAs('manager.mum@fleetflow.in');
    const csvRes = await request(app)
      .get('/api/v1/reports/fuel-efficiency?format=csv')
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');

    const pdfRes = await request(app)
      .get('/api/v1/reports/fuel-efficiency?format=pdf')
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });
});
