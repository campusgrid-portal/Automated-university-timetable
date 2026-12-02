import type { NextFunction, Request, Response } from 'express';
import { findAdminSessionInDb } from '../db/repository.ts';
import type { DepartmentAdminPermissions, RbacRole } from '../types/timetable.ts';

export interface AdminContext {
  token: string;
  adminUserId: string;
  rbacRole: Extract<RbacRole, 'SUPER_ADMIN' | 'DEPARTMENT_ADMIN'>;
  fullName: string;
  departmentId: string;
  departmentName: string;
  allowedDepartmentIds: string[];
  permissions: DepartmentAdminPermissions;
  isRegistrar: boolean;
  uid?: string;
  email?: string;
}

export interface AuthRequest extends Request {
  adminContext?: AdminContext;
}

export const MOBILE_ADMIN_BLOCK_MESSAGE =
  'Admin management runs on the Website. Open the Website on desktop to perform administrative actions; the Mobile App is reserved for Teachers and Students.';

const MOBILE_UA_REGEX =
  /Android.*Mobile|Android.*; wv\)|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i;

export function isMobileRequest(req: Request): boolean {
  const clientHeader = String(req.headers['x-campusgrid-client'] || '').toLowerCase();
  if (clientHeader === 'mobile') return true;
  if (clientHeader === 'desktop') return false;

  const secMobile = String(req.headers['sec-ch-ua-mobile'] || '');
  if (secMobile === '?1') return true;

  const ua = String(req.headers['user-agent'] || '');
  return MOBILE_UA_REGEX.test(ua);
}

export async function resolveAdminContext(req: Request): Promise<AdminContext | null> {
  if (isMobileRequest(req)) {
    return null;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    return await findAdminSessionInDb(token);
  } catch (err) {
    console.error('Session lookup failed:', err);
    return null;
  }
}

export async function resolveAdminContextAllowMobile(req: Request): Promise<AdminContext | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    return await findAdminSessionInDb(token);
  } catch (err) {
    console.error('Mobile emergency session lookup failed:', err);
    return null;
  }
}

export function canAccessDepartment(ctx: AdminContext, departmentId?: string | null): boolean {
  if (!departmentId) return false;
  if (ctx.rbacRole === 'SUPER_ADMIN' || ctx.isRegistrar || ctx.allowedDepartmentIds.includes('*')) {
    return true;
  }
  return ctx.allowedDepartmentIds.includes(departmentId);
}

export function getAuthorizedDepartmentIds(ctx: AdminContext): string[] | null {
  if (ctx.rbacRole === 'SUPER_ADMIN' || ctx.isRegistrar || ctx.allowedDepartmentIds.includes('*')) {
    return null;
  }
  return ctx.allowedDepartmentIds;
}

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (isMobileRequest(req)) {
    res.status(403).json({
      error: MOBILE_ADMIN_BLOCK_MESSAGE,
      desktopOnly: true,
    });
    return;
  }

  const ctx = await resolveAdminContext(req);
  if (!ctx) {
    res.status(401).json({ error: 'Admin sign-in is required to modify timetable data.' });
    return;
  }
  req.adminContext = ctx;
  next();
};

export const requireSuperAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await requireAdmin(req, res, () => {
    const ctx = req.adminContext;
    if (!ctx || (ctx.rbacRole !== 'SUPER_ADMIN' && !ctx.isRegistrar)) {
      res.status(403).json({
        error: 'Super Admin privileges are required for university-wide administrative actions.',
      });
      return;
    }
    next();
  });
};

export function requirePermission(perm: keyof DepartmentAdminPermissions) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    await requireAdmin(req, res, () => {
      const ctx = req.adminContext;
      if (!ctx) return;
      if (ctx.rbacRole === 'SUPER_ADMIN' || ctx.isRegistrar || ctx.permissions[perm]) {
        next();
        return;
      }
      res.status(403).json({
        error: `Your administrator account does not have permission (${perm}) for this operation.`,
      });
    });
  };
}
