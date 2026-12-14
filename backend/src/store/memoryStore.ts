import crypto from 'node:crypto';
import type {
  Alert,
  Allocation,
  AuditLog,
  City,
  Delivery,
  Driver,
  FuelEntry,
  GpsDevice,
  GpsRejectionLog,
  LocationUpdate,
  MaintenanceTask,
  NotificationLog,
  Route,
  Stop,
  UserProfile,
  Vehicle,
} from '../types/domain.js';

export function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export interface LatestPosition {
  vehicleId: string;
  cityId: string;
  plate: string;
  lat: number;
  lon: number;
  speed: number;
  heading: number;
  deviceTs: string;
  receivedTs: string;
  status: 'moving' | 'idle' | 'offline' | 'maintenance';
}

export class MemoryStore {
  cities: City[] = [];
  users: UserProfile[] = [];
  gpsDevices: GpsDevice[] = [];
  vehicles: Vehicle[] = [];
  drivers: Driver[] = [];
  allocations: Allocation[] = [];
  routes: Route[] = [];
  stops: Stop[] = [];
  deliveries: Delivery[] = [];
  locationUpdates: LocationUpdate[] = [];
  latestPositions = new Map<string, LatestPosition>();
  gpsRejectionLogs: GpsRejectionLog[] = [];
  maintenanceTasks: MaintenanceTask[] = [];
  fuelEntries: FuelEntry[] = [];
  alerts: Alert[] = [];
  auditLogs: AuditLog[] = [];
  notificationLogs: NotificationLog[] = [];
  sessions = new Map<string, string>(); // token -> userId

  constructor() {
    this.seed();
  }

  reset(): void {
    this.cities = [];
    this.users = [];
    this.gpsDevices = [];
    this.vehicles = [];
    this.drivers = [];
    this.allocations = [];
    this.routes = [];
    this.stops = [];
    this.deliveries = [];
    this.locationUpdates = [];
    this.latestPositions.clear();
    this.gpsRejectionLogs = [];
    this.maintenanceTasks = [];
    this.fuelEntries = [];
    this.alerts = [];
    this.auditLogs = [];
    this.notificationLogs = [];
    this.sessions.clear();
    this.seed();
  }

