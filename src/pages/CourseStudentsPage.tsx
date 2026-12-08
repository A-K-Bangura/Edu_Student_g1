import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Users } from "lucide-react";
import { PageShell } from "../components/layout/PageShell";
import { Avatar } from "../components/common/Avatar";
import { getCourseStudents, getCourseDetail } from "../services/courses";
import {
  StudentProfileModal,
  type StudentProfileRow,
} from "../components/leaderboard/StudentProfileModal";
import type { CourseStudent } from "../types/course";

const PER_PAGE = 20;

const toProfileRow = (student: CourseStudent): StudentProfileRow => ({
  student_id: student.id,
  student_name: student.name,
  student_avatar: student.avatar_url,
});

/**
 * "You are learning with" (Round 19 follow-up) — the full, accurate,
 * paginated roster behind the profile-circle teaser on Course Detail and in
 * the lesson player's toolbar. Deliberately built from the course-students
 * endpoint, not the course leaderboard: the leaderboard is capped at 50,
 * ranked by progress, and (on a paid course) still counts students whose
 * access has ended, so it can disagree with who is actually "currently
 * enrolled". No per-student progress indicator: that data isn't exposed by
 * any current endpoint for an arbitrary paginated roster — see
 * docs/DECISIONS.md.
 */
export const CourseStudentsPage = () => {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<CourseStudent | null>(null);

  const { data: course } = useQuery({
    queryKey: ["course-detail", courseId],
    queryFn: () => getCourseDetail(courseId!),
    enabled: !!courseId,
  });

  const query = useInfiniteQuery({
    queryKey: ["course-students", courseId],
    queryFn: ({ pageParam }) =>
      getCourseStudents(courseId!, { page: pageParam, per_page: PER_PAGE }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.meta.current_page < last.meta.last_page
        ? last.meta.current_page + 1
        : undefined,
    enabled: !!courseId,
  });

  const pages = query.data?.pages ?? [];
  const students = pages.flatMap((page) => page.data);
  const total = pages[0]?.meta.total ?? 0;

  return (
    <PageShell>
      <div className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
        <button
          type="button"
          onClick={() => navigate(`/course/${courseId}`)}
          className="mb-4 inline-flex min-h-11 items-center gap-2 bg-transparent p-0 text-gray-600 transition-colors hover:text-azure-500 dark:text-gray-400"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden />
          Back to course
        </button>

        <h1 className="flex items-center gap-2 text-3xl font-bold text-gray-900 dark:text-white">
          <Users className="h-7 w-7 text-azure-500" aria-hidden />
          You are learning with
        </h1>
        {course?.title && (
          <p className="mt-1 mb-6 text-gray-600 dark:text-gray-400">{course.title}</p>
        )}

        {query.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800"
              />
            ))}
          </div>
        ) : query.isError ? (
          <div className="rounded-lg border border-gray-200 bg-white p-6 text-center dark:border-gray-700 dark:bg-gray-800">
            <p className="font-semibold text-gray-900 dark:text-white">
              Couldn't load the students in this course.
            </p>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-azure-500 px-5 font-semibold text-white hover:bg-azure-400"
            >
              Try again
            </button>
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center dark:border-gray-600 dark:bg-gray-800">
            <p className="font-semibold text-gray-900 dark:text-white">
              No one is taking this course yet
            </p>
          </div>
        ) : (
          <>
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
              {total} student{total === 1 ? "" : "s"}
            </p>
            <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-800">
              {students.map((student) => (
                <li key={student.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(student)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/40"
                  >
                    <Avatar
                      src={student.avatar_url}
                      name={student.name}
                      lazy
                      className="size-11 shrink-0 text-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-white">
                        <span>{student.name}</span>
                        {student.is_me && (
                          <>
                            {" "}
                            <span className="ml-1 rounded-full bg-azure-900 px-2 py-0.5 text-xs font-semibold text-azure-300 dark:bg-azure-200 dark:text-azure-800">
                              You
                            </span>
                          </>
                        )}
                      </p>
                      {student.university?.name && (
                        <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                          {student.university.name}
                        </p>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {query.hasNextPage && (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => void query.fetchNextPage()}
                  disabled={query.isFetchingNextPage}
                  className="inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold text-azure-500 hover:bg-azure-900/10 disabled:opacity-60 dark:text-azure-700"
                >
                  {query.isFetchingNextPage ? "Loading…" : "Show more"}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <StudentProfileModal
        entry={selected ? toProfileRow(selected) : null}
        onClose={() => setSelected(null)}
      />
    </PageShell>
  );
};
