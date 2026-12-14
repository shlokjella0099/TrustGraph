import { useEffect, useState } from "react";

export default function Intro({ onComplete }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const exitTimer = setTimeout(() => {
      setExiting(true);
    }, 1600);

    const completeTimer = setTimeout(() => {
      onComplete();
    }, 2200);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <div className={`intro-screen ${exiting ? "intro-exit" : ""}`}>
      <div className="intro-content">
        <div className="intro-logo">
          <svg
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M24 4L41 11V23C41 34 34 41 24 45C14 41 7 34 7 23V11L24 4Z"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <path
              d="M16 24L22 30L33 18"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <h1>
          TrustGraph<span>.</span>
        </h1>
        <p>Trust what you verify.</p>

        <div className="intro-loader">
          <span />
        </div>
      </div>
    </div>
  );
}
