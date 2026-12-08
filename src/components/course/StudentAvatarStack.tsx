import { Avatar } from "../common/Avatar";

export interface StackStudent {
  id: string | number;
  name: string;
  avatar_url?: string | null;
}

interface StudentAvatarStackProps {
  students: StackStudent[];
  /** Total students taking the course, if known — may exceed `students.length`, driving the "+N" chip. Omit it to never show one. */
  total?: number;
  /** How many circles to draw before the rest collapse into "+N". */
  max?: number;
  /** Avatar size/type classes, e.g. "size-8 text-xs". */
  avatarClassName?: string;
  className?: string;
}

/**
 * An overlapping cluster of student photos — "who's here" at a glance, per
 * the mobile lesson design guide. Purely decorative (the count/roster next to
 * it already says this accessibly): hidden from assistive tech, and renders
 * nothing when there's no one to show.
 */
export const StudentAvatarStack = ({
  students,
  total,
  max = 4,
  avatarClassName = "size-8 text-xs",
  className = "",
}: StudentAvatarStackProps) => {
  if (students.length === 0) return null;

  const shown = students.slice(0, max);
  const extra = Math.max((total ?? shown.length) - shown.length, 0);

  return (
    <div aria-hidden="true" className={`flex items-center ${className}`}>
      <ul className="flex -space-x-3">
        {shown.map((student) => (
          <li
            key={student.id}
            className="rounded-full ring-2 ring-white dark:ring-gray-800"
          >
            <Avatar src={student.avatar_url} name={student.name} className={avatarClassName} />
          </li>
        ))}
      </ul>
      {extra > 0 && (
        <span className="ml-2 text-xs font-semibold text-gray-600 dark:text-gray-400">
          +{extra}
        </span>
      )}
    </div>
  );
};
