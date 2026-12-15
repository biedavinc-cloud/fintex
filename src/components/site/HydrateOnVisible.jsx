// Defers the start-up of a server-rendered block until it approaches the screen (or is touched / focused).
// The server always renders the full HTML (SEO and first paint unchanged). On the first page load, the
// block finds its server HTML in the document: it then renders an empty container flagged with
// suppressHydrationWarning, so React leaves that HTML in place without running the block's components, and
// renders the block for real (identical markup) when the visitor gets near. A block mounted by client-side
// navigation has no server HTML and renders immediately.
import { useEffect, useId, useRef, useState } from "react";

function hasServerHtml(id) {
  if (typeof document === "undefined") return false;
  const node = document.querySelector(`[data-hov="${CSS.escape(id)}"]`);
  return Boolean(node && node.childNodes.length > 0);
}

export default function HydrateOnVisible({ children, margin = "200px" }) {
  const id = useId();
  const ref = useRef(null);
  const [active, setActive] = useState(() => !hasServerHtml(id));

  useEffect(() => {
    if (active) return undefined;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setActive(true);
      return undefined;
    }
    const open = () => setActive(true);
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) open();
    }, { rootMargin: `${margin} 0px` });
    observer.observe(node);
    // A tap or keyboard focus inside the block starts it at once.
    node.addEventListener("pointerdown", open, { capture: true, once: true });
    node.addEventListener("focusin", open, { capture: true, once: true });
    return () => {
      observer.disconnect();
      node.removeEventListener("pointerdown", open, { capture: true });
      node.removeEventListener("focusin", open, { capture: true });
    };
  }, [active, margin]);

  if (!active) return <div ref={ref} data-hov={id} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />;
  return (
    <div ref={ref} data-hov={id}>
      {children}
    </div>
  );
}
