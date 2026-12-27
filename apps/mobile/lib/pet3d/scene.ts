import * as THREE from 'three';
import type { PetMood, PetPlaceId, PetRankId, PetRoom } from '@kidsapp/shared';
import type { Scenery } from '../../constants/themes';
import { addLights, disposeTree, live, makeKit, type Kit } from './kit';
import { buildPet, type CharLook, type Rig } from './characters';
import { PetAnimator, type PetShot } from './anim';
import { animatePlace, buildPlace } from './places';
import { buildAura, type Aura } from './aura';
import { buildFood, type FoodId } from './food';

export interface PetSceneLook extends CharLook {
  mood: PetMood;
  place: PetPlaceId;
  scenery: Scenery;
  /** The kid's arrangement, for the `room` place. */
  room?: PetRoom;
  rank: PetRankId | null;
}

type Bit = { mesh: THREE.Object3D; vel: THREE.Vector3; life: number; ttl: number; size: number };

function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.11);
  s.bezierCurveTo(-0.2, 0.02, -0.13, 0.17, 0, 0.07);
  s.bezierCurveTo(0.13, 0.17, 0.2, 0.02, 0, -0.11);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 8 });
  g.center();
  return g;
}

/** The pet on its island: one live scene, rebuilt in place when the kid changes something. */
export class PetScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private kit: Kit = makeKit();
  private turn = new THREE.Group();
  private petSpot = new THREE.Group();
  private island: THREE.Group | null = null;
  private aura: Aura | null = null;
  private rig: Rig | null = null;
  private anim: PetAnimator | null = null;
  private movers: THREE.Object3D[] = [];
  private shadow: THREE.Mesh;
  private keys = { pet: '', place: '', rank: '' };
  private look: PetSceneLook | null = null;
  private t = 0;
  private yaw = 0;
  private yawVel = 0;
  private dragging = false;
  private pop = 1;
  private bits: Bit[] = [];
  private bitIx = 0;
  private food: { mesh: THREE.Group; k: number } | null = null;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 60);
    this.setAspect(aspect);
    addLights(this.scene);
    this.scene.add(this.turn);
    this.turn.add(this.petSpot);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 28), this.kit.flat(0x241547, { transparent: true, opacity: 0.2, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.028;
    this.petSpot.add(this.shadow);
    const heart = heartGeometry();
    for (let i = 0; i < 14; i++) {
      const mesh = this.kit.part(heart, this.kit.flat(i % 3 === 0 ? 0xffd23f : 0xff5d8f), 0.018);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bits.push({ mesh, vel: new THREE.Vector3(), life: 1, ttl: 1, size: 1 });
    }
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    // Tall views step back until the whole island fits across.
    const dist = Math.max(7.1, 7.6 / Math.max(0.6, aspect));
    this.camera.position.set(0, 1.75, dist);
    this.camera.lookAt(0, 0.82, 0);
    this.camera.updateProjectionMatrix();
  }

  setLook(look: PetSceneLook) {
    const first = !this.look;
    this.look = look;
    const pet = JSON.stringify([look.char, look.stage, look.equipped ?? {}]);
    if (pet !== this.keys.pet) {
      this.keys.pet = pet;
      if (this.rig) {
        this.petSpot.remove(this.rig.root);
        disposeTree(this.rig.root);
      }
      this.rig = buildPet(this.kit, look);
      this.anim = new PetAnimator(this.rig);
      this.petSpot.add(this.rig.root);
      if (!first) {
        this.pop = 0.55;
        this.anim.play('cheer');
      }
    }
    const place = look.place === 'room' ? `room:${JSON.stringify(look.room ?? null)}` : `${look.place}:${look.scenery}`;
    if (place !== this.keys.place) {
      this.keys.place = place;
      if (this.island) {
        this.turn.remove(this.island);
        disposeTree(this.island);
      }
      this.movers = [];
      this.island = buildPlace(this.kit, look.place, look.scenery, this.movers, look.room);
      this.movers.forEach(live);
      this.kit.bake(this.island);
      this.turn.add(this.island);
      // smaller in the room, so the furniture behind it shows
      const room = look.place === 'room';
      this.petSpot.scale.setScalar(room ? 0.72 : 1);
      this.petSpot.position.z = room ? 0.3 : 0;
    }
    const rank = look.stage > 0 ? look.rank ?? '' : '';
    if (rank !== this.keys.rank) {
      this.keys.rank = rank;
      if (this.aura) {
        this.petSpot.remove(this.aura.node);
        disposeTree(this.aura.node);
      }
      this.aura = rank ? buildAura(this.kit, rank as PetRankId) : null;
      if (this.aura) this.petSpot.add(this.aura.node);
    }
  }

  play(shot: PetShot) {
    this.anim?.play(shot);
  }

  hearts(n = 7) {
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.bitIx++ % this.bits.length]!;
      b.mesh.position.set((Math.random() - 0.5) * 1.3, 1.1 + Math.random() * 0.5, 0.6);
      b.vel.set((Math.random() - 0.5) * 0.7, 0.9 + Math.random() * 0.7, 0.2);
      b.life = -i * 0.07;
      b.ttl = 1.2;
      b.size = 0.8 + Math.random() * 0.7;
      b.mesh.visible = false;
    }
  }

  feed(id: FoodId) {
    if (this.food) this.scene.remove(this.food.mesh);
    const mesh = buildFood(this.kit, id);
    this.scene.add(mesh);
    this.food = { mesh, k: 0 };
    this.yaw = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2;
    this.anim?.play('eat');
  }

  dragStart() {
    this.dragging = true;
    this.yawVel = 0;
  }
  /** Horizontal finger movement, in fractions of the view's width. */
  drag(dx: number) {
    this.yaw += dx * 5;
    this.yawVel = dx * 5;
  }
  dragEnd() {
    this.dragging = false;
    this.yawVel *= 30;
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const { rig, anim, look } = this;
    if (!rig || !anim || !look) return;

    if (!this.dragging) {
      this.yaw += this.yawVel * dt;
      this.yawVel *= Math.pow(0.04, dt);
      // drift back to face the kid
      const home = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(this.yawVel) < 0.6) this.yaw += (home - this.yaw) * Math.min(1, dt * 1.6);
    }
    this.petSpot.rotation.y = this.yaw + Math.sin(t * 0.6) * 0.14;
    this.turn.rotation.y = Math.sin(t * 0.25) * 0.12;
    this.pop += (1 - this.pop) * Math.min(1, dt * 7);
    rig.root.scale.setScalar((rig.root.userData.scale as number | undefined ?? 1) * this.pop);

    if (look.stage <= 0) {
      // the egg wobbles every couple of seconds
      const k = (t % 2.6) / 0.6;
      rig.body.rotation.z = k < 1 ? Math.sin(k * Math.PI * 4) * 0.13 * (1 - k) : 0;
      rig.body.scale.y = 1 + Math.sin(t * 2.4) * 0.012;
    } else {
      anim.loop = look.mood === 'sad' ? 'sad' : look.mood === 'hungry' ? 'sad' : 'idle';
      anim.update(dt);
    }
    const lift = Math.max(0, rig.body.position.y);
    this.shadow.scale.setScalar(1 / (1 + lift * 0.7));

    if (this.food) {
      const f = this.food;
      f.k += dt / 0.62;
      if (f.k >= 1) {
        this.scene.remove(f.mesh);
        disposeTree(f.mesh);
        this.food = null;
        this.hearts(8);
      } else {
        const to = rig.mouth.getWorldPosition(new THREE.Vector3());
        const from = new THREE.Vector3(1.5, 0.1, 3.2);
        f.mesh.position.lerpVectors(from, to, f.k);
        f.mesh.position.y += Math.sin(f.k * Math.PI) * 1.1;
        f.mesh.rotation.z = f.k * 5;
        f.mesh.scale.setScalar(1.25 - f.k * 0.75);
      }
    }
    for (const b of this.bits) {
      if (b.life >= b.ttl) {
        b.mesh.visible = false;
        continue;
      }
      b.life += dt;
      if (b.life < 0) continue;
      const k = b.life / b.ttl;
      b.mesh.visible = k < 1;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.position.x += Math.sin(b.life * 7 + b.size * 9) * dt * 0.5;
      b.mesh.scale.setScalar(b.size * Math.min(1, k * 6) * (k > 0.75 ? (1 - k) * 4 : 1));
    }
    this.aura?.update(t);
    animatePlace(this.movers, t);
  }
}
