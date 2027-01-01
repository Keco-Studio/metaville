/** Metres in the resident's frame, feet on y=0, looking down +Z. The
 * height of the eye is shared by the sculpt, portraits and work poses. */
export const eyeLine = 1.731,
  lips = eyeLine - 0.081;
export const shoulder = 1.465,
  hip = 0.894,
  hipWidth = 0.104,
  heel = 0.112;
export const upperArm = 0.342,
  lowerArm = 0.351;
export const palmCentre = upperArm + lowerArm;
export const strideLength = hip - heel;
