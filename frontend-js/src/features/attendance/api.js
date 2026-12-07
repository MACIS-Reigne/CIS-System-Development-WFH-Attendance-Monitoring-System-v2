import axios from "@/lib/axios";

export async function fetchTodayAttendance() {
  const response = await axios.get("/api/attendance/today");
  return response.data.data;
}

export async function submitAttendancePunch(action, payload = {}) {
  const response = await axios.post(`/api/attendance/${action}`, payload);
  return response.data.data;
}

export async function fetchAttendanceLogs(
  page = 1,
  perPage = 25,
  department = "",
  search = "",
  sorting = { id: "date", desc: true },
  scope = "all",
  dateFrom = "",
  dateTo = "",
) {
  const response = await axios.get("/api/attendance/logs", {
    params: {
      page,
      per_page: perPage,
      search,
      sort_by: sorting?.id ?? "date",
      sort_dir: sorting?.desc === false ? "asc" : "desc",
      scope,
      ...(department ? { department } : {}),
      ...(dateFrom ? { date_from: dateFrom } : {}),
      ...(dateTo ? { date_to: dateTo } : {}),
    },
  });
  return response.data.data;
}
