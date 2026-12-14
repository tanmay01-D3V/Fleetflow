export type UserRole =
  | 'system_admin'
  | 'fleet_manager'
  | 'dispatcher'
  | 'maintenance_officer'
  | 'driver'
  | 'customer_service';

export type VehicleStatus = 'active' | 'inactive' | 'retired' | 'maintenance';
export type AllocationStatus = 'active' | 'completed' | 'cancelled';
export type DeliveryStatus = 'Assigned' | 'PickedUp' | 'InTransit' | 'Delivered' | 'Failed';
export type LanguageCode = 'en' | 'hi' | 'mr';

export interface City {
  id: string;
  name: string;
  code: string;
  centerLat: number;
  centerLon: number;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  cityId: string | null;
  failedAttempts: number;
  lockedUntil: string | null;
  preferredLang: LanguageCode;
  isActive: boolean;
  passwordHash?: string; // Used in local/demo auth store when Supabase Auth is not configured
}

export interface GpsDevice {
  id: string;
  deviceUid: string;
  tokenHash: string;
  battery: number | null;
  lastSeenAt: string | null;
  status: 'active' | 'inactive' | 'revoked';
}

export interface Vehicle {
  id: string;
  plate: string;
  vin: string;
  type: string;
  capacity: number;
  cityId: string;
  status: VehicleStatus;
  deviceId: string | null;
  odometerKm: number;
  maintenanceBlocked: boolean;
  isOnDuty: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Driver {
  id: string;
  userId: string | null;
  name: string;
  licenceNo: string;
  licenceClass: string;
  licenceExpiry: string; // YYYY-MM-DD
  contact: string;
  cityId: string;
  status: 'active' | 'inactive' | 'suspended';
  createdAt: string;
  updatedAt: string;
}

export interface Allocation {
  id: string;
  vehicleId: string;
  driverId: string;
  cityId: string;
  startTs: string;
  endTs: string;
  status: AllocationStatus;
  createdBy: string | null;
  createdAt: string;
}

export interface Route {
  id: string;
  allocationId: string;
  status: 'planned' | 'in_progress' | 'completed' | 'cancelled';
  plannedEta: string | null;
  version: number;
  updatedAt: string;
}

export interface Stop {
  id: string;
  routeId: string;
  seq: number;
  address: string;
  lat: number;
  lon: number;
  plannedEta: string | null;
  status: 'pending' | 'completed' | 'failed';
}

export interface Delivery {
  id: string;
  stopId: string;
  trackingCode: string;
  status: DeliveryStatus;
  statusTs: string;
  lat: number | null;
  lon: number | null;
  proofType: 'photo' | 'otp' | null;
  proofRef: string | null;
  otpHash?: string | null;
  updatedAt: string;
}

export interface LocationUpdate {
  vehicleId: string;
  deviceTs: string;
  receivedTs: string;
  lat: number;
  lon: number;
  speed: number;
  heading: number;
  validFlag: boolean;
}

export type GpsRejectionReason = 'RANGE' | 'TIMESTAMP' | 'JUMP' | 'DUPLICATE' | 'SCHEMA' | 'AUTH';

export interface GpsRejectionLog {
  id: string;
  deviceUid: string | null;
  vehicleId: string | null;
  reasonCode: GpsRejectionReason;
  rawPayload: unknown;
  createdAt: string;
}

export interface MaintenanceTask {
  id: string;
  vehicleId: string;
  type: string;
  dueKm: number | null;
  dueDate: string | null;
  completedAt: string | null;
  cost: number | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'overdue';
  notes: string | null;
  createdAt: string;
}

export interface FuelEntry {
  id: string;
  vehicleId: string;
  driverId: string | null;
  liters: number;
  cost: number;
  odometerKm: number;
  filledAt: string;
  source: 'manual' | 'fuel_card_csv';
}

export interface Alert {
  id: string;
  vehicleId: string;
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  raisedAt: string;
  clearedAt: string | null;
  acknowledgedBy: string | null;
}

export interface AuditLog {
  id: string;
  userId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  details: Record<string, unknown> | null;
  ts: string;
}

export interface NotificationLog {
  id: string;
  userId: string | null;
  channel: 'push' | 'sms' | 'email' | 'in_app';
  payload: Record<string, unknown>;
  status: 'pending' | 'sent' | 'failed';
  attempts: number;
  createdAt: string;
}
