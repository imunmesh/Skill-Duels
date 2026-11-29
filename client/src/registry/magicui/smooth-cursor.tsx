"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface SpringConfig {
  damping?: number;
  stiffness?: number;
  mass?: number;
  restDelta?: number;
}

export interface SmoothCursorProps {
  cursor?: React.ReactNode;
  springConfig?: SpringConfig;
  className?: string;
  style?: React.CSSProperties;
}

const DefaultCursorSVG = ({ isPointer = false }: { isPointer?: boolean }) => (
  <svg
    width="26"
    height="26"
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{
      filter: isPointer
        ? "drop-shadow(0 2px 10px rgba(99, 102, 241, 0.75))"
        : "drop-shadow(0 2px 8px rgba(0, 0, 0, 0.45))",
      transition: "filter 0.2s ease",
    }}
  >
    <path
      d="M5.5 3.21V20.8c0 .45.54.67.85.35l4.86-4.86a.5.5 0 0 1 .35-.15h6.87a.5.5 0 0 0 .35-.85L6.35 2.85a.5.5 0 0 0-.85.36Z"
      fill={isPointer ? "#818cf8" : "#ffffff"}
      stroke="#1e293b"
      strokeWidth="1.5"
      strokeLinejoin="round"
      style={{ transition: "fill 0.2s ease" }}
    />
  </svg>
);

export function SmoothCursor({
  cursor,
  springConfig = {},
  className = "",
  style = {},
}: SmoothCursorProps) {
  const [mounted, setMounted] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isClicking, setIsClicking] = useState(false);
  const [isPointer, setIsPointer] = useState(false);
  const [isOverTextInput, setIsOverTextInput] = useState(false);
  const cursorRef = useRef<HTMLDivElement>(null);

  // Position and velocity refs
  const mousePos = useRef({ x: -100, y: -100 });
  const currentPos = useRef({ x: -100, y: -100 });
  const velocity = useRef({ x: 0, y: 0 });
  const rotation = useRef(0);

  const {
    damping = 0.72,
    stiffness = 0.18,
  } = springConfig;

  useEffect(() => {
    setMounted(true);

    const handleMouseMove = (e: MouseEvent) => {
      mousePos.current = { x: e.clientX, y: e.clientY };
      if (!isVisible) setIsVisible(true);
      if (isTouchDevice) setIsTouchDevice(false);

      // Detect if hovering over a text input vs clickable element
      const target = e.target as HTMLElement | null;
      if (target) {
        const isTextInput = target.matches(
          'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="file"]):not([type="color"]), textarea, [contenteditable="true"]'
        );
        setIsOverTextInput(Boolean(isTextInput));

        const isInteractive = target.closest(
          'button, a, label, [role="button"], input[type="file"], select, [tabindex="0"]'
        );
        setIsPointer(Boolean(isInteractive));
      }
    };

    const handleMouseDown = () => setIsClicking(true);
    const handleMouseUp = () => setIsClicking(false);
    const handleMouseLeave = () => setIsVisible(false);
    const handleMouseEnter = () => setIsVisible(true);
    const handleTouchStart = () => {
      setIsTouchDevice(true);
      setIsVisible(false);
    };

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    document.addEventListener("mouseleave", handleMouseLeave);
    document.addEventListener("mouseenter", handleMouseEnter);

    let rafId: number;

    const animate = () => {
      // Spring physics
      const dx = mousePos.current.x - currentPos.current.x;
      const dy = mousePos.current.y - currentPos.current.y;

      velocity.current.x = velocity.current.x * damping + dx * stiffness;
      velocity.current.y = velocity.current.y * damping + dy * stiffness;

      currentPos.current.x += velocity.current.x;
      currentPos.current.y += velocity.current.y;

      // Slight rotation based on speed and direction
      const speed = Math.sqrt(
        velocity.current.x * velocity.current.x + velocity.current.y * velocity.current.y
      );

      if (speed > 1) {
        const targetAngle = (Math.atan2(velocity.current.y, velocity.current.x) * 180) / Math.PI;
        // Dampen rotation angle for a subtle dynamic tilt
        rotation.current += ((targetAngle - 45) * 0.15 - rotation.current) * 0.2;
      } else {
        rotation.current += (0 - rotation.current) * 0.1;
      }

      if (cursorRef.current) {
        const scale = isClicking ? 0.88 : isPointer ? 1.12 : 1;
        cursorRef.current.style.transform = `translate3d(${currentPos.current.x}px, ${currentPos.current.y}px, 0) rotate(${rotation.current}deg) scale(${scale})`;
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("touchstart", handleTouchStart);
      document.removeEventListener("mouseleave", handleMouseLeave);
      document.removeEventListener("mouseenter", handleMouseEnter);
      cancelAnimationFrame(rafId);
    };
  }, [damping, stiffness, isClicking, isVisible, isPointer, isTouchDevice]);

  if (!mounted || isTouchDevice || typeof document === "undefined") {
    return null;
  }

  const cursorContent = cursor ?? <DefaultCursorSVG isPointer={isPointer} />;

  const cursorElement = (
    <div
      ref={cursorRef}
      className={`fixed top-0 left-0 pointer-events-none transition-opacity duration-150 ${
        isVisible && !isOverTextInput ? "opacity-100" : "opacity-0"
      } ${className}`}
      style={{
        zIndex: 2147483647, // Maximum 32-bit signed integer: Always above all modals, dialogs, overlays, and portals
        transform: "translate3d(-100px, -100px, 0)",
        willChange: "transform",
        ...style,
      }}
      aria-hidden="true"
    >
      {cursorContent}
    </div>
  );

  return createPortal(cursorElement, document.body);
}

export default SmoothCursor;
