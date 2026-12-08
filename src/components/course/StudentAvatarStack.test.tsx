import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StudentAvatarStack } from "./StudentAvatarStack";

const students = [
  { id: 1, name: "Fatmata Conteh", avatar_url: null },
  { id: 2, name: "James Bangura", avatar_url: null },
  { id: 3, name: "Isatu Bah", avatar_url: null },
];

describe("StudentAvatarStack", () => {
  it("renders nothing with no students", () => {
    const { container } = render(<StudentAvatarStack students={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("draws one circle per student, up to max, and no '+N' chip when everyone fits", () => {
    render(<StudentAvatarStack students={students} max={4} />);

    // The whole stack is aria-hidden (decorative), so query past that.
    expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(3);
    expect(screen.queryByText(/^\+/)).not.toBeInTheDocument();
  });

  it("collapses the rest into a '+N' chip past max, using total when given", () => {
    render(<StudentAvatarStack students={students} total={10} max={2} />);

    expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(2);
    expect(screen.getByText("+8")).toBeInTheDocument();
  });

  it("is decorative — hidden from assistive tech", () => {
    const { container } = render(<StudentAvatarStack students={students} />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});
