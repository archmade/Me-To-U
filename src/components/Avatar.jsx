import { useEffect, useState } from "react";
import { initialsFor, signedAvatarUrl } from "../lib/avatars";

export default function Avatar({
  src,
  name = "",
  className = "size-12",
  textClassName = "text-sm",
  alt,
}) {
  const [resolved, setResolved] = useState("");

  useEffect(() => {
    let active = true;

    if (!src) {
      setResolved("");
      return () => {
        active = false;
      };
    }

    signedAvatarUrl(src).then((url) => {
      if (active) setResolved(url);
    });

    return () => {
      active = false;
    };
  }, [src]);

  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-[1.1rem] bg-[linear-gradient(135deg,#fdeef5,#f1ecff)] ring-1 ring-white/90 ${className}`}
    >
      {resolved ? (
        <img
          src={resolved}
          alt={alt || (name ? `${name}'s profile photo` : "Profile photo")}
          className="size-full object-cover"
          onError={() => setResolved("")}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`font-display font-medium tracking-[0.02em] text-blush-600 ${textClassName}`}
        >
          {initialsFor(name)}
        </span>
      )}
    </span>
  );
}
