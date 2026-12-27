import { Types } from 'mongoose';
import { Family } from '../models/Family';
import { User } from '../models/User';
import { Task } from '../models/Task';
import { TaskCompletion } from '../models/TaskCompletion';
import { TaskTemplate } from '../models/TaskTemplate';
import { Reward } from '../models/Reward';
import { Redemption } from '../models/Redemption';
import { PointTransaction } from '../models/PointTransaction';
import { PushToken } from '../models/PushToken';
import { DailyWordClaim } from '../models/DailyWordClaim';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { ShopDailyDeal } from '../models/ShopDailyDeal';
import { FamilyChallenge } from '../models/FamilyChallenge';
import { FamilyLearningPack } from '../models/FamilyLearningPack';
import { FamilyHiddenLearningPack } from '../models/FamilyHiddenLearningPack';
import { LearningAssignment } from '../models/LearningAssignment';
import { LearningPackSettings } from '../models/LearningPackSettings';
import { LearningProgress } from '../models/LearningProgress';
import { KidAlbum, KidPet, WordGame, DailyLesson, WelcomeQuest } from '../models/KidPlay';
import { BossWeek, Duel, FamilyRiddle, StickerTrade } from '../models/FamilyPlay';

/** Play-layer (2.5) state: album, pet, word games, daily lessons, first-week quest. */
function deletePlayData(filter: { kidId: Types.ObjectId } | { familyId: Types.ObjectId }) {
  return [
    KidAlbum.deleteMany(filter),
    FamilyRiddle.deleteMany(filter),
    KidPet.deleteMany(filter),
    WordGame.deleteMany(filter),
    DailyLesson.deleteMany(filter),
    WelcomeQuest.deleteMany(filter),
  ];
}

/** Removes one kid and everything that belongs only to them. */
export async function deleteKidData(familyId: string, kidId: string) {
  const fid = new Types.ObjectId(familyId);
  const kid = new Types.ObjectId(kidId);
  const tasks = await Task.find({ familyId: fid, assignedTo: kid }).select('_id');
  const taskIds = tasks.map((t) => t._id);
  await Promise.all([
    TaskCompletion.deleteMany({ familyId: fid, $or: [{ kidId: kid }, { taskId: { $in: taskIds } }] }),
    Task.deleteMany({ _id: { $in: taskIds } }),
    Redemption.deleteMany({ familyId: fid, kidId: kid }),
    PointTransaction.deleteMany({ familyId: fid, kidId: kid }),
    PushToken.deleteMany({ userId: kid }),
    DailyWordClaim.deleteMany({ familyId: fid, kidId: kid }),
    DailyRiddleClaim.deleteMany({ familyId: fid, kidId: kid }),
    ShopDailyDeal.deleteMany({ familyId: fid, kidId: kid }),
    LearningAssignment.deleteMany({ familyId: fid, kidId: kid }),
    LearningProgress.deleteMany({ familyId: fid, kidId: kid }),
    Duel.deleteMany({ familyId: fid, $or: [{ fromId: kid }, { toId: kid }] }),
    StickerTrade.deleteMany({ familyId: fid, $or: [{ fromId: kid }, { toId: kid }] }),
    ...deletePlayData({ kidId: kid }),
  ]);
  await User.deleteOne({ _id: kid, familyId: fid, role: 'kid' });
}

/** Removes a whole family: all parents, kids and family-scoped data. */
export async function deleteFamilyData(familyId: string) {
  const fid = new Types.ObjectId(familyId);
  const users = await User.find({ familyId: fid }).select('_id');
  const userIds = users.map((u) => u._id);
  await Promise.all([
    Task.deleteMany({ familyId: fid }),
    TaskCompletion.deleteMany({ familyId: fid }),
    TaskTemplate.deleteMany({ familyId: fid }),
    Reward.deleteMany({ familyId: fid }),
    Redemption.deleteMany({ familyId: fid }),
    PointTransaction.deleteMany({ familyId: fid }),
    PushToken.deleteMany({ $or: [{ familyId: fid }, { userId: { $in: userIds } }] }),
    DailyWordClaim.deleteMany({ familyId: fid }),
    DailyRiddleClaim.deleteMany({ familyId: fid }),
    ShopDailyDeal.deleteMany({ familyId: fid }),
    FamilyChallenge.deleteMany({ familyId: fid }),
    Duel.deleteMany({ familyId: fid }),
    StickerTrade.deleteMany({ familyId: fid }),
    BossWeek.deleteMany({ familyId: fid }),
    FamilyLearningPack.deleteMany({ familyId: fid }),
    FamilyHiddenLearningPack.deleteMany({ familyId: fid }),
    LearningAssignment.deleteMany({ familyId: fid }),
    LearningPackSettings.deleteMany({ familyId: fid }),
    LearningProgress.deleteMany({ familyId: fid }),
    ...deletePlayData({ familyId: fid }),
  ]);
  await User.deleteMany({ familyId: fid });
  await Family.deleteOne({ _id: fid });
}

/**
 * Deletes a parent account. When another parent remains, only this parent leaves the family;
 * otherwise the entire family (kids included) is deleted.
 */
export async function deleteParentAccount(parentId: string, familyId: string): Promise<'left' | 'family'> {
  const family = await Family.findById(familyId);
  const others = (family?.parentIds ?? []).filter((id) => id.toString() !== parentId);
  if (family && others.length > 0) {
    family.parentIds = others;
    if (family.parentId?.toString() === parentId) family.parentId = others[0];
    await family.save();
    await PushToken.deleteMany({ userId: new Types.ObjectId(parentId) });
    await User.deleteOne({ _id: parentId, role: 'parent' });
    return 'left';
  }
  await deleteFamilyData(familyId);
  return 'family';
}
