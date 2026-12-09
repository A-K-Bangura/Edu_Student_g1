import type { AcademicLevel } from "../types/onboarding";

/** The academic levels a student can pick, as onboarding and Edit Profile list them. */
export const ACADEMIC_LEVEL_OPTIONS: ReadonlyArray<{
  value: AcademicLevel;
  label: string;
}> = [
  { value: "UnderGrad", label: "WASSCE and below" },
  { value: "100", label: "Year 1" },
  { value: "200", label: "Year 2" },
  { value: "300", label: "Year 3" },
  { value: "400", label: "Year 4" },
  { value: "500", label: "Year 5" },
  { value: "graduate", label: "Graduate" },
];

export const isAcademicLevel = (value: unknown): value is AcademicLevel =>
  ACADEMIC_LEVEL_OPTIONS.some((option) => option.value === value);
