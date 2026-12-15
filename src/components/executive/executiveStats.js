// Pure statistics for the executive admin analytics view (no React; unit-tested).
export const OPEN_TASK = ["assigned", "accepted", "in_progress", "returned", "submitted"];
const DAY = 86400000;

const monthKey = (iso) => String(iso || "").slice(0, 7);

export function lastMonths(count, now = new Date()) {
  const out = [];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  for (let i = count - 1; i >= 0; i -= 1) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(m.toISOString().slice(0, 7));
  }
  return out;
}

export function computeExecutiveStats(data, { now = new Date(), months = 6 } = {}) {
  const members = data.members || [];
  const assignments = data.assignments || [];
  const reports = data.reports || [];
  const updates = data.taskUpdates || [];
  const logins = data.loginHistory || [];
  const messages = data.messages || [];
  const nowMs = now.getTime();

  const status = { active: 0, inactive: 0, suspended: 0 };
  for (const m of members) status[m.status] = (status[m.status] || 0) + 1;
  const newMembers = members.filter((m) => nowMs - Date.parse(m.created_at) < 30 * DAY).length;

  const taskStatus = {};
  for (const a of assignments) taskStatus[a.status] = (taskStatus[a.status] || 0) + 1;
  const completed = taskStatus.completed || 0;
  const ongoing = OPEN_TASK.reduce((s, k) => s + (taskStatus[k] || 0), 0);
  const declined = taskStatus.declined || 0;
  const overdue = assignments.filter((a) => OPEN_TASK.includes(a.status) && a.due_date && Date.parse(`${a.due_date}T23:59:59+06:00`) < nowMs).length;
  const assignedMembers = new Set(assignments.filter((a) => OPEN_TASK.includes(a.status)).map((a) => a.member_id)).size;

  const keys = lastMonths(months, now);
  const monthly = keys.map((key) => ({
    key,
    reports: reports.filter((r) => monthKey(r.created_at) === key).length,
    updates: updates.filter((u) => u.author_type !== "admin" && monthKey(u.created_at) === key).length,
    completed: assignments.filter((a) => a.status === "completed" && monthKey(a.completed_at || a.updated_at) === key).length,
    logins: logins.filter((l) => l.success && monthKey(l.created_at) === key).length,
  }));

  const perMember = members.map((m) => {
    const mine = assignments.filter((a) => a.member_id === m.id);
    const lastLogin = logins.find((l) => l.member_id === m.id && l.success)?.created_at || m.last_login_at || null;
    return {
      id: m.id,
      serial: m.serial_no,
      name: m.full_name,
      designation: m.designation || "",
      status: m.status,
      assigned: mine.length,
      ongoing: mine.filter((a) => OPEN_TASK.includes(a.status)).length,
      completed: mine.filter((a) => a.status === "completed").length,
      declined: mine.filter((a) => a.status === "declined").length,
      reports: reports.filter((r) => r.member_id === m.id).length,
      messages: messages.filter((x) => x.member_id === m.id && x.sender_type === "member").length,
      lastLogin,
      completionRate: mine.length ? Math.round((mine.filter((a) => a.status === "completed").length / mine.filter((a) => a.status !== "declined").length || 0) * 100) : null,
    };
  });

  return {
    totals: {
      members: members.length, active: status.active || 0, inactive: status.inactive || 0, suspended: status.suspended || 0, newMembers,
      assignedMembers, completed, ongoing, declined, overdue,
      reports: reports.length, reportsPending: reports.filter((r) => r.status === "submitted").length,
      tasks: (data.tasks || []).length,
    },
    taskStatus,
    monthly,
    perMember,
  };
}
