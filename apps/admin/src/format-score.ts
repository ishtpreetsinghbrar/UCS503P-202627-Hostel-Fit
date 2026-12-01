// Normalize the sign only after rounding a value for display.
export const fixed = (value: number, places: number) => {
  const label = value.toFixed(places);
  return Number(label) === 0 ? label.replace(/^-/, '') : label;
};
