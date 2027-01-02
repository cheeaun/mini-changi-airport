// Ten metres per unit. Road surfaces and interior floors use the same datum.
// The public kerb is at ground level. Departures sit one storey above it.
export const heights = {
  B3: -2.09,
  B2: -1.45,
  B1: -0.81,
  L1: 0.23,
  L1M: 0.53,
  L2: 0.83,
  L2M: 1.13,
  L3: 1.43,
  L3M: 1.73,
  L4: 2.03,
  L5: 2.63,
}
// Level numbers are local to each building. A terminal departure floor can
// be taller than a Jewel retail floor. T3 L2 is the departure hall and the
// link bridge landing, so it sits at the Jewel L3 bridge height.
// The T3 L3 and L4 heights are estimates for the shallow upper floors.
const siteLevels = {
  t3: { L2: heights.L3, L3: heights.L3M, L4: heights.L4 },
  hotel: { L2: heights.L3, L3: heights.L3M },
}
export function levelHeight(level) {
  const [site, name] = level.split('.')
  const label = name?.toUpperCase()
  return siteLevels[site]?.[label] ?? heights[label]
}
