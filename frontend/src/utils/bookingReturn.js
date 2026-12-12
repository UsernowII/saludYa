export function bookingReturn(state) {
  return typeof state?.returnTo === 'string' &&
    /^\/consultorios\/[a-z0-9]+(?:-[a-z0-9]+)*\/reservar$/.test(state.returnTo)
    ? state
    : null
}
