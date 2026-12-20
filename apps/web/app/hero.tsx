"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Trophy } from "lucide-react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import * as m from "motion/react-m";

const ease = [0.22, 1, 0.36, 1] as const;
/** Fades up into place. The delay is in seconds from page load. */
const rise = (delay: number) => ({
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, delay, ease },
});
/** Slides up from behind the line's lower edge. */
function Reveal({
  delay,
  children,
}: {
  delay: number;
  children: React.ReactNode;
}) {
  return (
    <span className="mask">
      <m.span
        initial={{ y: "105%" }}
        animate={{ y: 0 }}
        transition={{ duration: 0.85, delay, ease }}
      >
        {children}
      </m.span>
    </span>
  );
}
const words = ["legacy.", "passion.", "future.", "story."] as const;
function Headline() {
  const [turn, setTurn] = useState(0);
  const word = words[turn % words.length];
  const letters = [...word];
  const enter = turn === 0 ? "0.5s" : "0s";
  return (
    <h1>
      <span className="line">
        <Reveal delay={0.3}>
          <span className="word">Compete.</span>{" "}
          <span className="word">Organize.</span>
        </Reveal>
      </span>{" "}
      <span className="line">
        <Reveal delay={0.45}>Build your</Reveal>{" "}
        <span className="sr-only">legacy.</span>
        <span className="word-slot accent" aria-hidden>
          {words.map((sizer) => (
            <span className="word-sizer" key={sizer}>
              {[...sizer].map((letter, step) => (
                <span className="word-char" key={step}>
                  {letter}
                </span>
              ))}
            </span>
          ))}
          <span
            className="legacy"
            key={turn}
            style={{ "--enter": enter } as React.CSSProperties}
          >
            {letters.map((letter, step) => (
              <span
                className="letter"
                key={step}
                style={{ "--step": step } as React.CSSProperties}
                onAnimationEnd={
                  step === letters.length - 1
                    ? (e) => {
                        if (e.animationName === "leave") setTurn((n) => n + 1);
                      }
                    : undefined
                }
              >
                {letter}
              </span>
            ))}
          </span>
        </span>
      </span>
    </h1>
  );
}
export function Hero() {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <section className="hero">
          <m.div className="eyebrow" {...rise(0.15)}>
            Mobile Legends: Bang Bang
          </m.div>
          <Headline />
          <m.p {...rise(0.6)}>
            Discover tournaments, build your squad and make your mark on the
            competitive scene.
          </m.p>
          <div className="cta">
            <m.div {...rise(0.75)}>
              <Link className="btn" href="/tournaments">
                Explore Tournaments <ArrowRight size={19} />
              </Link>
            </m.div>
            <m.div {...rise(0.83)}>
              <Link className="btn outline" href="/host">
                <Trophy size={18} /> Host a Tournament
              </Link>
            </m.div>
          </div>
          <m.button
            className="scroll-cue"
            aria-label="Scroll to the next section"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.7, delay: 0.9, ease }}
            onClick={(e) =>
              e.currentTarget.parentElement?.nextElementSibling?.scrollIntoView(
                {
                  behavior: matchMedia("(prefers-reduced-motion: reduce)")
                    .matches
                    ? "auto"
                    : "smooth",
                },
              )
            }
          >
            <ChevronDown size={26} />
          </m.button>
        </section>
      </MotionConfig>
    </LazyMotion>
  );
}
