import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { hashSecret, store } from '../store/memoryStore.js';
import { recordAudit } from '../utils/audit.js';
import {
  AccountLockedError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../utils/errors.js';

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes per FR-05 & TC-S02

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/auth/login', (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError('Invalid email or password format', 'VALIDATION_ERROR', parsed.error.flatten());
    }

    const email = parsed.data.email.toLowerCase();
    const user = store.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !user.isActive) {
      throw new UnauthorizedError('Invalid credentials');
    }

    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      throw new AccountLockedError(user.lockedUntil);
    }

    // Reset expired lock
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() <= Date.now()) {
      user.lockedUntil = null;
      user.failedAttempts = 0;
    }

    const incomingHash = hashSecret(parsed.data.password);
    if (user.passwordHash !== incomingHash) {
      user.failedAttempts += 1;
      if (user.failedAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS).toISOString();
        recordAudit(user.id, 'ACCOUNT_LOCKED', 'user_profile', user.id, { attempts: user.failedAttempts });
        throw new AccountLockedError(user.lockedUntil);
      }
      throw new UnauthorizedError('Invalid credentials');
    }

    user.failedAttempts = 0;
    user.lockedUntil = null;

    const token = crypto.randomBytes(32).toString('hex');
    store.sessions.set(token, user.id);
    recordAudit(user.id, 'LOGIN', 'user_profile', user.id);

    const { passwordHash: _omit, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/logout', requireAuth, (req, res) => {
  const token = req.headers.authorization?.slice(7).trim();
  if (token) store.sessions.delete(token);
  res.json({ ok: true });
});

authRouter.get('/auth/me', requireAuth, (req, res) => {
  const { passwordHash: _omit, ...safeUser } = req.user!;
  res.json({ user: safeUser });
});

authRouter.patch('/auth/language', requireAuth, (req, res, next) => {
  try {
    const parsed = z.object({ lang: z.enum(['en', 'hi', 'mr']) }).safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Unsupported language');
    req.user!.preferredLang = parsed.data.lang;
    res.json({ preferredLang: req.user!.preferredLang });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/cities', requireAuth, (_req, res) => {
  res.json({ cities: store.cities });
});

// Admin User Management (FF-SRS-001 §2.3)
const createUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2),
  password: z.string().min(8),
  role: z.enum(['system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer', 'driver', 'customer_service']),
  cityId: z.string().nullable().optional(),
});

authRouter.get('/admin/users', requireAuth, requireRole('system_admin'), (_req, res) => {
  res.json({
    users: store.users.map(({ passwordHash: _omit, ...u }) => u),
  });
});

authRouter.post('/admin/users', requireAuth, requireRole('system_admin'), (req, res, next) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Invalid user data', 'VALIDATION_ERROR', parsed.error.flatten());
    if (store.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
      throw new ConflictError('User with this email already exists');
    }
    const user = {
      id: crypto.randomUUID(),
      email: parsed.data.email.toLowerCase(),
      fullName: parsed.data.fullName,
      role: parsed.data.role,
      cityId: parsed.data.cityId ?? null,
      failedAttempts: 0,
      lockedUntil: null,
      preferredLang: 'en' as const,
      isActive: true,
      passwordHash: hashSecret(parsed.data.password),
    };
    store.users.push(user);
    recordAudit(req.user!.id, 'USER_CREATED', 'user_profile', user.id, { role: user.role, cityId: user.cityId });
    const { passwordHash: _omit, ...safeUser } = user;
    res.status(201).json({ user: safeUser });
  } catch (err) {
    next(err);
  }
});

authRouter.patch('/admin/users/:id', requireAuth, requireRole('system_admin'), (req, res, next) => {
  try {
    const user = store.users.find((u) => u.id === req.params.id);
    if (!user) throw new NotFoundError('User not found');
    const parsed = z
      .object({
        role: z.enum(['system_admin', 'fleet_manager', 'dispatcher', 'maintenance_officer', 'driver', 'customer_service']).optional(),
        cityId: z.string().nullable().optional(),
        isActive: z.boolean().optional(),
        unlock: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Invalid update payload');

    if (parsed.data.role) user.role = parsed.data.role;
    if (parsed.data.cityId !== undefined) user.cityId = parsed.data.cityId;
    if (parsed.data.isActive !== undefined) user.isActive = parsed.data.isActive;
    if (parsed.data.unlock) {
      user.failedAttempts = 0;
      user.lockedUntil = null;
    }
    recordAudit(req.user!.id, 'USER_UPDATED', 'user_profile', user.id, parsed.data);
    const { passwordHash: _omit, ...safeUser } = user;
    res.json({ user: safeUser });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/admin/audit-logs', requireAuth, requireRole('system_admin', 'fleet_manager'), (_req, res) => {
  res.json({ auditLogs: store.auditLogs.slice(0, 200) });
});
