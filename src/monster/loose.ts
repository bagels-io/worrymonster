import { approach, clamp, smooth, spring } from "./motion";

// His hat and satchel aren't part of him: they are only resting on him and hanging from him. So they
// have weight of their own. They are thrown, fall, land and bounce, and what is soft about them (brim,
// crown, flap, canvas) bends and catches up afterwards. Lengths are art pixels, y is up, angles are
// radians the way the rig turns things: x tips the top forward, y turns the front to our right, z
// lifts the right side.
const GRAVITY = 1500;
/** Short, even steps, so a slow screen sees the same fall and the same bounce as a fast one. */
const STEP = 1 / 120;
type Xyz = { x: number; y: number; z: number };

/** Turns the places something has been into how hard it is being shaken. */
export function shaken() {
  let place = 0,
    speed = 0,
    pull = 0,
    known = 0;
  return (to: number, dt: number) => {
    const now = (to - place) / dt;
    // It takes three places to know: before that he has only just appeared.
    pull = known < 2 ? 0 : approach(pull, clamp((now - speed) / dt, -6000, 6000), 45, dt);
    known++;
    place = to;
    speed = now;
    return pull;
  };
}

/** Something held up by what is under it, and only by that. Returns how hard it lands. */
function fall(body: { up: number; speed: number }, floor: number, rising: number, pull: number, bounce: number) {
  body.speed -= pull * STEP;
  body.up += body.speed * STEP;
  if (body.up > floor) return 0;
  const hit = rising - body.speed;
  body.up = floor;
  body.speed = rising + (hit > 70 ? hit * bounce : 0);
  return Math.max(0, hit);
}

export type HatPush = {
  /** How hard his head jerks upwards, and how fast it nods and tilts. */
  pull: number;
  nod: number;
  roll: number;
  /** What holds it up off his head, such as a paw. */
  held: number;
  /** How it sits when nothing is moving. */
  sits: Xyz;
  /** A paw on the right of its brim, bending it up. */
  pinch: number;
  wind: number;
  time: number;
};
export function looseHat() {
  const body = { up: 0, speed: 0 },
    turn = { x: spring(3.1, 0.26), y: spring(1.9, 0.5), z: spring(3.1, 0.24) };
  // How the brim bends: all round, right against left, front against back, and folded like a taco.
  const brim = [spring(6.2, 0.15), spring(5.4, 0.15), spring(5.4, 0.15), spring(7.4, 0.13)],
    crown = { squash: spring(6.4, 0.22), x: spring(4.6, 0.2), z: spring(4.6, 0.2) };
  let floor = 0;
  function settle() {
    body.up = body.speed = floor = 0;
    for (const s of [...Object.values(turn), ...brim, ...Object.values(crown)]) s.set(0);
  }
  return {
    get up() {
      return body.up;
    },
    get tilt() {
      return { x: turn.x.x, y: turn.y.x, z: turn.z.x };
    },
    get brim() {
      return brim.map((s) => s.x) as [number, number, number, number];
    },
    get crown() {
      return [crown.squash.x, crown.x.x, crown.z.x] as [number, number, number];
    },
    settle,
    /** Up it goes. `spin` is how it tumbles; `round` is how many whole turns it makes before it lands. */
    toss(speed: number, spin: Partial<Xyz> = {}, round = 0) {
      body.speed = Math.max(body.speed, speed);
      for (const k of ["x", "y", "z"] as const) turn[k].kick(spin[k] ?? 0);
      if (round) turn.y.kick((round * 2 * Math.PI * GRAVITY) / (2 * speed));
      crown.squash.kick(speed * 0.008);
      brim[0].kick(-speed * 0.7);
    },
    /** A pat on top. */
    press(k: number) {
      crown.squash.kick(-k);
      brim[0].kick(k * 45);
    },
    move(push: HatPush, dt: number) {
      for (let left = dt; left > 1e-6; left -= STEP) {
        const before = floor;
        floor = approach(floor, push.held, 26, STEP);
        // It is snug, so half of every shake is taken up by his fur.
        const hit = fall(body, floor, (floor - before) / STEP, GRAVITY + 0.5 * push.pull, 0.3),
          flying = body.up > floor + 0.5;
        if (hit > 45) {
          crown.squash.kick(-hit * 0.011);
          brim[0].kick(-hit * 0.62);
          brim[3].kick(hit * 0.3);
          // It comes down on one edge first, and that knocks it back the other way.
          for (const k of ["x", "z"] as const) turn[k].kick(-turn[k].x * hit * 0.007);
        }
        if (flying) {
          // Nothing to steer it up there.
          for (const s of Object.values(turn)) {
            s.x += s.v * STEP;
            s.v *= Math.exp(-0.7 * STEP);
          }
          for (const k of ["x", "z"] as const) turn[k].x = clamp(turn[k].x, -0.8, 0.8);
        } else {
          const { x, y, z } = push.sits;
          turn.x.to(x + clamp(-0.05 * push.nod, -0.3, 0.3), STEP);
          turn.z.to(z + clamp(-0.075 * push.roll, -0.4, 0.4), STEP);
          // Any way round is as good as another, once it has gone right round.
          turn.y.to(y + 2 * Math.PI * Math.round((turn.y.x - y) / (2 * Math.PI)), STEP);
        }
        // Air gets under the brim as it falls, and what is moving leaves its edges behind.
        const gust = Math.max(0, push.wind - 1),
          flutter = gust * 2.2 * Math.sin(push.time * 37);
        brim[0].to(clamp(-0.028 * body.speed, -8, 13) + 2 * gust + flutter, STEP);
        brim[1].to(clamp(-1.7 * turn.z.v, -11, 11) + 7 * push.pinch, STEP);
        brim[2].to(clamp(1.7 * turn.x.v, -11, 11) + 0.6 * flutter, STEP);
        brim[3].to(clamp(0.5 * turn.y.v, -5, 5), STEP);
        crown.squash.to(0, STEP);
        crown.x.to(clamp(1.6 * turn.z.v, -9, 9), STEP);
        crown.z.to(clamp(-1.6 * turn.x.v, -9, 9), STEP);
      }
    },
  };
}

