import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {
  UI_THEME_IDS,
  AVATARS,
  DEFAULT_PARENT_THEME_ID,
  isAllowedParentAvatar,
  isRetiredCosmetic,
  MAX_HERO_LINE,
  MIN_PASSWORD_LENGTH,
  isPremiumTheme,
  GOOGLE_TOKEN_INVALID_CODE,
} from '@kidsapp/shared';
import { Types } from 'mongoose';
import { Family } from '../models/Family';
import { User, IUser } from '../models/User';
import { formatUser } from '../utils/format';
import { processDailyLogin, grantStarterAvatarGift } from '../services/gamification';
import { authenticate, requireParent } from '../middleware/auth';
import { getFamilyLimits, sendPremiumRequired } from '../services/entitlements';
import { deleteParentAccount } from '../services/accountDeletion';
import { isMailerConfigured, resetCodeEmail, sendMail } from '../services/mailer';
import { isGoogleAuthConfigured, verifyGoogleIdToken } from '../services/googleAuth';
import {
  generateUniqueInviteCode,
  normalizeInviteCode,
  MAX_PARENTS_PER_FAMILY,
} from '../utils/inviteCode';
import { readAttribution, readReferralCode, type StoredAttribution } from '../utils/attribution';
import { referralForSignup } from '../services/referrals';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

function signToken(userId: string, role: 'parent' | 'kid', familyId: string) {
  return jwt.sign({ userId, role, familyId }, process.env.JWT_SECRET!, { expiresIn: '30d' });
}

/** Case-insensitive lookup that still finds legacy mixed-case rows. */
async function findParentByEmail(email: string) {
  const exact = await User.findOne({ email, role: 'parent' });
  if (exact) return exact;
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return User.findOne({ email: new RegExp(`^${escaped}$`, 'i'), role: 'parent' });
}

interface NewParentInput {
  email: string;
  displayName: string;
  passwordHash?: string;
  googleId?: string;
  /** Starts a new family. */
  familyName?: string;
  /** Joins an existing family instead (takes precedence over familyName). */
  inviteCode?: string;
  /** Stored on a new family only (a parent joining a family doesn't change where it came from). */
  signup?: StoredAttribution;
  /** Another family's referral code from the share link (new family only). */
  referralCode?: string;
}

type CreateParentResult = { ok: true; parent: IUser } | { ok: false; error: string };

/** Creates a parent and either a new free family or a seat in an existing one (max 2 parents). */
async function createParentAccount(input: NewParentInput): Promise<CreateParentResult> {
  const now = new Date();
  const base = {
    role: 'parent' as const,
    displayName: input.displayName,
    email: input.email,
    ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
    ...(input.googleId ? { googleId: input.googleId } : {}),
    avatar: '👨‍👩‍👧‍👦',
    uiTheme: DEFAULT_PARENT_THEME_ID,
    acceptedTermsAt: now,
    lastLoginAt: now,
  };

  if (input.inviteCode) {
    const family = await Family.findOne({ inviteCode: normalizeInviteCode(input.inviteCode) });
    if (!family) return { ok: false, error: 'קוד הזמנה לא תקין' };

    const parent = await User.create({ ...base, familyId: family._id });
    const updated = await Family.findOneAndUpdate(
      {
        _id: family._id,
        $expr: { $lt: [{ $size: '$parentIds' }, MAX_PARENTS_PER_FAMILY] },
      },
      { $push: { parentIds: parent._id } },
      { new: true }
    );
    if (!updated) {
      await User.deleteOne({ _id: parent._id });
      return { ok: false, error: 'המשפחה כבר מלאה (2 הורים)' };
    }
    return { ok: true, parent };
  }

  const referral = await referralForSignup(input.referralCode);
  const parent = await User.create({ ...base, familyId: new Types.ObjectId() });
  const family = await Family.create({
    name: input.familyName,
    parentId: parent._id,
    parentIds: [parent._id],
    inviteCode: await generateUniqueInviteCode(),
    plan: 'free',
    ...(input.signup ? { signup: input.signup } : {}),
    ...(referral ? { referral } : {}),
  });
  parent.familyId = family._id;
  await parent.save();
  return { ok: true, parent };
}

function authPayload(parent: IUser) {
  return {
    token: signToken(parent._id.toString(), 'parent', parent.familyId.toString()),
    user: formatUser(parent),
  };
}

