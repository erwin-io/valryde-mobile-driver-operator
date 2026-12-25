import { type ValidatorFn, Validators } from '@angular/forms';

// JSON Schema counts Unicode code points, not UTF-16 code units. Never normalize passwords.
const passwordLength: ValidatorFn = (control) => {
  const actualLength = Array.from(String(control.value ?? '')).length;
  if (!actualLength) return null;
  if (actualLength < 8) return { minlength: { requiredLength: 8, actualLength } };
  if (actualLength > 128) return { maxlength: { requiredLength: 128, actualLength } };
  return null;
};
export const newPasswordValidators = [Validators.required, passwordLength];
