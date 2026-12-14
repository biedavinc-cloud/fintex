// Requests that started the background sweep (see server.js): they skip the market refresh.
export const sweepRequests = new WeakSet();

// Execution context of each request (waitUntil), for work that may finish after the response is sent.
export const requestContexts = new WeakMap();
