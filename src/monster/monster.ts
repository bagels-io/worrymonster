import * as T from "three";
import {
  beatWait,
  gesture,
  chooseIdle,
  inTime,
  footfall,
  lasts,
  sleepYawnClock,
  type Gesture,
  type Prop,
} from "./idle";
import { breath as blowing, fumble, pulse, type Burst, type Guest, type Meal, type Tickle } from "./surprises";
import { motionFragment, motionVertex, pbr, sceneLight } from "./light";
import { joint, limb, marks, reachFor, SHOULDER, softBend, type Pose } from "./arm";
import { looseBag, looseHat, shaken } from "./loose";
import { makeRig } from "./rig";
import { LEG } from "./solid";
import { approach, blinker, clamp, drift, hold, mix, smooth, speech, spring, type Track } from "./motion";

// The performance: what he feels becomes a set of targets, and springs of
// different weights chase them, so the eyes lead, the head follows, and the
// ears, hat, satchel and tummy arrive last.
export type State = "sleep" | "idle" | "eat" | "happy" | "safe";
export type Moment = {
  state: State;
  time: number;
  u: number;
  X: number;
  Y: number;
  still: boolean;
  jig: number;
  phase: number;
  guest: Guest | null;
  /** Beats of his theme so far, or null when it isn't playing. */
  beat: number | null;
  /** How far the worry is on its way to his mouth. */
  thrown: number;
  trackX: number;
  trackY: number;
  tickle: Tickle | undefined;
  side: number;
  hatTap: number;
  bagTap: number;
  meal: Meal;
  burst: Burst;
  typing: boolean;
  typed: number;
  listening: boolean;
  track: Track | null;
  spoken: number;
  /** His part in a show, which goes before anything he would do by himself. */
  act: { name: Gesture; t: number } | null;
};
const relish: Record<Meal, number> = { lob: 1.25, bank: 0.75, zigzag: 1.6, swoop: 0.95, bounce: 1.3 };