  private seed(): void {
    const cityData: City[] = [
      { id: '11111111-1111-1111-1111-111111111101', name: 'Mumbai', code: 'MUM', centerLat: 19.076, centerLon: 72.8777 },
      { id: '11111111-1111-1111-1111-111111111102', name: 'Pune', code: 'PUN', centerLat: 18.5204, centerLon: 73.8567 },
      { id: '11111111-1111-1111-1111-111111111103', name: 'Delhi', code: 'DEL', centerLat: 28.6139, centerLon: 77.209 },
      { id: '11111111-1111-1111-1111-111111111104', name: 'Bengaluru', code: 'BLR', centerLat: 12.9716, centerLon: 77.5946 },
      { id: '11111111-1111-1111-1111-111111111105', name: 'Hyderabad', code: 'HYD', centerLat: 17.385, centerLon: 78.4867 },
      { id: '11111111-1111-1111-1111-111111111106', name: 'Chennai', code: 'CHE', centerLat: 13.0827, centerLon: 80.2707 },
      { id: '11111111-1111-1111-1111-111111111107', name: 'Ahmedabad', code: 'AMD', centerLat: 23.0225, centerLon: 72.5714 },
      { id: '11111111-1111-1111-1111-111111111108', name: 'Kolkata', code: 'KOL', centerLat: 22.5726, centerLon: 88.3639 },
    ];
    this.cities = cityData;

    const demoPass = hashSecret('FleetFlow@123');
    this.users = [
      { id: 'u-admin', email: 'admin@fleetflow.in', fullName: 'Aarav Sharma', role: 'system_admin', cityId: null, failedAttempts: 0, lockedUntil: null, preferredLang: 'en', isActive: true, passwordHash: demoPass },
      { id: 'u-mgr-mum', email: 'manager.mum@fleetflow.in', fullName: 'Priya Nair', role: 'fleet_manager', cityId: cityData[0].id, failedAttempts: 0, lockedUntil: null, preferredLang: 'en', isActive: true, passwordHash: demoPass },
      { id: 'u-mgr-pun', email: 'manager.pun@fleetflow.in', fullName: 'Vikram Joshi', role: 'fleet_manager', cityId: cityData[1].id, failedAttempts: 0, lockedUntil: null, preferredLang: 'mr', isActive: true, passwordHash: demoPass },
      { id: 'u-disp-mum', email: 'dispatcher.mum@fleetflow.in', fullName: 'Rohan Kulkarni', role: 'dispatcher', cityId: cityData[0].id, failedAttempts: 0, lockedUntil: null, preferredLang: 'en', isActive: true, passwordHash: demoPass },
      { id: 'u-maint-mum', email: 'maint.mum@fleetflow.in', fullName: 'Suresh Patil', role: 'maintenance_officer', cityId: cityData[0].id, failedAttempts: 0, lockedUntil: null, preferredLang: 'hi', isActive: true, passwordHash: demoPass },
      { id: 'u-drv-1', email: 'driver1@fleetflow.in', fullName: 'Manoj Yadav', role: 'driver', cityId: cityData[0].id, failedAttempts: 0, lockedUntil: null, preferredLang: 'hi', isActive: true, passwordHash: demoPass },
      { id: 'u-cs-1', email: 'cs@fleetflow.in', fullName: 'Sneha Iyer', role: 'customer_service', cityId: null, failedAttempts: 0, lockedUntil: null, preferredLang: 'en', isActive: true, passwordHash: demoPass },
    ];

    const now = new Date().toISOString();
    this.gpsDevices = [
      { id: 'dev-1', deviceUid: 'DEV-001245', tokenHash: hashSecret('dev-token-001245'), battery: 87, lastSeenAt: now, status: 'active' },
      { id: 'dev-2', deviceUid: 'DEV-001246', tokenHash: hashSecret('dev-token-001246'), battery: 92, lastSeenAt: now, status: 'active' },
      { id: 'dev-3', deviceUid: 'DEV-001247', tokenHash: hashSecret('dev-token-001247'), battery: 76, lastSeenAt: now, status: 'active' },
    ];

    this.vehicles = [
      { id: 'veh-1', plate: 'MH-01-AB-1001', vin: 'VIN10000000000001', type: 'Light Truck', capacity: 2500, cityId: cityData[0].id, status: 'active', deviceId: 'dev-1', odometerKm: 42150, maintenanceBlocked: false, isOnDuty: true, createdAt: now, updatedAt: now },
      { id: 'veh-2', plate: 'MH-01-AB-1002', vin: 'VIN10000000000002', type: 'Delivery Van', capacity: 1200, cityId: cityData[0].id, status: 'active', deviceId: 'dev-2', odometerKm: 18400, maintenanceBlocked: false, isOnDuty: true, createdAt: now, updatedAt: now },
      { id: 'veh-3', plate: 'MH-12-CD-2001', vin: 'VIN10000000000003', type: 'Heavy Truck', capacity: 6000, cityId: cityData[1].id, status: 'active', deviceId: 'dev-3', odometerKm: 85200, maintenanceBlocked: false, isOnDuty: true, createdAt: now, updatedAt: now },
    ];

    this.drivers = [
      { id: 'drv-1', userId: 'u-drv-1', name: 'Manoj Yadav', licenceNo: 'MH01-2020-001122', licenceClass: 'HMV', licenceExpiry: '2028-06-30', contact: '+91-9820011223', cityId: cityData[0].id, status: 'active', createdAt: now, updatedAt: now },
      { id: 'drv-2', userId: null, name: 'Kiran Deshmukh', licenceNo: 'MH01-2019-004455', licenceClass: 'LMV', licenceExpiry: '2027-03-15', contact: '+91-9820044556', cityId: cityData[0].id, status: 'active', createdAt: now, updatedAt: now },
      { id: 'drv-3', userId: null, name: 'Amitabh Verma', licenceNo: 'MH12-2018-009988', licenceClass: 'HMV', licenceExpiry: '2028-11-20', contact: '+91-9822099887', cityId: cityData[1].id, status: 'active', createdAt: now, updatedAt: now },
    ];

    const start = new Date(Date.now() - 3600_000).toISOString();
    const end = new Date(Date.now() + 4 * 3600_000).toISOString();
    this.allocations = [
      { id: 'alc-1', vehicleId: 'veh-1', driverId: 'drv-1', cityId: cityData[0].id, startTs: start, endTs: end, status: 'active', createdBy: 'u-disp-mum', createdAt: now },
    ];

    this.routes = [
      { id: 'rte-1', allocationId: 'alc-1', status: 'in_progress', plannedEta: end, version: 1, updatedAt: now },
    ];

    this.stops = [
      { id: 'stp-1', routeId: 'rte-1', seq: 1, address: 'Andheri East Hub, Mumbai', lat: 19.1136, lon: 72.8697, plannedEta: new Date(Date.now() + 1800_000).toISOString(), status: 'pending' },
      { id: 'stp-2', routeId: 'rte-1', seq: 2, address: 'Bandra Kurla Complex, Mumbai', lat: 19.0653, lon: 72.8682, plannedEta: new Date(Date.now() + 3600_000).toISOString(), status: 'pending' },
    ];

    this.deliveries = [
      { id: 'dlv-1', stopId: 'stp-1', trackingCode: 'FF-TRK-1001', status: 'InTransit', statusTs: now, lat: 19.105, lon: 72.872, proofType: null, proofRef: null, updatedAt: now },
      { id: 'dlv-2', stopId: 'stp-2', trackingCode: 'FF-TRK-1002', status: 'Assigned', statusTs: now, lat: null, lon: null, proofType: null, proofRef: null, updatedAt: now },
    ];

    this.latestPositions.set('veh-1', {
      vehicleId: 'veh-1', cityId: cityData[0].id, plate: 'MH-01-AB-1001',
      lat: 19.105, lon: 72.872, speed: 38, heading: 185, deviceTs: now, receivedTs: now, status: 'moving',
    });
    this.latestPositions.set('veh-2', {
      vehicleId: 'veh-2', cityId: cityData[0].id, plate: 'MH-01-AB-1002',
      lat: 19.076, lon: 72.8777, speed: 0, heading: 0, deviceTs: now, receivedTs: now, status: 'idle',
    });
    this.latestPositions.set('veh-3', {
      vehicleId: 'veh-3', cityId: cityData[1].id, plate: 'MH-12-CD-2001',
      lat: 18.5204, lon: 73.8567, speed: 44, heading: 90, deviceTs: now, receivedTs: now, status: 'moving',
    });

    this.maintenanceTasks = [
      { id: 'mnt-1', vehicleId: 'veh-2', type: 'Routine 20,000 km Service', dueKm: 20000, dueDate: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10), completedAt: null, cost: null, status: 'scheduled', notes: 'Oil & brake inspection', createdAt: now },
    ];

    this.fuelEntries = [
      { id: 'fuel-1', vehicleId: 'veh-1', driverId: 'drv-1', liters: 45, cost: 4275, odometerKm: 41800, filledAt: now, source: 'manual' },
    ];
  }
}

export const store = new MemoryStore();
