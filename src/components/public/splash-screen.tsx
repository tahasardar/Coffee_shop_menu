"use client";

import Image from "next/image";
import { Coffee } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";

import { LANGUAGE_META, type MenuLocale } from "./menu-model";

/**
 * Shown in every language at once, because the whole point of the screen is
 * that we do not yet know which one the visitor reads.
 */
const PROMPTS: Array<{ locale: MenuLocale; text: string }> = [
  { locale: "kmr", text: "زمانێ خۆ هەلبژێرە" },
  { locale: "ar", text: "اختر لغتك" },
  { locale: "en", text: "Choose your language" },
];

export function SplashScreen({
  name,
  logoUrl,
  languages,
  onSelect,
}: {
  name: string;
  logoUrl?: string;
  languages: MenuLocale[];
  onSelect: (locale: MenuLocale) => void;
}) {
  const reduceMotion = useReducedMotion();
  const firstButtonRef = useRef<HTMLButtonElement>(null);

  // The splash covers the menu, so the page behind it must not scroll or steal
  // focus while it is up.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    firstButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const ease = [0.22, 1, 0.36, 1] as const;
  const step = (delay: number) =>
    reduceMotion
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.5, delay, ease },
        };

  return (
    <motion.div
      className="pm-splash"
      role="dialog"
      aria-modal="true"
      aria-label={PROMPTS.map((prompt) => prompt.text).join(" · ")}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={
        reduceMotion
          ? { opacity: 0 }
          : { opacity: 0, scale: 1.04, transition: { duration: 0.45, ease } }
      }
      transition={{ duration: 0.35 }}
    >
      <div className="pm-splash__glow" aria-hidden="true" />

      <div className="pm-splash__inner">
        <motion.div
          className="pm-splash__mark"
          initial={
            reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82 }
          }
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, ease }}
        >
          <span className="pm-splash__ring" aria-hidden="true" />
          <span className="pm-splash__logo">
            {logoUrl ? (
              <Image
                src={logoUrl}
                alt=""
                fill
                sizes="112px"
                priority
                unoptimized={/^https?:\/\//i.test(logoUrl)}
              />
            ) : (
              <Coffee size={44} strokeWidth={1.25} aria-hidden="true" />
            )}
          </span>
        </motion.div>

        <motion.h1 className="pm-splash__name" {...step(0.18)}>
          {name}
        </motion.h1>

        <motion.div className="pm-splash__rule" aria-hidden="true" {...step(0.26)} />

        <motion.div className="pm-splash__prompt" {...step(0.32)}>
          {PROMPTS.map((prompt) => (
            <span
              key={prompt.locale}
              lang={LANGUAGE_META[prompt.locale]?.lang}
              dir={LANGUAGE_META[prompt.locale]?.dir}
            >
              {prompt.text}
            </span>
          ))}
        </motion.div>

        <div className="pm-splash__options">
          {languages.map((language, index) => {
            const meta = LANGUAGE_META[language];
            return (
              <motion.button
                key={language}
                type="button"
                ref={index === 0 ? firstButtonRef : undefined}
                className="pm-splash__option"
                onClick={() => onSelect(language)}
                {...step(0.4 + index * 0.08)}
                whileTap={reduceMotion ? undefined : { scale: 0.97 }}
              >
                <span
                  className="pm-splash__option-native"
                  lang={meta?.lang ?? language}
                  dir={meta?.dir ?? "ltr"}
                >
                  {meta?.native ?? language.toUpperCase()}
                </span>
                <span className="pm-splash__option-latin">
                  {meta?.latin ?? ""}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}
