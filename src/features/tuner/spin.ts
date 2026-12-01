// A shuffle asks the globe for one theatrical turn: a full extra lap before it lands on the station it picked.
export const SPIN_MS = 1500;

let pending = false;

export const requestSpin = () => {
  pending = true;
};

/** Whether the next turn should spin; reading it clears the request. */
export const takeSpin = () => {
  const spin = pending;
  pending = false;
  return spin;
};
