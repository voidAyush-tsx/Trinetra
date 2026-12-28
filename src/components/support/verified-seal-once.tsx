"use client";
import { useEffect, useState } from "react";
import { VerifiedSeal } from "@/components/ui/brand";

export function VerifiedSealOnce({ caseId }: { caseId: string }) {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const key = `trinetra-verified-${caseId}`;
    let frame = 0;
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        frame = requestAnimationFrame(() => setAnimate(true));
      }
    } catch {
      frame = requestAnimationFrame(() => setAnimate(true));
    }
    return () => {
      if (frame) cancelAnimationFrame(frame);
    };
  }, [caseId]);

  return <VerifiedSeal animate={animate} />;
}
