import type { AcademicLevel } from "../types/onboarding";

/** The academic levels a student can pick, as onboarding and Edit Profile list them. */
export const ACADEMIC_LEVEL_OPTIONS: ReadonlyArray<{
  value: AcademicLevel;
  label: string;
}> = [
  { value: "UnderGrad", label: "Undergraduate" },
  { value: "100", label: "100 Level" },
  { value: "200", label: "200 Level" },
  { value: "300", label: "300 Level" },
  { value: "400", label: "400 Level" },
  { value: "500", label: "500 Level" },
  { value: "graduate", label: "Graduate" },
];

export const isAcademicLevel = (value: unknown): value is AcademicLevel =>
  ACADEMIC_LEVEL_OPTIONS.some((option) => option.value === value);
