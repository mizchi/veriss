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
  const eta = plate.stops.at(-1).minutes + (departure - via.minutes) + (direct ? wait : 3);
  const legs = [];
  function leg(phase, start, end, from, to) {
    if (end > start) legs.push({phase, start, end, from: distances[from], to: distances[to]});
  }
  leg('ride', 0, via.minutes, 0, via.vertex);
  leg('load', via.minutes, departure, via.vertex, via.vertex);
  if (direct) {
    leg('ride', departure, crossing, via.vertex, plate.bridgeVertex);
    leg('wait', crossing, crossing + wait, plate.bridgeVertex, plate.bridgeVertex);
    leg('ride', crossing + wait, eta, plate.bridgeVertex, last);
  } else {
    leg('ride', departure, eta, via.vertex, last);
  }
  const stops = [plate.stops[0], via, {...plate.stops[2], vertex: last, minutes: eta}];
  return {path, distances, stops, legs, eta, wait, departure, deadline: plate.deadline};
}

export function sampleTrip(plan, minute) {
  if (minute >= plan.eta) return {distance: plan.distances.at(-1), phase: 'arrived'};
  const leg = plan.legs.find(l => minute < l.end);
  const t = Math.max(0, (minute - leg.start) / (leg.end - leg.start));
  return {distance: leg.from + (leg.to - leg.from) * t, phase: leg.phase};
}