router.post('/parent/register', async (req: Request, res: Response) => {
  try {
    const { password, inviteCode } = req.body;
    const email = normalizeEmail(req.body.email);
    const displayName = String(req.body.displayName ?? '').trim();
    const familyName = String(req.body.familyName ?? '').trim();
    const joiningFamily = Boolean(inviteCode);

    if (!email || !password || !displayName) {
      return res.status(400).json({ error: 'חסרים שדות חובה' });
    }

    if (!joiningFamily && !familyName) {
      return res.status(400).json({ error: 'חסרים שדות חובה' });
    }

    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'כתובת האימייל לא תקינה' });
    }

    if (String(password).length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `הסיסמה צריכה לפחות ${MIN_PASSWORD_LENGTH} תווים` });
    }

    const existing = await findParentByEmail(email);
    if (existing) {
      return res.status(400).json({ error: 'אימייל כבר קיים במערכת' });
    }

    const result = await createParentAccount({
      email,
      displayName,
      passwordHash: await bcrypt.hash(String(password), 10),
      familyName: joiningFamily ? undefined : familyName,
      inviteCode: joiningFamily ? String(inviteCode) : undefined,
      signup: readAttribution(req),
      referralCode: readReferralCode(req),
    });
    if (!result.ok) return res.status(400).json({ error: result.error });

    res.status(201).json(authPayload(result.parent));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שגיאה בהרשמה' });
  }
});

/**
 * Sign in or sign up with Google. Body: `{ credential }` (a Google ID token) and, to create an
 * account, `displayName` plus `familyName` or `inviteCode`.
 * - Known Google account, or a parent with the same (Google-verified) email → signs in, linking
 *   the Google account to that parent.
 * - Unknown and no family details → `{ needsSignup, email, name }` so the app can ask for them.
 */
router.post('/google', async (req: Request, res: Response) => {
  try {
    if (!isGoogleAuthConfigured()) {
      return res.status(503).json({ error: 'ההתחברות עם Google עדיין לא זמינה' });
    }
    const identity = await verifyGoogleIdToken(req.body.credential);
    if (!identity) {
      return res.status(401).json({
        error: 'ההתחברות עם Google נכשלה או שפג תוקפה. נסו שוב.',
        code: GOOGLE_TOKEN_INVALID_CODE,
      });
    }

    let parent = await User.findOne({ googleId: identity.googleId });
    if (parent && parent.role !== 'parent') {
      return res.status(403).json({ error: 'רק הורים יכולים להתחבר עם Google' });
    }
    if (!parent) {
      const byEmail = await findParentByEmail(identity.email);
      if (byEmail?.googleId && byEmail.googleId !== identity.googleId) {
        return res.status(409).json({ error: 'האימייל הזה כבר מחובר לחשבון Google אחר' });
      }
      if (byEmail) {
        byEmail.googleId = identity.googleId;
        parent = byEmail;
      }
    }

    if (parent) {
      parent.lastLoginAt = new Date();
      await parent.save();
      return res.json({ ...authPayload(parent), created: false });
    }

    const familyName = String(req.body.familyName ?? '').trim();
    const inviteCode = String(req.body.inviteCode ?? '').trim();
    if (!familyName && !inviteCode) {
      return res.json({ needsSignup: true, email: identity.email, name: identity.name });
    }

    const result = await createParentAccount({
      email: identity.email,
      displayName: String(req.body.displayName ?? '').trim().slice(0, 40) || identity.name,
      googleId: identity.googleId,
      familyName: inviteCode ? undefined : familyName,
      inviteCode: inviteCode || undefined,
      signup: readAttribution(req),
      referralCode: readReferralCode(req),
    });
    if (!result.ok) return res.status(400).json({ error: result.error });

    res.status(201).json({ ...authPayload(result.parent), created: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שגיאה בהתחברות עם Google' });
  }
});

router.post('/parent/login', async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password ?? '');
    if (!email || !password) {
      return res.status(400).json({ error: 'נא למלא אימייל וסיסמה' });
    }
    const parent = await findParentByEmail(email);

    if (parent && !parent.passwordHash && parent.googleId) {
      return res.status(401).json({ error: 'לחשבון הזה נכנסים עם Google. לחצו על "המשך עם Google".' });
    }
    if (!parent || !parent.passwordHash) {
      return res.status(401).json({ error: 'אימייל או סיסמה שגויים' });
    }

    const valid = await bcrypt.compare(password, parent.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'אימייל או סיסמה שגויים' });
    }

    await User.updateOne({ _id: parent._id }, { $set: { lastLoginAt: new Date() } });

    const token = jwt.sign(
      { userId: parent._id.toString(), role: 'parent', familyId: parent.familyId.toString() },
      process.env.JWT_SECRET!,
      { expiresIn: '30d' }
    );

    res.json({ token, user: formatUser(parent) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שגיאה בהתחברות' });
  }
});

