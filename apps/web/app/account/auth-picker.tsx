"use client";

import { useState } from "react";

export type SignUpPathKey = "organization" | "player" | "referee";

// Purely UI onboarding destinations — never database roles.
// Every new account starts as a Player; platform roles are granted only by Super Admin.
const signUpPaths: readonly {
  key: SignUpPathKey;
  label: string;
  desc: string;
  next: string;
}[] = [
  {
    key: "organization",
    label: "Organization",
    desc: "Register your organization and host MLBB tournaments",
    next: "/org-admin",
  },
  {
    key: "player",
    label: "Player / Squad",
    desc: "Play solo, join a roster, or create and manage a squad",
    next: "/player",
  },
  {
    key: "referee",
    label: "Referee",
    desc: "Create an account so organizers can assign you to matches",
    next: "/player",
  },
];

export function SignUpPathPicker({
  initialPath,
}: {
  initialPath: SignUpPathKey;
}) {
  const [selected, setSelected] = useState<SignUpPathKey>(initialPath);
  const current =
    signUpPaths.find((item) => item.key === selected) ?? signUpPaths[1];

  function pick(key: SignUpPathKey) {
    setSelected(key);
    window.history.replaceState(null, "", `/register?as=${key}`);
  }

  return (
    <>
      <p className="signup-question">Why are you signing up?</p>
      <div
        className="signup-roles"
        role="group"
        aria-label="Why are you signing up?"
      >
        {signUpPaths.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={selected === item.key}
            className={"signup-role" + (selected === item.key ? " active" : "")}
            onClick={() => pick(item.key)}
          >
            <strong>{item.label}</strong>
            <span>{item.desc}</span>
          </button>
        ))}
      </div>
      <input type="hidden" name="next" value={current.next} />
    </>
  );
}