export function makeMonster(scene: T.Scene) {
  const root = new T.Group(),
    rig = makeRig();
  scene.add(root);
  root.add(rig.group);
  const ready = rig.ready.catch(() => {
    const placeholder = new T.Mesh(
      new T.SphereGeometry(36),
      new T.ShaderMaterial({
        uniforms: sceneLight,
        vertexShader: `varying vec3 n;${motionVertex}
          void main(){n=normalMatrix*normal;nowAt=wasAt=gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 n;${motionFragment}${pbr}
          void main(){gl_FragColor=vec4(shade(vec3(.47,.32,.64),normalize(n),.8,1.,1.,0.),1.);motion=vec4(travel(),1.,1.);}`,
      }),
    );
    placeholder.position.y = 40;
    root.add(placeholder);
  });
  const { head, face, body, arms, over, under, stands, legs, bag, shared } = rig;
  const s = {
    yaw: spring(1.75, 0.78),
    pitch: spring(2.2, 0.68),
    roll: spring(1.8, 0.6),
    lift: spring(3.1, 0.5),
    sway: spring(1.45, 0.55),
    squash: spring(3.6, 0.42),
    rise: spring(3.4, 0.62),
    earL: spring(4.1, 0.27),
    earR: spring(4.4, 0.27),
    belly: spring(3.7, 0.27),
    jiggleX: spring(3.9, 0.22),
    jiggleY: spring(4.3, 0.22),
    lidL: spring(11, 1),
    lidR: spring(11, 1),
    low: spring(6, 1),
    joy: spring(8, 1),
    lookX: spring(8.5, 0.92),
    lookY: spring(8.5, 0.92),
    pupil: spring(2.6, 0.8),
    jaw: spring(9.5, 0.82),
    drop: spring(8, 0.7),
    wide: spring(6, 1),
    smile: spring(3.6, 0.85),
    ooh: spring(7, 0.68),
    chewing: spring(5.5, 1),
    scrunch: spring(6, 1),
    puffL: spring(5.2, 0.5),
    puffR: spring(5.2, 0.5),
    chewX: spring(5, 0.7),
    browL: spring(4.6, 0.62),
    browR: spring(4.2, 0.62),
    worry: spring(3.4, 0.9),
    armL: spring(2.7, 0.62),
    armR: spring(2.5, 0.62),
    // Smaller joints are lighter: quicker to follow, slower to settle.
    elbowL: spring(3.1, 0.52),
    elbowR: spring(2.9, 0.52),
    wristL: spring(4.4, 0.36),
    wristR: spring(4.2, 0.36),
    palmL: spring(3.4, 0.95),
    palmR: spring(3.4, 0.95),
    reachL: spring(3, 0.9),
    reachR: spring(3, 0.9),
    hugL: spring(3, 0.8),
    hugR: spring(3, 0.8),
    stand: spring(4.6, 0.95),
    dragX: spring(2.6, 0.3),
    dragY: spring(3, 0.3),
    wind: spring(2.4, 0.8),
    toesL: spring(5, 0.45),
    toesR: spring(5, 0.45),
  };
  const hat = looseHat(),
    satchel = looseBag(),
    // Everything that moves him shakes them, whatever it was.
    shake = { head: shaken(), strapX: shaken(), strapY: shaken() };
  const blink = blinker(),
    pickIdle = chooseIdle(),
    sleepYawn = sleepYawnClock();
  const random = Math.random;
  let last = 0,
    next = 0,
    action: Gesture | null = null,
    began = -20,
    from: State | "" = "",
    state: State | "" = "",
    entered = 0,
    dart = [0, 0],
    dartAt = 0,
    keyed = -10,
    loud = 0,
    emphasis = 0,
    breathPhase = 0,
    facing = 0,
    whirl = 0,
    kicked: Record<string, boolean> = {};
  // Fire a one-off push the first time a moment is reached.
  const once = (key: string, ready: boolean, push: () => void) => {
    if (ready && !kicked[key]) push();
    kicked[key] = ready;
  };

  // What the scene needs to know about where he ended up, in body lengths.
  const stance = {
    /** The move he is in the middle of, and how far, for the sounds that go with it. */
    doing: { name: null as Gesture | null, t: 0 },
    /** How many breaths he has snored out. */
    snores: 0,
    standing: 0,
    hop: 0,
    sway: 0,
    squash: 0,
    /** Across, and how far off the rug. */
    feet: [
      [-0.2, 0],
      [0.2, 0],
    ] as [number, number][],
    mouth: [0, 0.54] as [number, number],
    nose: [0, 0.63] as [number, number],
    horns: [
      [-0.25, 0.94],
      [0.29, 0.92],
    ] as [number, number][],
    ears: [
      [-0.36, 0.68],
      [0.37, 0.68],
    ] as [number, number][],
  };

  function animate(now: Moment): Prop[] {
    const { time, u, X, Y, still, jig, phase, guest, trackX, trackY, tickle, side } = now;
    const { hatTap, bagTap, meal, burst, typing, typed, listening, track } = now;
    if (!rig.group.visible) return [];
    const dt = still ? 30 : clamp(time - last, 0.0001, 0.1);
    last = time;
    if (now.state !== state) {
      from = state;
      state = now.state;
      entered = time;
      kicked = {};
    }
    const since = still ? 99 : time - entered;
    const t = still ? 0 : time;
    const sleep = state === "sleep",
      eat = state === "eat",
      happy = state === "happy",
      safe = state === "safe",
      idle = state === "idle";
    const wave = still ? () => 0 : pulse;

    // ---------------------------------------------------------- idle routines
    const age = time - jig;
    const reacting = !still && idle && !listening && !typing;
    const giggle = reacting ? hold(age, 0, 1.5, 0.07, 0.5) : 0;
    // A knock to his hat or bag, then a paw comes to put it straight.
    const loose = !still && !eat,
      hatFix = fumble(loose ? time - hatTap : -1),
      bagFix = fumble(loose ? time - bagTap : -1);
    const shock = Math.max(hatFix.shock, bagFix.shock),
      fixing = Math.max(shock, hatFix.reach, bagFix.reach);
    const act = !still && (idle || happy) && !listening && !typing && !fixing && age > 1.6 ? now.act : null;
    const greeting = idle && !!track && now.spoken < track.duration;
    const quiet =
      reacting && !greeting && !now.act && since > 2.2 && age > 1.9 && !guest && !fixing && time - typed > 1.6;
    if (!quiet || !next) {
      next = t + 3.2 + random() * 3.6;
      action = null;
    } else if (t >= next) {
      action = pickIdle();
      began = t + (inTime.includes(action) ? beatWait(now.beat) : 0);
      next = began + lasts(action) + 2.4 + random() * 5.5;
    }
    const elapsed = t - began;
    const yawnAge = sleepYawn(sleep && !still, t);
    const doing = stance.doing;
    if (yawnAge !== null) Object.assign(doing, { name: "yawn", t: yawnAge });
    else if (act) Object.assign(doing, act);
    else Object.assign(doing, { name: action && elapsed >= 0 && elapsed <= lasts(action) ? action : null, t: elapsed });
    const g = gesture(doing.name, doing.t);

    // ---------------------------------------------------------------- a twirl
    // Turns come from the routine. If something else comes up half way, he
    // hurries round to face us again before he sits down for it.
    const full = Math.PI * 2,
      before = facing;
    if (still) facing = whirl = 0;
    else {
      if (g.spin) facing = g.spin * full;
      else if (facing % full) {
        const left = full - (facing % full);
        facing += Math.min(left, clamp(left * 5, 1.2, 9) * dt);
        if (left < 0.001 || full - (facing % full) < 0.001) facing = 0;
      }
      whirl = approach(whirl, facing ? clamp((facing - before) / dt, -12, 12) : 0, 14, dt);
      if (!g.spin) facing %= full;
    }
    rig.whirl(facing, whirl);
    const front = shared.facing.value.x,
      away = 1 - smooth(front, 0.8, 0.97);

    // ------------------------------------------------------------ resting body
    const calm = still ? 0 : 1;
    breathPhase += (still ? 0 : dt) * (sleep ? 0.235 : giggle ? 0.6 : 0.31);
    const cycle = breathPhase % 1;
    const breath = still ? 0.4 : cycle < 0.42 ? smooth(cycle / 0.42) : 1 - smooth((cycle - 0.42) / 0.5);
    let yaw = g.turn,
      pitch = g.nod,
      roll = g.tilt + 0.016 * calm * drift(t * 0.9, 1),
      lift = g.lift,
      sway = g.lean + 4.5 * calm * drift(t * 0.62, 2),
      squash = g.squash,
      hop = 0,
      armL = g.armL + 0.035 * calm * drift(t, 5) + 0.05 * breath,
      armR = g.armR + 0.035 * calm * drift(t, 8) + 0.05 * breath,
      curlL = g.curl - 0.1,
      curlR = g.curl - 0.1,
      reachL = 0,
      reachR = g.lips,
      hugL = g.hug,
      hugR = g.hug,
      earL = g.earL,
      earR = g.earR,
      hatHop = g.hat * 20,
      wind = 0.75 + g.wind,
      jaw = g.jaw,
      wide = 0.94 + g.wide,
      ooh = g.ooh,
      smile = 0.55 + g.smile,
      chewing = 0,
      scrunch = g.scrunch,
      puffL = g.puff,
      puffR = g.puff,
      chewX = 0,
      drop = 0,
      lids = g.lids,
      low = g.low,
      joy = g.joy,
      browL = g.brow,
      browR = g.brow,
      worry = g.worry,
      pupil = 0.45 + g.pupil,
      tremble = 0;
    const rub = g.rub * (1 - away),
      adjust = Math.max(g.bag, bagFix.reach) * (1 - away),
      tip = Math.max(g.tip, hatFix.reach) * (1 - away),
      brace = still ? 0 : g.brace * (1 - away);

    // ----------------------------------------------------------------- attention
    // Look at the pointer, with the small restless darts real eyes make.
    if (!still && t > dartAt) {
      dart = [(random() - 0.5) * 0.36, (random() - 0.5) * 0.22];
      dartAt = t + 0.5 + random() ** 2 * 2.6;
    }
    let lookX = still ? 0 : X * 1.9 + dart[0],
      lookY = still ? 0 : Y * 1.5 + dart[1];
    const attend = (x: number, y: number, k: number) => {
      lookX = mix(lookX, x, k);
      lookY = mix(lookY, y, k);
    };
    attend(g.lookX, g.lookY, g.watch);
    if (guest && !still) attend(guest.x * 2.9, (0.62 - guest.y) * 2.7, clamp(guest.scale));
    let follow = 1;

    if (sleep) {
      lids = 1;
      follow = 0;
      attend(0, 0.5, 1);
      roll += -0.15 + 0.12 * g.yawn + 0.014 * calm * Math.sin(breathPhase * 6.28);
      pitch += 0.13 - 0.035 * breath * calm;
      lift -= 9 - 7 * breath * calm;
      squash -= 0.012 - 0.012 * breath * calm;
      smile = 0.5;
      const snore = calm * (1 - g.yawn) * smooth(cycle, 0.45, 0.6) * (1 - smooth(cycle, 0.8, 0.95));
      once("snore", snore > 0, () => stance.snores++);
      ooh = 0.2 * snore;
      puffL = puffR = 0.2 * snore;
      wind = 0.35 + g.wind;
      const twitch = t % 7.4;
      earL += 0.7 * wave(twitch - 2, 0.24) + 0.5 * wave(twitch - 2.3, 0.2);
      earR += 0.6 * wave(twitch - 5.6, 0.24);
    }
    if (idle && from === "sleep" && !still) {
      // Waking: a flutter, a stretch and a yawn, a good shake, then "hello".
      const stretch = hold(since, 0.16, 1.2, 0.4, 0.36);
      lids = Math.max(
        lids,
        since < 0.3
          ? 1 - 0.5 * smooth(since, 0.02, 0.24)
          : since < 1.2
            ? mix(0.5, 1, smooth(since, 0.3, 0.46)) * (1 - 0.75 * smooth(since, 0.98, 1.2))
            : 0.25 + wave(since - 1.24, 0.2) - 0.25 * smooth(since, 1.4, 1.6),
      );
      jaw = Math.max(jaw, 0.62 * hold(since, 0.3, 1.12, 0.34, 0.26));
      wide = 0.8;
      armL += 1.75 * stretch;
      armR += 1.5 * hold(since, 0.24, 1.26, 0.4, 0.36);
      curlL += 0.4 * stretch;
      curlR += 0.4 * stretch;
      lift += 13 * stretch;
      squash += 0.055 * stretch - 0.05 * wave(since, 0.3);
      pitch -= 0.13 * stretch;
      const shake = hold(since, 1.16, 1.72, 0.08, 0.34);
      roll += 0.13 * Math.sin((since - 1.16) * 39) * shake;
      earL += 0.8 * Math.sin((since - 1.16) * 39) * shake;
      earR -= 0.8 * Math.sin((since - 1.16) * 39) * shake;
      wind += 1.8 * shake;
      smile = 0.55 + 0.45 * smooth(since, 1.5, 1.8) * (1 - smooth(since, 2.6, 3.4));
      const hi = hold(since, 1.62, 2.4, 0.12, 0.4);
      browL += 0.8 * hi;
      browR += 0.8 * hi;
      attend(0, 0, hold(since, 0, 2.4, 0.01));
      once("wake", since > 0, () => {
        s.lift.kick(150);
        hat.toss(120);
      });
    }
    if (idle && typing && !still) {
      // Reading along with you, with a little concern.
      attend(0.34 * Math.sin(t * 1.1), 1.05, 0.95);
      roll += 0.07 + 0.02 * Math.sin(t * 1.3);
      pitch += 0.05;
      worry = Math.max(worry, 0.75);
      browL += 0.25;
      browR += 0.35;
      smile = 0.35;
      sway += 3;
      if (typed !== keyed) {
        s.earL.kick(1.5);
        s.earR.kick(1.2);
        s.lift.kick(random() < 0.3 ? 26 : 9);
      }
    }
    keyed = typed;
    if (listening && idle) {
      attend(0, 0.05, 0.9);
      roll += still ? 0.08 : 0.13 + 0.02 * Math.sin(t * 0.9);
      earL += 0.55;
      earR += 0.35;
      worry = Math.max(worry, 0.5);
      browL += 0.35;
      browR += 0.5;
      pupil += 0.3;
      smile = 0.45;
      pitch += 0.07 * wave(t % 3.1, 0.55);
    }
    if (safe) {
      attend(0, 0, 0.9);
      roll += 0.07;
      worry = 0.9;
      browL += 0.3;
      browR += 0.3;
      smile = 0.5;
      lids = Math.max(lids, 0.12);
      pupil = 0.8;
      wind = 0.35;
    }

    // ------------------------------------------------------------------ tickles
    if (giggle) {
      const fast = Math.sin(age * 31),
        ha = 0.5 + 0.5 * Math.sin(age * 25);
      lids = Math.max(lids, giggle);
      joy = Math.max(joy, giggle);
      jaw = Math.max(jaw, giggle * (0.34 + 0.3 * ha));
      wide = 0.9;
      smile = 1;
      wind += 0.9 * giggle;
      attend(0, 0, giggle);
      follow = 1 - giggle * 0.6;
      once("poke" + jig, age >= 0, () => {
        s.sway.kick(-side * 210);
        s.roll.kick(side * 1.3);
        s.jiggleX.kick(-side * 190);
        s.belly.kick(9);
        s.squash.kick(-1.3);
        satchel.knock(-side * 3.4, 130);
        satchel.open(5);
      });
      if (tickle === "squeak") {
        squash += 0.022 * fast * giggle;
        lift += 6 * fast * giggle;
        roll += 0.035 * Math.sin(age * 23) * giggle;
        armL += (0.5 + 0.12 * fast) * giggle;
        armR += (0.5 - 0.12 * fast) * giggle;
        curlL -= 0.7 * giggle;
        curlR -= 0.7 * giggle;
      } else if (tickle === "sway") {
        const rock = Math.sin(age * 8.4);
        roll += side * 0.2 * rock * giggle;
        sway -= side * 30 * rock * giggle;
        // Laughing so much he has to hold his tummy.
        hugL = hugR = giggle;
        pitch -= 0.08 * giggle;
      } else if (tickle === "hiccups") {
        const first = wave(age, 0.46),
          second = wave(age - 0.56, 0.52),
          jump = first + second;
        hop = 30 * first + 38 * second;
        const oh = Math.max(first, second);
        lids *= 1 - oh;
        joy *= 1 - oh;
        jaw *= 1 - oh;
        ooh = 0.72 * oh;
        browL += 1.2 * jump;
        browR += 1.2 * jump;
        pupil -= 0.8 * jump;
        armL += 1.15 * jump;
        armR += 1.15 * jump;
        squash += 0.07 * jump;
        hatHop += 15 * jump;
        earL += 0.6 * jump;
        earR += 0.6 * jump;
      } else if (tickle === "flap") {
        const flap = Math.sin(age * 19);
        armL += (1.55 + 0.5 * flap) * giggle;
        armR += (1.55 + 0.5 * flap) * giggle;
        hop = Math.max(0, 11 * Math.sin(age * 19 - 1)) * giggle;
        jaw = Math.max(jaw, 0.8 * giggle);
        pitch -= 0.08 * giggle;
        earL += 0.5 * flap * giggle;
        earR += 0.5 * flap * giggle;
        wind += giggle;
      } else if (tickle === "shy") {
        const hide = hold(age, 0.05, 1.5, 0.28, 0.45);
        roll -= side * 0.2 * hide;
        yaw -= side * 0.22 * hide;
        pitch += 0.12 * hide;
        lift -= 9 * hide;
        jaw *= 0.45;
        if (side > 0) reachR = hide;
        else reachL = hide;
        worry = 0.6 * hide;
        sway += 10 * Math.sin(age * 7) * hide;
      }
    }
    if (fixing) {
      // A little "oh!", a look at what moved, and pleased once it is straight.
      follow *= 1 - fixing;
      attend(0.5, -1.1, Math.max(hatFix.shock, hatFix.reach));
      attend(-0.85, 1, Math.max(bagFix.shock, bagFix.reach));
      ooh = Math.max(ooh, 0.6 * smooth(shock, 0.1, 0.7));
      browL += shock + 0.3 * fixing;
      browR += shock + 0.3 * fixing;
      pupil -= 0.5 * shock;
      squash += 0.03 * shock;
      roll += 0.07 * hatFix.shock - 0.1 * hatFix.reach + 0.1 * bagFix.reach;
      pitch += 0.06 * hatFix.reach + 0.12 * bagFix.reach - 0.06 * shock;
      earL += 0.6 * shock;
      earR += 0.6 * shock;
      const fixed = Math.max(hold(time - hatTap, 1.7, 2.6, 0.2, 0.3), hold(time - bagTap, 1.7, 2.6, 0.2, 0.3));
      smile += 0.5 * fixed;
      lids = Math.max(lids, fixed);
      joy = Math.max(joy, fixed);
      once("hat" + hatTap, time - hatTap < 0.2, () => {
        hat.toss(640, { x: -1.5, y: 3, z: -1.2 });
        s.squash.kick(-1.2);
        s.lift.kick(-80);
      });
      once("bag" + bagTap, time - bagTap < 0.2, () => {
        satchel.knock(4.6, 270, 7);
        satchel.open(14);
        s.belly.kick(8);
        s.sway.kick(90);
        s.jiggleX.kick(150);
      });
    }

    // ---------------------------------------------------------------- the feast
    if (eat && !still) {
      const notice = smooth(u, 0.02, 0.2),
        ready = smooth(u, 0.28, 0.62),
        open = smooth(u, 0.62, 0.92),
        gulped = u >= 1.36;
      if (!gulped) {
        follow = 1.25;
        attend(trackX * 3.2, mix(0.95, 0.12, now.thrown) - trackY * 2.6, notice);
        const reach = smooth(u, 0.4, 0.85);
        browL += 0.9 * notice;
        browR += 0.9 * notice;
        pupil = 0.45 + 0.5 * ready;
        smile = 0.9;
        lids = 0;
        joy = 0;
        // A quick crouch before he rises to meet it.
        squash += -0.07 * hold(u, 0.3, 0.72, 0.2, 0.14) + 0.05 * open;
        lift += -9 * hold(u, 0.3, 0.72, 0.2, 0.14) + 12 * open;
        pitch += -0.11 * open;
        jaw = mix(0.2 * ready, 1, open);
        wide = mix(0.8, 1.04, open);
        armL += 0.35 * ready + (1.05 - trackX * 0.8) * reach;
        armR += 0.35 * ready + (1.05 + trackX * 0.8) * reach;
        curlL += 0.4 * reach;
        curlR += 0.4 * reach;
        const wriggle = Math.sin(u * 34) * hold(u, 0.32, 0.8, 0.1);
        sway += 5 * wriggle;
        roll += 0.02 * wriggle;
        toes(0.8 * Math.sin(u * 30) * hold(u, 0.3, 1.3));
      } else if (u < 3.2) {
        const bite = phase % 1,
          press = 0.5 - 0.5 * Math.cos(phase * 6.283),
          shift = Math.sin(phase * Math.PI);
        const style = relish[meal];
        chewing = smooth(u, 1.37, 1.5);
        follow = 0.25;
        attend(0, 0.1, 1);
        lids = 1;
        joy = 1 - smooth(phase, 3.6, 4.1);
        scrunch = 1 - smooth(phase, 0.7, 1.3);
        joy *= smooth(phase, 0.7, 1.2);
        lids = 1 - smooth(phase, 4.25, 4.55);
        const full = 1 - 0.55 * smooth(phase, 3, 5);
        puffL = full * (0.42 + 0.62 * Math.max(0, -shift) + 0.12 * press);
        puffR = full * (0.42 + 0.62 * Math.max(0, shift) + 0.12 * press);
        chewX = 0.85 * Math.sin(phase * 6.283 + 0.7);
        drop = 0.75 * press;
        pitch += 0.03 + 0.085 * (press - 0.4);
        roll += 0.062 * shift * style;
        lift += 5 - 9 * press;
        sway += 5.5 * shift * style;
        squash += 0.018 - 0.034 * press;
        earL += 0.32 * press;
        earR += 0.32 * press;
        armL += 0.42 + 0.14 * press;
        armR += 0.42 + 0.14 * press;
        curlL -= 0.55;
        curlR -= 0.55;
        browL += 0.35 * Math.max(0, -shift);
        browR += 0.35 * Math.max(0, shift);
        wind += 0.5 * press;
        if (burst === "fire") {
          // It gets hotter with every chew: wide eyes, then a paw fanning his mouth.
          const heat = smooth(u, 1.75, 2.7),
            fan = smooth(u, 2, 2.4);
          lids *= 1 - heat;
          joy = 0;
          scrunch = Math.max(scrunch, 0.35 * heat);
          worry = heat;
          browL += 1.1 * heat;
          browR += 1.1 * heat;
          pupil -= 0.9 * heat;
          armR += fan * (0.95 + 0.4 * Math.sin(u * 27));
          curlR += 0.75 * fan;
          armL += 0.5 * fan;
          earL += 0.5 * heat;
          earR += 0.5 * heat;
          sway += 6 * Math.sin(u * 24) * heat;
          tremble = 0.45 * heat;
        }
        once("gulp", true, () => {
          s.lift.kick(-190);
          s.pitch.kick(2.4);
          s.squash.kick(-1.2);
          hat.toss(150);
          s.belly.kick(5);
        });
        once("bite" + Math.floor(phase + 0.5), bite > 0.5, () => {
          s.jiggleY.kick(-46);
          s.belly.kick(1.4);
        });
      } else if (u < 3.7) {
        // Swallow, a contented second, and then... uh-oh.
        const swallow = hold(u, 3.2, 3.42, 0.08, 0.1),
          rumble = smooth(u, 3.42, 3.68);
        smile = 0.8 - 0.8 * rumble;
        chewing = 0.7 * rumble;
        lids = joy = 0.9 * swallow;
        pitch += -0.1 * swallow + 0.05 * rumble;
        lift += 7 * swallow + 9 * rumble;
        puffL = puffR = 0.85 * rumble;
        browL += 1.15 * rumble;
        browR += 1.3 * rumble;
        worry = 0.6 * rumble;
        pupil = 0.45 - 0.6 * rumble;
        attend(0.95 * side, 0.1, hold(u, 3.42, 3.6, 0.03, 0.05));
        attend(0, 0, smooth(u, 3.58, 3.62));
        squash += 0.055 * rumble;
        tremble = rumble * rumble;
        armL += 0.4 + 0.3 * rumble;
        armR += 0.4 + 0.3 * rumble;
        curlL -= 0.7;
        curlR -= 0.7;
        once("swallow", true, () => {
          s.belly.kick(12);
          s.jiggleY.kick(-90);
        });
      } else if (burst === "fire") {
        // Dragon breath: fill up, turn his head and let it go, then a small smoky "oops".
        const b = u - 3.7,
          { inhale, flame, after } = blowing(b);
        const roar = flame * (1 + 0.04 * Math.sin(b * 70));
        jaw = 1.05 * roar;
        wide = 0.92;
        drop = 0.6 * flame;
        ooh = 0.32 * after;
        puffL = puffR = 0.95 * inhale;
        yaw += side * 0.44 * flame;
        roll -= side * 0.1 * flame;
        pitch += 0.05 * inhale - 0.2 * flame + 0.05 * after;
        lift += 15 * inhale + 13 * flame - 5 * after;
        sway -= side * 17 * flame;
        squash += 0.05 * inhale + 0.02 * flame;
        browL += 1.2 * inhale + 0.4 * flame + 1.2 * after;
        browR += 1.2 * inhale + 0.4 * flame + 1.2 * after;
        scrunch = 0.5 * flame;
        pupil = 0.1;
        attend(side, -0.2, flame);
        attend(-side * 0.2, 0.1, after);
        lids = after * hold(b, 1.95, 2.5, 0.1);
        armL += 0.4 + 0.75 * flame;
        armR += 0.4 + 0.75 * flame;
        curlL -= 0.5 * flame;
        curlR -= 0.5 * flame;
        reachR = hold(b, 2.02, 3, 0.25);
        wind += 3 * flame;
        earL -= 0.8 * flame;
        earR -= 0.8 * flame;
        smile = 0.5 + 0.3 * after;
        follow = 0;
        tremble = 0.7 * inhale + 0.45 * flame;
        once("fire", b > 0.36, () => {
          hat.toss(400, { x: -2.5, z: side * 1.5 });
          s.squash.kick(-1.4);
          s.belly.kick(-12);
          s.sway.kick(-side * 120);
        });
      } else {
        const b = u - 3.7;
        const blast =
          burst === "spiral"
            ? Math.max(hold(b, 0, 0.32, 0.04, 0.12), 0.9 * hold(b, 0.36, 0.72, 0.05, 0.2))
            : hold(b, 0, 0.56, 0.04, 0.26);
        const oops = hold(b, 0.6, 2, 0.16);
        ooh = 1.12 * blast + 0.03 * Math.sin(b * 90) * blast;
        jaw = 0;
        drop = 0.5 * blast;
        browL += 1.2 * blast + 0.7 * oops;
        browR += 1.2 * blast + 0.9 * oops;
        pupil = 0.2;
        attend(0, 0, 1);
        pitch += -0.1 * blast + 0.06 * oops;
        lift += 9 * blast;
        squash += -0.035 * blast;
        wind += 3.6 * blast;
        earL -= 0.75 * blast;
        earR -= 0.75 * blast;
        armL += 1.05 * blast + 0.35 * oops;
        armR += 1.05 * blast;
        reachR = oops;
        lids = joy = smooth(b, 0.78, 0.9);
        smile = 0.6 + 0.4 * oops;
        puffL = puffR = 0.4 * (1 - smooth(b, 0, 0.12));
        tremble = 0.4 * blast;
        once("burp", true, () => {
          hat.toss(520, { x: -1.6, z: -1.8 }, 1);
          s.squash.kick(-2);
          s.belly.kick(-14);
          s.pitch.kick(-2.6);
          satchel.knock(2.6, 200, 4);
          satchel.open(9);
          s.jiggleY.kick(120);
        });
        once("burp2", burst === "spiral" && b > 0.36, () => {
          hat.toss(330, { z: 2 });
          s.pitch.kick(-1.8);
        });
      }
    } else if (eat) {
      chewing = u >= 1.4 && u < 3.7 ? 1 : 0;
      ooh = u >= 3.7 ? 1 : 0;
      jaw = u > 0.8 && u < 1.4 ? 1 : 0;
      lids = chewing;
    }
    function toes(k: number) {
      g.toesL += k;
      g.toesR -= k;
    }

    // ----------------------------------------------------------- the kind reply
    let talking = 0;
    if (happy) {
      const cheer = still ? 0 : hold(since, 0, 0.95, 0.1, 0.4);
      const said = speech(track, now.spoken);
      talking = still ? 0 : said.jaw;
      const level = still ? 0 : said.jaw;
      emphasis = approach(emphasis, level, level > emphasis ? 9 : 2.4, Math.min(dt, 0.1));
      loud = approach(loud, level, 24, Math.min(dt, 0.1));
      const live = track && now.spoken > 0 && now.spoken < track.duration;
      if (!act) attend(0, 0.05, 0.85);
      pupil = 0.8;
      smile = 0.85;
      browL += 0.3 + 0.55 * emphasis;
      browR += 0.3 + 0.75 * emphasis * (0.6 + 0.4 * Math.sin(t * 1.7));
      jaw = Math.max(act ? g.jaw : 0, 0.62 * level, 0.5 * cheer * (0.6 + 0.4 * Math.sin(since * 24)));
      wide = mix(0.62, 0.86, said.hiss) + 0.1 * Math.sin(t * 5.3) + 0.2 * cheer;
      if (still) jaw = 0.32;
      drop = 0.35 * level;
      low = 0.22 + 0.3 * emphasis;
      const beam = Math.max(
        cheer,
        still || live ? 0 : smooth(now.spoken - (track?.duration ?? 0), 0, 0.2),
        live ? wave((now.spoken % 4.1) - 3.3, 0.7) : 0,
      );
      lids = Math.max(lids, beam);
      joy = Math.max(joy, beam);
      pitch += 0.075 * (emphasis - 0.3) + 0.02 * Math.sin(t * 2.3);
      roll += 0.055 * Math.sin(t * 1.25) + 0.03 * Math.sin(t * 2.1);
      lift += 7 * emphasis;
      sway += 9 * Math.sin(t * 1.25 + 0.6);
      squash += 0.012 * emphasis;
      // Open, reassuring hands that alternate with the phrases.
      const talk = still || act ? 0 : (1 - cheer) * smooth(since, 0.7, 1.2),
        turnTake = 0.5 + 0.5 * Math.sin(t * 1.9);
      armL += talk * (0.42 + 0.85 * emphasis * turnTake) + 1.62 * cheer;
      armR += talk * (0.42 + 0.85 * emphasis * (1 - turnTake)) + 1.62 * cheer;
      // That was delicious: a paw on a full tummy before he waves his hands.
      if (!act) hugR = still ? 0 : hold(since, 0.85, 3.3, 0.4, 0.5);
      if (cheer) {
        const shake = Math.sin(since * 22);
        armL += 0.22 * shake * cheer;
        armR -= 0.22 * shake * cheer;
      }
      curlL += 0.25 * talk;
      curlR += 0.25 * talk;
      // Cheering is all arms, hat and tummy: he stays put and keeps his size while he talks.
      once("cheer", since > 0 && !still, () => {
        hat.toss(300, { z: 1.4 });
        satchel.knock(1.5, 160);
        satchel.open(6);
        s.belly.kick(7);
      });
    }

    // His hello, as he wakes: only his face and a small nod, as his paws are busy waving.
    if (greeting && !still) {
      const said = speech(track, now.spoken);
      talking = said.jaw;
      jaw = Math.max(jaw, 0.62 * said.jaw);
      wide = mix(0.62, 0.86, said.hiss);
      drop = Math.max(drop, 0.35 * said.jaw);
      pitch += 0.05 * said.jaw;
      lift += 4 * said.jaw;
    }

    // ------------------------------------------------- springs carry the weight
    const blinking = sleep || still || lids > 0.8 ? 0 : blink(t);
    const roam = follow * (sleep ? 0 : 1) * (1 - away);
    yaw += lookX * 0.2 * roam;
    pitch += lookY * 0.105 * roam;
    roll -= lookX * 0.028 * roam;
    if (rub) lids = Math.max(lids, rub);
    const V = (k: keyof typeof s) => (still ? 0 : s[k].v);
    s.yaw.to(yaw, dt);
    s.pitch.to(pitch, dt);
    s.roll.to(roll, dt);
    s.lift.to(lift, dt);
    s.sway.to(sway, dt);
    s.squash.to(squash, dt);
    s.stand.to(Math.max(g.stand, away), dt);
    const stand = clamp(s.stand.x),
      rise = stand * 109,
      // As his bottom goes down his feet come forward, soles towards us.
      sat = 1 - smooth(stand, 0, 0.45);
    s.belly.to(g.belly, dt);
    s.jiggleX.to(clamp(-V("sway") * 0.05, -16, 16), dt);
    s.jiggleY.to(clamp(-V("squash") * 7 - V("lift") * 0.018, -14, 14), dt);
    const flop = clamp(-0.0045 * V("lift") + 0.1 * V("pitch"), -0.7, 0.7);
    const fan = clamp(0.13 * V("roll") + 0.09 * V("yaw"), -0.6, 0.6);
    s.earL.to(earL * 0.36 + flop - fan, dt);
    s.earR.to(earR * 0.36 + flop + fan, dt);
    s.wind.to(still ? 0 : wind, dt);
    s.dragX.to(clamp(-0.0021 * V("sway") - 0.1 * V("yaw") + 0.05 * V("roll"), -0.5, 0.5), dt);
    s.dragY.to(clamp(0.0016 * V("lift") + 0.07 * V("pitch") + 0.12 * V("squash"), -0.5, 0.5), dt);

    // Eyes get there first; the head takes over and they settle back.
    s.lookX.to(clamp(lookX - s.yaw.x * 2.1, -1, 1) * (sleep ? 0 : 1), dt);
    s.lookY.to(clamp(lookY - s.pitch.x * 2.4, -1, 1) * (sleep ? 0.3 : 1), dt);
    const droop = 0.1 + 0.2 * clamp(s.lookY.x) - 0.1 * clamp(browL);
    s.lidL.to(Math.max(lids, blinking, droop), dt);
    s.lidR.to(Math.max(lids, blinking, droop), dt);
    s.low.to(Math.max(low, 0.35 * smooth(smile, 0.7, 1.1)) * (1 - clamp(lids)), dt);
    s.joy.to(joy, dt);
    s.pupil.to(pupil, dt);
    s.jaw.to(jaw * (1 - clamp(ooh * 3)), talking ? dt * 1.8 : dt);
    s.drop.to(Math.max(drop, jaw), dt);
    s.wide.to(wide, dt);
    s.smile.to(smile, dt);
    s.ooh.to(ooh, dt);
    s.chewing.to(chewing, dt);
    s.scrunch.to(scrunch, dt);
    s.puffL.to(puffL + 0.14 * joy, dt);
    s.puffR.to(puffR + 0.14 * joy, dt);
    s.chewX.to(chewX, dt);
    s.browL.to(browL - 0.5 * scrunch, dt);
    s.browR.to(browR - 0.5 * scrunch, dt);
    s.worry.to(worry, dt);
    s.toesL.to(g.toesL, dt);
    s.toesR.to(g.toesR, dt);

    // --------------------------------------------------------------- write pose
    const jitter = tremble * Math.sin(time * 95) * 1.6;
    shared.time.value = t;
    shared.gust.value = 0.35 + 0.4 * s.wind.x;
    shared.wind.value.set(0.1 * s.wind.x * (0.6 + 0.6 * drift(t * 1.3, 3)), -0.035 * s.wind.x * drift(t * 1.1, 6));
    const squeeze = clamp(s.squash.x, -0.2, 0.2);
    const landing = clamp(-hop * 0.0012, -0.05, 0);
    body.stretch.value.set(1 - squeeze * 0.62, 1 + squeeze - landing);
    body.move.value.set(jitter * 0.5, rise + hop, 0);
    body.turn.value.set(0, s.yaw.x * 0.24, -s.sway.x * 0.0009);
    body.sway.value = s.sway.x;
    body.breath.value = breath * (sleep ? 1.35 : 1);
    body.belly.value = clamp(s.belly.x, -0.7, 1.1);
    body.jiggle.value.set(s.jiggleX.x, s.jiggleY.x);
    body.drag.value.set(s.dragX.x * 0.8, s.dragY.x * 0.8);

    const neck = rig.carried(514, 578);
    head.move.value.set(
      neck[0] - 2 + s.yaw.x * 26 - s.roll.x * 22 + jitter,
      neck[1] - 313 + s.lift.x - Math.abs(s.roll.x) * 14,
      s.pitch.x * 40,
    );
    head.turn.value.set(s.pitch.x, s.yaw.x, s.roll.x - s.sway.x * 0.0011);
    head.stretch.value.set(1 - squeeze * 0.32, 1 + squeeze * 0.4);
    head.brow.value.set(s.browL.x, s.browR.x, s.worry.x);
    head.puff.value.set(s.puffL.x, s.puffR.x);
    head.ears.value.set(s.earL.x, s.earR.x);
    head.cheek.value = clamp(s.smile.x - 0.6) + 0.6 * s.joy.x + 0.25 * s.low.x;
    head.chewX.value = s.chewX.x;
    head.drag.value.set(s.dragX.x, s.dragY.x);
    face.jaw.value = clamp(s.jaw.x, 0, 1.12);
    face.drop.value = s.drop.x;
    face.wide.value = clamp(s.wide.x, 0.45, 1.1);
    face.smile.value = clamp(s.smile.x, 0, 1.2);
    face.ooh.value = clamp(s.ooh.x, 0, 1.3);
    face.chewing.value = clamp(s.chewing.x);
    face.scrunch.value = clamp(s.scrunch.x);
    face.joy.value = clamp(s.joy.x);
    face.pupil.value = clamp(s.pupil.x, -0.3, 1.1);
    face.lids.value.set(clamp(s.lidL.x), clamp(s.lidR.x));
    face.low.value.set(clamp(s.low.x), clamp(s.low.x));
    face.gaze.value.set(s.lookX.x, s.lookY.x);

    const settled = still || dt >= 0.1;
    if (still) hat.settle();
    else {
      once("pat" + hatTap, hatFix.reach > 0.9 && hatFix.knock < 0.05, () => hat.press(1.6));
      const pull = shake.head(head.move.value.y, dt);
      hat.move(
        {
          pull: settled ? 0 : pull,
          nod: V("pitch"),
          roll: V("roll") + 0.012 * V("sway"),
          held: hatHop + 9 * tip + 5 * hatFix.knock,
          // Knocked over one eye and a little round, until the paw has it.
          sits: {
            x: 0.2 * hatFix.knock - 0.1 * tip,
            y: 0.45 * hatFix.knock,
            z: s.roll.x * 0.12 - 0.36 * hatFix.knock + 0.3 * tip * (1 - hatFix.knock),
          },
          pinch: tip,
          wind: s.wind.x,
          time,
        },
        dt,
      );
    }
    const { tilt } = hat;
    face.hatGap.value = hat.up;
    rig.hat.hat.value = hat.up;
    rig.hat.tilt.value.set(tilt.x, tilt.y, tilt.z);
    rig.hat.brim.value.set(...hat.brim);
    rig.hat.crown.value.set(...hat.crown);
    rig.hat.middle.value.set(...rig.onHead(514, 435, 0));

    // Things a paw may go to, wherever they are now: hat brim, mouth, tummy
    // and the floor in front of him.
    const brimX = 92 * Math.cos(tilt.z) + 26 * Math.sin(tilt.z),
      brimY = 26 * Math.cos(tilt.z) - 92 * Math.sin(tilt.z);
    const brim = rig.onHead(566 + brimX, 318 + brimY - hat.up, 110),
      lips = rig.onHead(514, 540, 150);

    const paws: number[][] = [];
    arms.forEach((arm, i) => {
      const d = i * 2 - 1,
        side = i ? "R" : "L";
      const upper = s[`arm${side}`],
        lower = s[`elbow${side}`],
        hand = s[`wrist${side}`];
      const across = clamp(s[`reach${side}`].to((i ? reachR : reachL) * (1 - away), dt)) * (1 - away),
        hug = clamp(s[`hug${side}`].to((i ? hugR : hugL) * (1 - away), dt)) * (1 - away);
      const tipping = i ? tip : 0,
        patting = i ? 0 : clamp(adjust, -0.4, 1.2);
      const at = rig.carried(SHOULDER[i][0], SHOULDER[i][1]);
      // The shoulder comes up with the arm.
      const shrug = smooth(upper.x, 0.3, 1.9);
      const x = at[0] + jitter * 0.7 - d * 10 * shrug,
        y = at[1] + 24 * shrug + 9 * patting - 22 * brace + s.lift.x * 0.25 * (1 - brace);

      // A free arm goes up from the shoulder first, and the elbow does the rest.
      const raise = i ? armR : armL,
        most = Math.max(0, raise);
      const free = 0.42 * raise + 0.1 * most * most;
      const pose: Pose = {
        shoulder: free - 0.2 * patting,
        elbow: 1.2 * raise - free + 0.75 * (i ? curlR : curlL) + (i ? g.wag : 0) - 0.3 * patting,
        wrist: 0,
        upper: 1,
        fore: 1,
      };
      // Paws with somewhere to be: how much, where, how high the elbow would
      // like to be for it, and how the arm gets there. An arm pointing at us
      // looks short above the elbow and long below it.
      const circle = elapsed * 15 + i * 2,
        pat = Math.sin(time * 7);
      type Touch = [number, number[], number, Parameters<typeof reachFor>[4]?];
      const touches: Touch[] = [
        [across, [lips[0] + d * 34, lips[1] + 14], -0.3, { upper: 0.95, most: 1.7 }],
        [hug, rig.carried(512 + d * (92 + 7 * pat), 716 - 5 * pat), 0.12, { upper: 0.9 }],
        [
          rub,
          // Rubbing his eyes, or right over them for peekaboo.
          rig.onHead(
            514 + d * (98 - 46 * g.cover + 7 * (1 - g.cover) * Math.cos(circle)),
            456 - 60 * g.cover + 6 * (1 - g.cover) * Math.sin(circle),
            130,
          ),
          0.4 + 0.3 * g.cover,
          { bend: -3.9, upper: 0.8 + 0.25 * g.cover, most: 1.6 + 0.2 * g.cover },
        ],
        [tipping, [brim[0] + 8, brim[1] - 20], 1.4, { bend: 1.2, upper: 1.3, most: 1.7 }],
        [brace, [d * 118 + s.sway.x * 0.2, 22], -0.15, { bend: 0, upper: 1.25 }],
      ];
      const total = touches.reduce((sum, [k]) => sum + k, 0),
        fold = Math.min(1, total);
      if (total > 0.002) {
        const to: Pose = { shoulder: 0, elbow: 0, wrist: 0, upper: 0, fore: 0 };
        for (const [k, [px, py], lift, how] of touches) {
          if (k <= 0) continue;
          const there = reachFor(i, px - x, py - y, lift, how);
          for (const key of ["shoulder", "elbow", "upper", "fore"] as const) to[key] += (there[key] * k) / total;
        }
        for (const key of ["shoulder", "elbow", "upper", "fore"] as const) pose[key] = mix(pose[key], to[key], fold);
        // Part way the paw comes towards us, so the forearm looks shorter.
        pose.fore *= 1 - 0.16 * Math.sin(Math.PI * fold) * (1 - brace);
      }
      // Each joint pulls the next one along: the forearm trails the upper arm,
      // the paw trails the forearm, and both swing when his body does.
      const loose = 1 - 0.75 * fold;
      pose.shoulder = upper.to(pose.shoulder, dt);
      const pulled = -0.05 * V(`arm${side}`) - 0.0011 * d * V("sway") - 0.0007 * V("lift");
      pose.elbow = lower.to(pose.elbow + clamp(pulled, -0.45, 0.45) * loose, dt);
      const trailing = -0.045 * (V(`arm${side}`) + V(`elbow${side}`));
      pose.wrist = hand.to(clamp(trailing, -0.5, 0.5) * (1 - 0.5 * fold) + 0.12 * clamp(pose.elbow) * loose, dt);

      const turned = smooth(fold - brace, 0.08, 0.5);
      over[i].fade.value = smooth(turned, 0, 0.5);
      under[i].fade.value = 1 - smooth(turned, 0.5, 1);
      rig.show("over" + i, turned > 0);
      rig.show("fore" + i, turned < 1);

      const palm = clamp(s[`palm${side}`].to(smooth(pose.shoulder + pose.elbow, 0.9, 1.5) * (1 - fold), dt));
      const curl = softBend(pose.elbow);
      arm.move.value.set(x - (SHOULDER[i][0] - 512), y - (891 - SHOULDER[i][1]), 50 * Math.max(patting, fold));
      arm.turn.value.set(0, 0, d * pose.shoulder - s.sway.x * 0.0009);
      arm.reach.value.set(pose.upper, pose.fore);
      arm.marks.value.set(...marks(i, pose.upper, pose.fore));
      arm.joint.value.set(...joint(i, pose));
      arm.curl.value = d * curl;
      arm.hinge.value = d * (pose.elbow - curl);
      arm.wrist.value = d * pose.wrist;
      // Edge on for a moment as the palm turns to us.
      arm.stretch.value.x = 1 - 0.14 * Math.sin(Math.PI * palm);
      arm.palm.value = palm;
      arm.drag.value.set(s.dragX.x * 0.7 - 0.03 * d * V(`arm${side}`), s.dragY.x * 0.7);
      // The forearm passes in front of his face, but under his chin on its way to his tummy.
      const front = hug > across + rub + tipping ? 19 : 24;
      rig.order("fore" + i, front);
      rig.order("over" + i, front);

      const { elbow, paw } = limb(i, pose),
        bent = smooth(Math.abs(pose.elbow), 0.3, 1.2);
      paws.push([x + elbow[0] * bent, y + elbow[1] * bent, x + paw[0], y + paw[1]]);
    });
    body.armA.value.set(paws[0][0], paws[0][1] - 10, paws[0][2] + 5, paws[0][3] - 10);
    body.armB.value.set(paws[1][0], paws[1][1] - 10, paws[1][2] + 5, paws[1][3] - 10);
    body.chin.value.set(
      2 + head.move.value.x + s.yaw.x * 30,
      326 + head.move.value.y - s.pitch.x * 60,
      6 * clamp(s.drop.x),
    );
    body.seated.value = 1 - stand;

    const strap = rig.carried(352, 660);
    // It swings out and round to his side as he goes.
    const swung = smooth(Math.abs(whirl), 0, 7);
    if (still) satchel.settle();
    else {
      const pullX = shake.strapX(strap[0], dt),
        pullY = shake.strapY(strap[1], dt);
      once("moth", !!guest && guest.scale > 0.05, () => {
        satchel.open(12);
        satchel.knock(-1.2, 120);
      });
      satchel.move(
        {
          pullX: settled ? 0 : pullX,
          pullY: settled ? 0 : pullY,
          swing: 0.16 * adjust - 0.3 * swung - s.sway.x * 0.0009 + 0.26 * bagFix.knock,
          twist: -0.75 * away + 0.2 * bagFix.knock,
          shut: Math.max(bagFix.reach * (1 - smooth(bagFix.knock, 0.3, 0.95)), sleep || eat ? 0.4 : 0),
        },
        dt,
      );
    }
    const hung = satchel.turn;
    bag.move.value.set(
      strap[0] + 154 - 26 * away - 14 * swung,
      strap[1] - 238 + 6 * adjust + 16 * swung + satchel.up,
      -8 * away,
    );
    bag.turn.value.set(hung.x, hung.y, hung.z);
    bag.flap.value.set(...satchel.flap);
    bag.sag.value.set(...satchel.sag);
    bag.note.value = satchel.note;
    bag.tie.value.set(...rig.carried(468, 672 - 25 * smooth(away, 0.1, 0.5)), 122);
    const tuck = smooth(stand, 0.03, 0.11);
    legs.forEach((leg, i) => {
      const d = i * 2 - 1;
      leg.fade.value = 1 - tuck;
      leg.move.value.set(s.sway.x * 0.05, hop * 0.75, 0);
      leg.stretch.value.set(1 - squeeze * 0.3, 1 + squeeze * 0.5);
      leg.toes.value.set(i ? s.toesR.x : s.toesL.x, g.spread);
      leg.turn.value.set(0, 0, -d * (0.03 * g.spread + 0.004 * hop));
      leg.drag.value.set(s.dragX.x * 0.5, s.dragY.x * 0.5);
      rig.show(i ? "legR" : "legL", tuck < 0.995);
    });
    rig.upright(stand > 0.03, sat > 0.01);
    stands.forEach((leg, i) => {
      const d = i * 2 - 1,
        stride = footfall(facing, i);
      // Feet stay put on the rug while he turns above them, then step round one at a time.
      const lifted = Math.max(stride.lift, Math.max(0, d * g.step) * stand),
        x = d * mix(90, 133, sat) + s.sway.x * 0.05,
        z = mix(-LEG.heel, 100, sat),
        c = Math.cos(stride.turn),
        n = Math.sin(stride.turn);
      const up = 17 * lifted + hop * 0.75;
      leg.heel.value.set(c * x + n * z, up, c * z - n * x);
      leg.hip.value.set(d * 88 + s.sway.x * 0.05, rise + mix(45, 62, sat) + hop, -40 * sat);
      leg.tread.value.set(-0.1 * lifted + 1.4 * sat, stride.turn + d * mix(0.12, 0.2, sat), 0.1 * (1 - stand));
      const hem = rise + hop + 6;
      leg.hem.value.set(hem, sat > 0.01 ? hem + 190 * smooth(sat, 0.02, 0.7) : 1e4, 1 - sat);
      leg.drag.value.set(s.dragX.x, 0);
      stance.feet[i] = [
        (front * leg.heel.value.x + shared.facing.value.y * (leg.heel.value.z + LEG.heel)) / 670,
        up / 670,
      ];
    });

    // Where the mouth ended up, in body lengths above the seat.
    const m = head.turn.value,
      mz = 150;
    const my = 58 * Math.cos(m.x) - mz * Math.sin(m.x),
      mx = Math.sin(m.y) * mz * 0.9 - Math.sin(m.z) * my;
    stance.standing = stand;
    stance.hop = hop / 670;
    stance.sway = s.sway.x / 670;
    stance.squash = squeeze;
    const place = (x: number, y: number, z: number): [number, number] => {
      const [a, b, c] = rig.onHead(x, y, z);
      return [(a * front + c * shared.facing.value.y) / 670, b / 670];
    };
    stance.nose = place(512, 470, 150);
    // A little inside the tips, so a flame wraps round them.
    stance.horns = [place(360, 284, 0), place(698, 294, 0)];
    stance.ears = [place(262, 440, 10), place(766, 440, 10)];
    stance.mouth = [
      ((2 + head.move.value.x + mx) * front + mz * shared.facing.value.y) / 670,
      (313 + head.move.value.y + my) / 670,
    ];
    return g.props;
  }
  // 1 keeps every strand; slower devices draw fewer, slightly thicker ones.
  function detail(k: number) {
    shared.density.value = k;
    shared.fineness.value = 1 + (1 - k) * 0.7;
  }
  return { root, stance, animate, detail, ready, settle: rig.settle, shared, textures: rig.textures };
}