router.post('/kid/login', async (req: Request, res: Response) => {
  try {
    const { username, pin, familyCode } = req.body;

    if (!username || !pin || !familyCode) {
      return res.status(400).json({ error: 'קוד משפחה, שם משתמש ו-PIN נדרשים' });
    }

    const code = normalizeInviteCode(String(familyCode));
    const family = await Family.findOne({ inviteCode: code });
    if (!family) {
      return res.status(401).json({ error: 'קוד משפחה, שם משתמש או PIN שגויים' });
    }

    const kid = await User.findOne({
      username: String(username).trim(),
      role: 'kid',
      familyId: family._id,
    });
    if (!kid || !kid.pinHash) {
      return res.status(401).json({ error: 'קוד משפחה, שם משתמש או PIN שגויים' });
    }

    const valid = await bcrypt.compare(String(pin), kid.pinHash);
    if (!valid) {
      return res.status(401).json({ error: 'קוד משפחה, שם משתמש או PIN שגויים' });
    }

    const { dailyGiftAvailable, dailyGiftType } = await processDailyLogin(kid);
    const { expireShopRental } = await import('../services/shopFreebies');
    await expireShopRental(kid);
    const avatarGift = await grantStarterAvatarGift(kid);
    if (avatarGift.notified) {
      const { pushAvatarShopGift } = await import('../services/push');
      pushAvatarShopGift(kid._id.toString());
    }

    const token = jwt.sign(
      { userId: kid._id.toString(), role: 'kid', familyId: kid.familyId.toString() },
      process.env.JWT_SECRET!,
      { expiresIn: '30d' }
    );

    res.json({
      token,
      user: formatUser(kid),
      dailyGiftAvailable,
      dailyGiftType,
      avatarGiftJustUnlocked: avatarGift.notified,
      /** @deprecated use dailyGiftAvailable */
      dailyStarAvailable: dailyGiftAvailable,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שגיאה בהתחברות' });
  }
});

router.get('/me', authenticate, async (req: Request, res: Response) => {
  const user = await User.findById(req.user!.userId);
  if (!user) return res.status(404).json({ error: 'משתמש לא נמצא' });

  let avatarGiftJustUnlocked = false;
  if (user.role === 'kid') {
    const { expireShopRental } = await import('../services/shopFreebies');
    await expireShopRental(user);
    const avatarGift = await grantStarterAvatarGift(user);
    avatarGiftJustUnlocked = avatarGift.notified;
    if (avatarGift.notified) {
      const { pushAvatarShopGift } = await import('../services/push');
      pushAvatarShopGift(user._id.toString());
    }
  }

  res.json({ user: formatUser(user), avatarGiftJustUnlocked });
});

router.patch('/me', authenticate, async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.user!.userId);
    if (!user) return res.status(404).json({ error: 'משתמש לא נמצא' });

    const { uiTheme, displayName, avatar, heroLine } = req.body;

    if (displayName !== undefined) {
      const name = String(displayName).trim();
      if (!name) {
        return res.status(400).json({ error: 'שם תצוגה לא יכול להיות ריק' });
      }
      user.displayName = name;
    }

    if (avatar !== undefined) {
      if (user.role === 'parent' ? !isAllowedParentAvatar(avatar) : !AVATARS.includes(avatar)) {
        return res.status(400).json({ error: 'אווטאר לא תקין' });
      }
      if (isRetiredCosmetic(String(avatar)) && user.avatar !== avatar) {
        return res.status(400).json({ error: 'הדמות הזאת כבר לא זמינה' });
      }
      user.avatar = avatar;
    }

    if (heroLine !== undefined) {
      if (user.role !== 'kid') {
        return res.status(400).json({ error: 'רק ילד יכול לעדכן משפט בדשבורד' });
      }
      const line = String(heroLine).trim().slice(0, MAX_HERO_LINE);
      user.heroLine = line;
    }

    if (uiTheme !== undefined) {
      if (!UI_THEME_IDS.includes(uiTheme)) {
        return res.status(400).json({ error: 'ערכת עיצוב לא תקינה' });
      }
      if (uiTheme !== user.uiTheme && isPremiumTheme(uiTheme)) {
        const { limits } = await getFamilyLimits(user.familyId.toString());
        if (!limits.premiumThemes) {
          return sendPremiumRequired(res, 'themes', 'העולם הזה שמור למשפחות פרימיום.');
        }
      }
      user.uiTheme = uiTheme;
    }

    await user.save();
    res.json({ user: formatUser(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שגיאה בעדכון פרופיל' });
  }
});

// ─── Password reset (parents) ────────────────────────────────────────────────

const RESET_TTL_MS = 15 * 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;

router.post('/password/forgot', async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'כתובת האימייל לא תקינה' });
    }
    if (!isMailerConfigured() && process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        error: `איפוס סיסמה במייל עדיין לא זמין. כתבו לנו: ${process.env.SUPPORT_EMAIL || 'support@kids.synaboard.com'}`,
      });
    }
    const parent = await findParentByEmail(email);
    if (parent) {
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      parent.passwordResetHash = await bcrypt.hash(code, 10);
      parent.passwordResetExpires = new Date(Date.now() + RESET_TTL_MS);
      parent.passwordResetAttempts = 0;
      await parent.save();
      const mail = resetCodeEmail(code);
      await sendMail(parent.email!, mail.subject, mail.html, mail.text);
    }
    // Same answer whether or not the email exists (no account enumeration).
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שליחת הקוד נכשלה. נסו שוב בעוד רגע.' });
  }
});

