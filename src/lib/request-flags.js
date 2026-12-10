// Requests that started the background sweep (see server.js): they skip the market refresh.
export const sweepRequests = new WeakSet();
