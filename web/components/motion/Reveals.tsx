"use client";
import { useEffect } from "react";

/** Marks [data-reveal] elements as lit the first time they come into view. */
export default function Reveals() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-lit"); io.unobserve(e.target); } }),
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
    );
    // anything already on the first screen lights at once (its own --d delay still staggers it); the rest waits to scroll in
    const scan = () => document.querySelectorAll("[data-reveal]:not(.is-lit)").forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight && window.scrollY < 40) el.classList.add("is-lit");
      else io.observe(el);
    });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, []);
  return null;
}
