import { createStart } from "@tanstack/react-start";
import { dbFunctionMiddleware, dbRequestMiddleware } from "@/lib/auth-middleware";

// Every server function gets `context.getDb()` (acting as the visitor) and `context.sessionUser`;
// every request is checked for a same-origin mutation and can resolve the session lazily.
export const startInstance = createStart(() => ({
  requestMiddleware: [dbRequestMiddleware],
  functionMiddleware: [dbFunctionMiddleware],
}));
