"use client";

import { useEffect, type RefObject } from "react";

type ValidatableElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function isValidatable(target: EventTarget | null): target is ValidatableElement {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

function syncFieldAria(field: ValidatableElement): void {
  const isValid = field.checkValidity();
  field.setAttribute("aria-invalid", isValid ? "false" : "true");

  const errorId = field.getAttribute("data-error");
  if (!errorId) return;

  const currentTokens = (field.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean);
  const withoutError = currentTokens.filter((token) => token !== errorId);

  if (!isValid) {
    withoutError.push(errorId);
  }

  if (withoutError.length > 0) {
    field.setAttribute("aria-describedby", withoutError.join(" "));
  } else {
    field.removeAttribute("aria-describedby");
  }
}

/**
 * Mirrors native `:user-invalid` into `aria-invalid` and dynamic `aria-describedby`
 * so screen readers announce validation messages only after user interaction or submit.
 */
export function useFormAriaSync(formRef: RefObject<HTMLFormElement | null>): void {
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const interacted = new WeakSet<ValidatableElement>();

    const handleBlur = (event: Event) => {
      if (!isValidatable(event.target)) return;
      interacted.add(event.target);
      syncFieldAria(event.target);
    };

    const handleChangeOrInvalid = (event: Event) => {
      if (!isValidatable(event.target)) return;
      interacted.add(event.target);
      syncFieldAria(event.target);
    };

    const handleInput = (event: Event) => {
      if (!isValidatable(event.target)) return;
      if (interacted.has(event.target) || event.target.checkValidity()) {
        syncFieldAria(event.target);
      }
    };

    form.addEventListener("blur", handleBlur, true);
    form.addEventListener("change", handleChangeOrInvalid, true);
    form.addEventListener("invalid", handleChangeOrInvalid, true);
    form.addEventListener("input", handleInput, true);

    return () => {
      form.removeEventListener("blur", handleBlur, true);
      form.removeEventListener("change", handleChangeOrInvalid, true);
      form.removeEventListener("invalid", handleChangeOrInvalid, true);
      form.removeEventListener("input", handleInput, true);
    };
  }, [formRef]);
}
