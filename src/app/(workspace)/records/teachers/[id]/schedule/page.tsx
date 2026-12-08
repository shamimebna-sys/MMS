import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { saveTeacherScheduleAction } from "@/app/(workspace)/records/actions";
import { DefaultDateTimeInput } from "@/components/records/default-date-time-input";
import { canBrowseTable, canMutateTable } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

const DAYS = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;

export default async function TeacherSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const teacherId = Number(id);
  if (!Number.isInteger(teacherId) || teacherId <= 0) notFound();

  const user = await requireUser();
  if (!canBrowseTable(user, "teachers") && !canBrowseTable(user, "class_schedules")) {
    return <p className="text-sm text-muted">You do not have access to teacher schedules.</p>;
  }

  const [teacherRes, groupsRes, schedulesRes] = await Promise.all([
    pool.query<{ id: number; code: string | null; name: string | null }>(
      `SELECT id, code, name FROM teachers WHERE id = $1 LIMIT 1`,
      [teacherId],
    ),
    pool.query<{ id: number; name: string }>(`SELECT id, name FROM class_groups ORDER BY id`),
    pool.query<{
      id: number;
      group_name: string | null;
      subject: string | null;
      start_time: string | null;
      end_time: string | null;
      week_day: string | null;
    }>(
      `SELECT s.id, g.name AS group_name, s.subject, s.start_time, s.end_time, s.week_day
       FROM class_schedules s
       LEFT JOIN class_groups g ON g.id = s.class_group_id
       WHERE s.teacher_id = $1
       ORDER BY s.id DESC`,
      [teacherId],
    ),
  ]);

  const teacher = teacherRes.rows[0];
  if (!teacher) notFound();

  const canAdd = canMutateTable(user, "class_schedules", "add") || canMutateTable(user, "teachers", "edit");
  const title = teacher.code ? `(${teacher.code}) ${teacher.name ?? "Teacher"}` : (teacher.name ?? "Teacher");

  return (
    <section className="record-canvas space-y-5">
      <header className="record-header">
        <div className="min-w-0">
          <p className="record-kicker">Teacher Schedule</p>
          <h1 className="record-title">{title}</h1>
          <p className="record-lead">Assign class groups, subjects, days, and times for this teacher.</p>
        </div>
        <Link href="/records/teachers" className="listing-btn">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>
      </header>

      {query.error ? <p className="record-alert">{query.error}</p> : null}
      {query.saved ? <p className="record-success">Schedule saved.</p> : null}

      {canAdd ? (
        <form action={saveTeacherScheduleAction} className="record-card">
          <input type="hidden" name="teacher_id" value={teacherId} />
          <div className="record-card-body">
            <h2 className="record-section-title">Add Schedule</h2>
            <p className="record-section-copy">Select a group, subject, time slot, and day of the week.</p>
            <div className="record-grid">
              <div>
                <label htmlFor="schedule-group" className="record-label">
                  Group <span className="record-required text-red-600 font-bold ml-0.5">*</span>
                </label>
                <select id="schedule-group" name="class_group_id" required className="control">
                  <option value="">Select a group</option>
                  {groupsRes.rows.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="schedule-status" className="record-label">
                  Status
                </label>
                <select id="schedule-status" name="status" defaultValue="A" className="control">
                  <option value="A">Active</option>
                  <option value="I">Inactive</option>
                </select>
              </div>
              <div>
                <label htmlFor="schedule-subject" className="record-label">
                  Subject
                </label>
                <select id="schedule-subject" name="subject" defaultValue="Class" className="control">
                  <option value="Class">Class</option>
                  <option value="Interview">Interview</option>
                </select>
              </div>
              <div>
                <label htmlFor="schedule-start" className="record-label">
                  Start Time <span className="record-required text-red-600 font-bold ml-0.5">*</span>
                </label>
                <DefaultDateTimeInput id="schedule-start" name="start_time" type="time" required autoFill className="control" />
              </div>
              <div>
                <label htmlFor="schedule-end" className="record-label">
                  End Time <span className="record-required text-red-600 font-bold ml-0.5">*</span>
                </label>
                <DefaultDateTimeInput id="schedule-end" name="end_time" type="time" required autoFill className="control" />
              </div>
              <div>
                <label htmlFor="schedule-day" className="record-label">
                  Day
                </label>
                <select id="schedule-day" name="week_day" defaultValue="Saturday" className="control">
                  {DAYS.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="record-footer">
            <button type="submit" className="record-save">
              Save Schedule
            </button>
          </div>
        </form>
      ) : null}

      <section className="listing">
        <div className="listing-header">
          <div className="min-w-0">
            <h2 className="listing-title">Schedule Details</h2>
            <p className="listing-desc">{schedulesRes.rows.length} scheduled slot(s)</p>
          </div>
        </div>
        <div className="listing-table-wrap">
          <table className="listing-table">
            <thead>
              <tr>
                <th>SL.</th>
                <th>Group.</th>
                <th>Subject</th>
                <th>Time From</th>
                <th>Time To</th>
                <th>Day</th>
              </tr>
            </thead>
            <tbody>
              {schedulesRes.rows.length === 0 ? (
                <tr>
                  <td className="listing-empty-cell" colSpan={6}>
                    <p className="text-[13px] font-medium text-[var(--listing-muted)]">No schedules found</p>
                  </td>
                </tr>
              ) : (
                schedulesRes.rows.map((row, index) => (
                  <tr key={row.id}>
                    <td>{index + 1}</td>
                    <td>{row.group_name || "—"}</td>
                    <td>{row.subject || "—"}</td>
                    <td>{row.start_time || "—"}</td>
                    <td>{row.end_time || "—"}</td>
                    <td>{row.week_day || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
