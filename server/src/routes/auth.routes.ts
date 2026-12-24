import { Router, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { env, isProd } from '../config/env.js';
import { authenticate, type AuthenticatedRequest } from '../middleware/auth.js';
import { OrganizerProfile, User, type IUser } from '../models/index.js';
import {
  sha256Hex,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const applyOrganizerSchema = z.object({
  displayName: z.string().min(2).max(120),
  bio: z.string().min(10).max(1000),
  website: z.string().url().optional().or(z.literal('')),
});

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const common = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProd,
    path: '/',
  };
  res.cookie('gather_access', accessToken, { ...common, maxAge: 15 * 60 * 1000 });
  res.cookie('gather_refresh', refreshToken, {
    ...common,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

async function issueSessionTokens(user: IUser, res: Response) {
  const jti = nanoid(16);
  const accessToken = signAccessToken({
    sub: user._id.toString(),
    email: user.email,
    role: user.role,
    name: user.name,
  });
  const refreshToken = signRefreshToken({ sub: user._id.toString(), jti });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  user.refreshTokens = user.refreshTokens
    .filter((rt) => rt.expiresAt > now)
    .slice(-4);
  user.refreshTokens.push({ jti, tokenHash: sha256Hex(refreshToken), expiresAt });
  await user.save();

  setAuthCookies(res, accessToken, refreshToken);
  return { accessToken, refreshToken };
}

authRouter.post('/register', async (req, res, next) => {
  try {
    const body = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: body.email.toLowerCase() }).lean();
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      name: body.name,
      email: body.email.toLowerCase(),
      passwordHash,
      role: 'attendee',
    });

    const { accessToken } = await issueSessionTokens(user, res);
    res.status(201).json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
      },
      accessToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = await User.findOne({ email: body.email.toLowerCase() });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const { accessToken } = await issueSessionTokens(user, res);
    const organizerProfile = await OrganizerProfile.findOne({ userId: user._id }).lean();

    res.json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        organizerStatus: organizerProfile?.status ?? null,
      },
      accessToken,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const token = (req.cookies?.gather_refresh as string | undefined) || req.body?.refreshToken;
    if (!token) {
      throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token required');
    }
    const payload = verifyRefreshToken(token);
    const user = await User.findById(payload.sub);
    if (!user) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'User not found');
    }

    const tokenHash = sha256Hex(token);
    const matchIndex = user.refreshTokens.findIndex(
      (rt) => rt.jti === payload.jti && rt.tokenHash === tokenHash && rt.expiresAt > new Date(),
    );
    if (matchIndex === -1) {
      // Token reuse or expired -> revoke all active tokens
      user.refreshTokens = [];
      await user.save();
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token expired or revoked');
    }

    user.refreshTokens.splice(matchIndex, 1);
    const { accessToken } = await issueSessionTokens(user, res);
    res.json({ accessToken });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const refreshCookie = req.cookies?.gather_refresh as string | undefined;
    if (req.user && refreshCookie) {
      const hash = sha256Hex(refreshCookie);
      await User.updateOne(
        { _id: req.user.sub },
        { $pull: { refreshTokens: { tokenHash: hash } } },
      );
    }
    res.clearCookie('gather_access', { path: '/' });
    res.clearCookie('gather_refresh', { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await User.findById(req.user!.sub).select('-passwordHash -refreshTokens').lean();
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Account not found');
    }
    const organizerProfile = await OrganizerProfile.findOne({ userId: user._id }).lean();
    res.json({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        organizerProfile: organizerProfile
          ? {
              id: organizerProfile._id.toString(),
              displayName: organizerProfile.displayName,
              status: organizerProfile.status,
              rejectionReason: organizerProfile.rejectionReason,
            }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/apply-organizer',
  authenticate,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = applyOrganizerSchema.parse(req.body);
      const user = await User.findById(req.user!.sub);
      if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

      if (user.role === 'organizer' || user.role === 'admin') {
        throw new AppError(409, 'ALREADY_ORGANIZER', 'Your account already has organizer privileges');
      }

      const profile = await OrganizerProfile.findOneAndUpdate(
        { userId: user._id },
        {
          $set: {
            displayName: body.displayName,
            bio: body.bio,
            website: body.website || undefined,
            status: 'PENDING',
            rejectionReason: undefined,
          },
        },
        { upsert: true, new: true },
      );

      res.status(201).json({
        organizerProfile: {
          id: profile._id.toString(),
          displayName: profile.displayName,
          status: profile.status,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
