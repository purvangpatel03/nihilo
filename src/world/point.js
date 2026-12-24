import { lerp } from '../lib/math.js';

// Where "the point" sits in the frame. The journey opens on a point of light
// in the dark and closes on a pale blue dot in exactly the same place.
export const pointShift = (size) => [0, lerp(lerp(0.14, 0.30, size.portrait), 0.12, size.short)];
