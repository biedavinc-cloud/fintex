// JSX runtime that translates rendered strings (children, and user-facing attributes of DOM elements)
// into the visitor's language before handing them to React. Configured in vite.config.js (jsxImportSource).
import * as React from "react/jsx-runtime";
import { translate } from "@/i18n/core";

const ATTRS = ["placeholder", "title", "aria-label", "alt", "label"];

function children(value) {
  if (typeof value === "string") return translate(value);
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      if (typeof item !== "string") return item;
      const out = translate(item);
      if (out !== item) changed = true;
      return out;
    });
    return changed ? next : value;
  }
  return value;
}

export function localize(type, props) {
  if (!props) return props;
  let next = props;
  if (props.children !== undefined) {
    const c = children(props.children);
    if (c !== props.children) next = { ...next, children: c };
  }
  if (typeof type === "string") {
    for (const attr of ATTRS) {
      const value = props[attr];
      if (typeof value === "string") {
        const out = translate(value);
        if (out !== value) next = next === props ? { ...props, [attr]: out } : { ...next, [attr]: out };
      }
    }
  }
  return next;
}

export const Fragment = React.Fragment;
export function jsx(type, props, key) {
  return React.jsx(type, localize(type, props), key);
}
export function jsxs(type, props, key) {
  return React.jsxs(type, localize(type, props), key);
}
