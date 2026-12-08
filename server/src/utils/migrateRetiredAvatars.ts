import { RETIRED_COSMETIC_IDS } from '@kidsapp/shared';
import { User } from '../models/User';

/**
 * Retired avatars stay with the kids who have them. Free ones (e.g. classic-noob) could be worn
 * without owning them, so a kid wearing one gets it added to `ownedCosmetics` before the
 * "owned only" rule applies. Idempotent: only kids wearing a retired avatar they don't own match.
 */
export async function migrateRetiredAvatars() {
  const wearing = await User.find(
    { role: 'kid', avatar: { $in: RETIRED_COSMETIC_IDS } },
    { _id: 1, avatar: 1, ownedCosmetics: 1 }
  ).lean();
  let fixed = 0;
  for (const kid of wearing) {
    if ((kid.ownedCosmetics ?? []).includes(kid.avatar)) continue;
    await User.updateOne({ _id: kid._id }, { $addToSet: { ownedCosmetics: kid.avatar } });
    fixed += 1;
  }
  if (fixed) console.log(`migrateRetiredAvatars: ${fixed} kids keep their retired avatar`);
}
