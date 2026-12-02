import {createMotionTrack} from 'veriss/motion';
import {measurePath} from './trip.mjs';

// Minutes after the 22:10 collection. River traffic closes the crossings to couriers.
export const closure = {start: 11, end: 20};
export const loadMinutes = 4;
export function bridgeWait(minute) {
  return minute >= closure.start && minute < closure.end ? closure.end - minute : 0;
}

export function planDelivery(plate, lane, extra) {
  const via = plate.stops[1];
  const direct = lane === 'bridge';
  const path = direct ? plate.path : [...plate.path.slice(0, via.vertex + 1), ...plate.bypass, plate.path.at(-1)];
  const distances = measurePath(path);
  const last = path.length - 1;
  const departure = via.minutes + (extra ? loadMinutes : 0);
  const crossing = departure + plate.toBridge;
  const wait = direct ? bridgeWait(crossing) : 0;
  const remaining = plate.stops.at(-1).minutes - via.minutes;
  const steps = [
    {tag: 'ride', duration: via.minutes, to: distances[via.vertex]},
    {tag: 'load', duration: departure - via.minutes},
  ];
  if (direct) {
    steps.push(
      {tag: 'ride', duration: plate.toBridge, to: distances[plate.bridgeVertex]},
      {tag: 'wait', duration: wait},
      {tag: 'ride', duration: remaining - plate.toBridge, to: distances[last]},
    );
  } else {
    steps.push({tag: 'ride', duration: remaining + 3, to: distances[last]});
  }
  const motion = createMotionTrack(0, steps);
  const eta = motion.duration;
  const stops = [plate.stops[0], via, {...plate.stops[2], vertex: last, minutes: eta}];
  return {path, distances, stops, motion, eta, wait, departure, deadline: plate.deadline};
}

export function sampleTrip(plan, minute) {
  const {value, tag, done} = plan.motion.sample(minute);
  return {distance: value, phase: done ? 'arrived' : tag};
}
