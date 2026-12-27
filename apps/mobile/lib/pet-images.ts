import type { ImageSourcePropType } from 'react-native';
import type { BossId, PetCharId, PetGameId, PetPlaceId } from '@kidsapp/shared';
import type { Scenery } from '../constants/themes';

/** Still pictures of the 3D pet world (rendered from lib/pet3d), for tiles, boards and as the no-WebGL fallback. */
export const PET_CHAR_IMAGE: Record<PetCharId, ImageSourcePropType> = {
  star: require('../assets/pet/char-star.webp'),
  cat: require('../assets/pet/char-cat.webp'),
  bunny: require('../assets/pet/char-bunny.webp'),
  dino: require('../assets/pet/char-dino.webp'),
  robot: require('../assets/pet/char-robot.webp'),
  dragon: require('../assets/pet/char-dragon.webp'),
  unicorn: require('../assets/pet/char-unicorn.webp'),
  alien: require('../assets/pet/char-alien.webp'),
};

export const PET_GAME_IMAGE: Record<PetGameId, ImageSourcePropType> = {
  run: require('../assets/pet/game-run.webp'),
  jump: require('../assets/pet/game-jump.webp'),
  catch: require('../assets/pet/game-catch.webp'),
  gates: require('../assets/pet/game-gates.webp'),
};

const PLACE: Record<Exclude<PetPlaceId, 'home'>, ImageSourcePropType> = {
  snow: require('../assets/pet/place-snow.webp'),
  soccer: require('../assets/pet/place-soccer.webp'),
  castle: require('../assets/pet/place-castle.webp'),
  disco: require('../assets/pet/place-disco.webp'),
  room: require('../assets/pet/place-room.webp'),
};
const HOME: Record<Scenery, ImageSourcePropType> = {
  waves: require('../assets/pet/home-waves.webp'),
  lava: require('../assets/pet/home-lava.webp'),
  leaves: require('../assets/pet/home-leaves.webp'),
  stars: require('../assets/pet/home-stars.webp'),
  sprinkles: require('../assets/pet/home-sprinkles.webp'),
};
export const petPlaceImage = (id: PetPlaceId, scenery: Scenery) => (id === 'home' ? HOME[scenery] : PLACE[id]);

/** Hats and accessories by item id (body colors are drawn as swatches). */
export const PET_ITEM_IMAGE: Record<string, ImageSourcePropType> = {
  'hat-party': require('../assets/pet/hat-party.webp'),
  'hat-beanie': require('../assets/pet/hat-beanie.webp'),
  'hat-cap': require('../assets/pet/hat-cap.webp'),
  'hat-flowers': require('../assets/pet/hat-flowers.webp'),
  'hat-wizard': require('../assets/pet/hat-wizard.webp'),
  'hat-pirate': require('../assets/pet/hat-pirate.webp'),
  'hat-chef': require('../assets/pet/hat-chef.webp'),
  'hat-viking': require('../assets/pet/hat-viking.webp'),
  'hat-propeller': require('../assets/pet/hat-propeller.webp'),
  'hat-halo': require('../assets/pet/hat-halo.webp'),
  'hat-cowboy': require('../assets/pet/hat-cowboy.webp'),
  'hat-clown': require('../assets/pet/hat-clown.webp'),
  'hat-haman': require('../assets/pet/hat-haman.webp'),
  'acc-mask': require('../assets/pet/acc-mask.webp'),
  'acc-glasses': require('../assets/pet/acc-glasses.webp'),
  'acc-bow': require('../assets/pet/acc-bow.webp'),
  'acc-scarf': require('../assets/pet/acc-scarf.webp'),
  'acc-headphones': require('../assets/pet/acc-headphones.webp'),
  'acc-medal': require('../assets/pet/acc-medal.webp'),
  'acc-wings': require('../assets/pet/acc-wings.webp'),
  'acc-jetpack': require('../assets/pet/acc-jetpack.webp'),
};

export const FURNITURE_IMAGE: Record<string, ImageSourcePropType> = {
  plant: require('../assets/pet/room-plant.webp'),
  bed: require('../assets/pet/room-bed.webp'),
  lamp: require('../assets/pet/room-lamp.webp'),
  beanbag: require('../assets/pet/room-beanbag.webp'),
  toybox: require('../assets/pet/room-toybox.webp'),
  table: require('../assets/pet/room-table.webp'),
  bookshelf: require('../assets/pet/room-bookshelf.webp'),
  drums: require('../assets/pet/room-drums.webp'),
  aquarium: require('../assets/pet/room-aquarium.webp'),
  arcade: require('../assets/pet/room-arcade.webp'),
  rocket: require('../assets/pet/room-rocket.webp'),
  trophy: require('../assets/pet/room-trophy.webp'),
  window: require('../assets/pet/room-window.webp'),
  'poster-star': require('../assets/pet/room-poster-star.webp'),
  'poster-heart': require('../assets/pet/room-poster-heart.webp'),
  clock: require('../assets/pet/room-clock.webp'),
  flags: require('../assets/pet/room-flags.webp'),
  neon: require('../assets/pet/room-neon.webp'),
};

export const BOSS_IMAGE: Record<BossId, ImageSourcePropType> = {
  slime: require('../assets/pet/boss-slime.webp'),
  cyclops: require('../assets/pet/boss-cyclops.webp'),
  yeti: require('../assets/pet/boss-yeti.webp'),
  octo: require('../assets/pet/boss-octo.webp'),
  volcano: require('../assets/pet/boss-volcano.webp'),
  shadow: require('../assets/pet/boss-shadow.webp'),
};
