import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { ChevronRight, Users } from "lucide-react";
import { getCourseStudents } from "../../services/courses";
import { isAuthenticated } from "../../services/auth";
import { StudentAvatarStack } from "./StudentAvatarStack";

const STACK_PREVIEW = 6;

interface CourseStudentsSectionProps {
  courseId: string | number;
  /** Chooses "Currently Enrolled" vs "Students taking this course" (and the matching empty state). */
  isEnrolled: boolean;
}

/**
 * A compact teaser for "Students in this course" (Round 19) — a few profile
 * circles and a count, not the full roster. Tapping it opens the full
 * "You are learning with" page (`CourseStudentsPage`), which has the
 * paginated list, names and tap-to-open-profile. Deliberately not built from
 * the course leaderboard: that's capped at 50, ranked by progress, and (on a
 * paid course) still counts students whose access has ended — see
 * docs/STUDENT_FRONTEND_API_CHANGES.md Round 19.
 */
export const CourseStudentsSection = ({
  courseId,
  isEnrolled,
}: CourseStudentsSectionProps) => {
  const navigate = useNavigate();
  const signedIn = isAuthenticated();

  const query = useQuery({
    queryKey: ["course-students-preview", courseId],
    queryFn: () => getCourseStudents(courseId, { page: 1, per_page: STACK_PREVIEW }),
    enabled: signedIn && !!courseId,
  });

  // The course isn't published/known from this student's point of view —
  // say nothing rather than show a broken section (§ Required frontend
  // changes, item 7).
  const notFound =
    query.isError &&
    axios.isAxiosError(query.error) &&
    query.error.response?.status === 404;
  if (notFound) return null;

  const students = query.data?.data ?? [];
  const total = query.data?.meta.total ?? 0;

  const heading = isEnrolled ? "Currently Enrolled" : "Students taking this course";
  const goToRoster = () => navigate(`/course/${courseId}/students`);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-8 border border-gray-200 dark:border-gray-700 mb-8">
      <h2 className="mb-4 flex items-center gap-2 text-2xl font-bold text-gray-900 dark:text-white">
        <Users className="w-6 h-6 text-azure-500" aria-hidden />
        {heading}
      </h2>

      {!signedIn ? (
        <div className="rounded-lg bg-gray-50 p-4 text-sm text-gray-600 dark:bg-gray-900/40 dark:text-gray-400">
          <Link
            to={`/auth/login?redirect=${encodeURIComponent(`/course/${courseId}`)}`}
            className="font-semibold text-azure-500 hover:text-azure-400"
          >
            Sign in
          </Link>{" "}
          to see who's taking this course.
        </div>
      ) : query.isLoading ? (
        <div className="h-14 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-700" />
      ) : query.isError ? (
        <div className="text-sm text-red-600 dark:text-red-400">
          Couldn't load the students in this course.{" "}
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="bg-transparent p-0 font-semibold underline"
          >
            Try again
          </button>
        </div>
      ) : students.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          No one is taking this course yet
        </p>
      ) : (
        <button
          type="button"
          onClick={goToRoster}
          aria-label={`${heading} — ${total} student${total === 1 ? "" : "s"}. See who you're learning with.`}
          className="-mx-2 flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/40"
        >
          <div className="flex items-center gap-3">
            <StudentAvatarStack
              students={students.map((student) => ({
                id: student.id,
                name: student.name,
                avatar_url: student.avatar_url,
              }))}
              total={total}
              max={STACK_PREVIEW}
              avatarClassName="size-10 text-sm"
            />
            <span className="text-sm text-gray-600 dark:text-gray-400">
              {total} student{total === 1 ? "" : "s"}
            </span>
          </div>
          <ChevronRight className="w-5 h-5 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden />
        </button>
      )}
    </div>
  );
};
