import * as React from "react/jsx-dev-runtime";
import { localize } from "@/i18n/jsx-runtime";

export const Fragment = React.Fragment;
export function jsxDEV(type, props, key, isStatic, source, self) {
  return React.jsxDEV(type, localize(type, props), key, isStatic, source, self);
}