router.post('/password/reset', async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body.email);
    const code = String(req.body.code ?? '').trim();
    const password = String(req.body.password ?? '');
    if (!email || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ error: 'הקוד צריך להיות 6 ספרות' });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `הסיסמה צריכה לפחות ${MIN_PASSWORD_LENGTH} תווים` });
    }
    const parent = await findParentByEmail(email);
    const invalid = () => res.status(400).json({ error: 'הקוד שגוי או שפג תוקפו. בקשו קוד חדש.' });
    if (!parent?.passwordResetHash || !parent.passwordResetExpires) return invalid();
    if (parent.passwordResetExpires.getTime() < Date.now()) return invalid();
    if ((parent.passwordResetAttempts ?? 0) >= RESET_MAX_ATTEMPTS) return invalid();

    const ok = await bcrypt.compare(code, parent.passwordResetHash);
    if (!ok) {
      parent.passwordResetAttempts = (parent.passwordResetAttempts ?? 0) + 1;
      await parent.save();
      return invalid();
    }

    parent.passwordHash = await bcrypt.hash(password, 10);
    parent.passwordResetHash = undefined;
    parent.passwordResetExpires = undefined;
    parent.passwordResetAttempts = undefined;
    parent.lastLoginAt = new Date();
    await parent.save();

    const token = signToken(parent._id.toString(), 'parent', parent.familyId.toString());
    res.json({ token, user: formatUser(parent) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'איפוס הסיסמה נכשל' });
  }
});

router.post('/password/change', authenticate, requireParent, async (req: Request, res: Response) => {
  try {
    const current = String(req.body.currentPassword ?? '');
    const next = String(req.body.newPassword ?? '');
    if (next.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `הסיסמה צריכה לפחות ${MIN_PASSWORD_LENGTH} תווים` });
    }
    const parent = await User.findById(req.user!.userId);
    if (!parent) return res.status(404).json({ error: 'משתמש לא נמצא' });
    if (!parent.passwordHash) {
      return res.status(400).json({ error: 'לחשבון הזה אין סיסמה (כניסה עם Google). אפשר ליצור סיסמה דרך "שכחתי סיסמה".' });
    }
    if (!(await bcrypt.compare(current, parent.passwordHash))) {
      return res.status(400).json({ error: 'הסיסמה הנוכחית שגויה' });
    }
    parent.passwordHash = await bcrypt.hash(next, 10);
    await parent.save();
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'שינוי הסיסמה נכשל' });
  }
});

// ─── Account deletion (required by Google Play / App Store) ─────────────────

router.delete('/me', authenticate, requireParent, async (req: Request, res: Response) => {
  try {
    const parent = await User.findById(req.user!.userId);
    if (!parent || (!parent.passwordHash && !parent.googleId)) {
      return res.status(404).json({ error: 'משתמש לא נמצא' });
    }
    // Confirm with the password, or (accounts linked to Google) a fresh Google sign-in.
    const password = String(req.body?.password ?? '');
    const googleCredential = req.body?.googleCredential;
    if (googleCredential && parent.googleId) {
      const identity = await verifyGoogleIdToken(googleCredential);
      if (identity?.googleId !== parent.googleId) {
        return res.status(400).json({ error: 'האישור עם Google נכשל. בחרו את החשבון שמחובר לאפליקציה.' });
      }
    } else if (!parent.passwordHash || !(await bcrypt.compare(password, parent.passwordHash))) {
      return res.status(400).json({ error: parent.passwordHash ? 'הסיסמה שגויה' : 'נדרש אישור עם Google' });
    }
    const result = await deleteParentAccount(parent._id.toString(), parent.familyId.toString());
    res.json({ ok: true, deleted: result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'מחיקת החשבון נכשלה' });
  }
});

export default router;
