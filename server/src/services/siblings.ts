/** How one kid looks to another: name and pet. Everything social stays inside the family. */
import { petStageFor, type FamilyKid } from '@kidsapp/shared';
import { User, type IUser } from '../models/User';
import { KidPet } from '../models/KidPlay';
import { petChar } from './petWorld';

export async function familyKids(familyId: IUser['familyId']): Promise<{ users: IUser[]; cards: Map<string, FamilyKid> }> {
  const [users, pets] = await Promise.all([User.find({ familyId, role: 'kid' }), KidPet.find({ familyId }).select('kidId char xp equipped')]);
  const cards = new Map<string, FamilyKid>();
  for (const u of users) {
    const id = String(u._id);
    const pet = pets.find((p) => String(p.kidId) === id);
    cards.set(id, {
      kidId: id,
      name: u.displayName,
      char: pet ? petChar(pet) : 'star',
      // an egg can't run or fight: it shows as the hatched pet
      stage: Math.max(1, pet ? petStageFor(pet.xp).stage : 1),
      equipped: pet?.equipped ?? {},
    });
  }
  return { users, cards };
}

export const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
