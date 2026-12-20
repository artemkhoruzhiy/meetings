/** An expiry an hour from now, for `setToken` in tests. */
export const inAnHour = () => new Date(Date.now() + 3600_000).toISOString()
