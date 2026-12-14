import type { NextFunction, Request, Response } from 'express';
import { store } from '../store/memoryStore.js';
import { getSupabaseAdmin } from '../store/supabaseClient.js';
import type { UserProfile, UserRole } from '../types/domain.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing Bearer token');
    }
    const token = header.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Empty Bearer token');
    }

    // 1. Check local session store (used in tests and local demo mode)
    const userId = store.sessions.get(token);
    if (userId) {
      const profile = store.users.find((u) => u.id === userId && u.isActive);
      if (!profile) throw new UnauthorizedError('Invalid or inactive user');
      req.user = profile;
      next();
      return;
    }

    // 2. Fallback to Supabase Auth JWT verification when configured
    const sb = getSupabaseAdmin();
    if (sb) {
      const { data, error } = await sb.auth.getUser(token);
      if (error || !data.user) {
        throw new UnauthorizedError('Invalid or expired token');
      }
      const profile = store.users.find((u) => u.id === data.user.id);
      if (profile && profile.isActive) {
        req.user = profile;
        next();
        return;
      }
    }

    throw new UnauthorizedError('Invalid or expired token');
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError());
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError(`Role '${req.user.role}' is not permitted for this action`));
      return;
    }
    next();
  };
}

/**
 * Enforces city-scoping per FR-05 & TC-S04:
 * - system_admin and customer_service (read-only deliveries) are cross-city
 * - fleet_manager, dispatcher, maintenance_officer are scoped to their assigned cityId
 */
export function assertCityAccess(user: UserProfile, targetCityId: string): void {
  if (user.role === 'system_admin') return;
  if (user.cityId && user.cityId !== targetCityId) {
    throw new ForbiddenError('Access denied for data outside your assigned city');
  }
}