export type BagPush = {
  /** How hard the strap jerks, across and upwards. */
  pullX: number;
  pullY: number;
  /** Where it hangs when nothing is moving: swung and twisted. */
  swing: number;
  twist: number;
  /** A paw closing the flap. */
  shut: number;
};
/** The flap lies open on its back past here, until somebody closes it. */
export const FLAP_OVER = 2.2;
export function looseBag() {
  const body = { up: 0, speed: 0 },
    note = { up: 0, speed: 0 },
    // How far its bottom swings out from his tummy, and how far the flap is open.
    out = { up: 0, speed: 0 },
    flap = { up: 0, speed: 0 };
  const swing = spring(1.35, 0.14),
    twist = spring(1.05, 0.13),
    curl = spring(5.2, 0.2),
    lag = { x: spring(3, 0.22), z: spring(3.3, 0.22), squash: spring(4.8, 0.2), slosh: spring(3.8, 0.16) };
  function settle() {
    for (const b of [body, note, out, flap]) b.up = b.speed = 0;
    for (const s of [swing, twist, curl, ...Object.values(lag)]) s.set(0);
  }
  return {
    get up() {
      return body.up;
    },
    get turn(): Xyz {
      return { x: -out.up, y: twist.x, z: swing.x };
    },
    /** Open, curl. */
    get flap() {
      return [flap.up, curl.x] as [number, number];
    },
    /** Which way its bottom trails, how stretched it is, how far it bulges. */
    get sag() {
      return [lag.x.x, lag.z.x, lag.squash.x, lag.slosh.x] as [number, number, number, number];
    },
    get note() {
      return note.up;
    },
    settle,
    /** Knock it: sideways, upwards and out from his tummy. */
    knock(side: number, up = 0, away = 0) {
      swing.kick(side);
      twist.kick(side * 0.5);
      body.speed = Math.max(body.speed, up);
      out.speed = Math.max(out.speed, away);
      lag.slosh.kick(Math.abs(side) * 0.35);
    },
    /** Throw the flap open. Slowly, and it only falls shut again. */
    open(speed: number) {
      flap.speed = Math.max(flap.speed, speed);
      note.speed = Math.max(note.speed, speed * 17);
    },
    move(push: BagPush, dt: number) {
      for (let left = dt; left > 1e-6; left -= STEP) {
        const hit = fall(body, 0, 0, GRAVITY + 0.5 * push.pullY, 0.25);
        if (hit > 45) {
          // The strap goes tight.
          lag.squash.kick(hit * 0.009);
          lag.slosh.kick(hit * 0.006);
          flap.speed += hit * 0.012;
          note.speed = Math.max(note.speed, hit * 0.5);
        }
        // A pendulum: what it hangs from moves off and its weight stays behind.
        swing.kick(clamp(-push.pullX / 62, -40, 40) * STEP);
        swing.to(push.swing, STEP);
        twist.kick(swing.v * 0.8 * STEP);
        twist.to(push.twist, STEP);
        const pat = fall(out, 0, 0, 34 * Math.cos(out.up) + 6 * out.speed, 0);
        // Those bounces are in radians, so they are too small for the ones in fall().
        if (pat > 0.8) {
          out.speed = pat * 0.32;
          lag.z.kick(pat * 14);
          lag.slosh.kick(pat * 0.12);
        }
        // Its weight closes the flap from most places. Beyond upright, it falls open instead.
        const weight = 58 * Math.cos(Math.min(1, 0.8 * (flap.up / 1.7)) * 1.963) + 150 * push.shut,
          slap = fall(flap, 0, 0, weight + 1.6 * flap.speed - 0.35 * Math.abs(swing.v), 0);
        if (slap > 1.5) {
          flap.speed = slap * 0.24;
          curl.kick(-slap * 1.1);
          lag.slosh.kick(-slap * 0.05);
        }
        if (flap.up > FLAP_OVER) {
          flap.up = FLAP_OVER;
          flap.speed *= -0.25;
        }
        curl.to(clamp(0.055 * flap.speed, -0.7, 0.9), STEP);
        // The notes in it hop about, as far as the flap lets them.
        const room = smooth(flap.up, 0.5, 1.7);
        fall(note, 21 * room, 0, GRAVITY, 0.3);
        if (note.up > 3 + 40 * room) {
          note.up = 3 + 40 * room;
          note.speed = Math.min(0, note.speed);
        }
        lag.x.to(clamp(-2.6 * swing.v, -15, 15), STEP);
        lag.z.to(clamp(-1.6 * out.speed, -12, 12), STEP);
        lag.squash.to(clamp(0.00016 * body.speed, -0.08, 0.08), STEP);
        lag.slosh.to(0, STEP);
      }
    },
  };
}
