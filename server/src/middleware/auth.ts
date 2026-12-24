import type { NextFunction, Request, Response } from 'express';
import { OrganizerProfile } from '../models/index.js';
import { verifyAccessToken, type AccessTokenPayload, type UserRole } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}

function extractAccessToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.gather_access as string | undefined;
  return cookieToken || null;
}

export function authenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractAccessToken(req);
  if (!token) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }
  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    next(new AppError(401, 'INVALID_TOKEN', 'Session expired or invalid token'));
  }
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractAccessToken(req);
  if (token) {
    try {
      req.user = verifyAccessToken(token);
    } catch {
      // Ignore invalid optional token
    }
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
      return;
    }
    next();
  };
}

export async function requireApprovedOrganizer(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }
  if (req.user.role === 'admin') {
    next();
    return;
  }
  if (req.user.role !== 'organizer') {
    next(new AppError(403, 'ORGANIZER_REQUIRED', 'Approved organizer access required'));
    return;
  }
  const profile = await OrganizerProfile.findOne({ userId: req.user.sub }).lean();
  if (!profile || profile.status !== 'APPROVED') {
    next(new AppError(403, 'ORGANIZER_NOT_APPROVED', 'Organizer profile is pending admin approval'));
    return;
  }
  next();
}
