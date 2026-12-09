import React from "react";

/**
 * Official F5 Manager V2.0 Shield.
 * Renders the dark-background variant by default and automatically switches
 * to the light-background variant when `html[data-f5-palette="light"]` or
 * `.pub` light `prefers-color-scheme` is active.
 */
export function BrandShield({
  className = "",
  alt = "F5 Manager",
  size,
  style,
  variant = "auto",
}) {
  const sizeStyle = size
    ? { width: size, height: size, objectFit: "contain", ...style }
    : style;

  if (variant === "dark") {
    return (
      <img
        src="/brand/F5-escudo-oficial.svg"
        alt={alt}
        className={className}
        style={sizeStyle}
      />
    );
  }

  if (variant === "light") {
    return (
      <img
        src="/brand/F5-escudo-claro.svg"
        alt={alt}
        className={className}
        style={sizeStyle}
      />
    );
  }

  return (
    <>
      <img
        src="/brand/F5-escudo-oficial.svg"
        alt={alt}
        className={`${className} f5-brand-only-dark`.trim()}
        style={sizeStyle}
      />
      <img
        src="/brand/F5-escudo-claro.svg"
        alt=""
        aria-hidden="true"
        className={`${className} f5-brand-only-light`.trim()}
        style={sizeStyle}
      />
    </>
  );
}
